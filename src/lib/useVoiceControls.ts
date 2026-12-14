import { useCallback, useEffect, useRef, useState } from 'react';
import { synthesizeSpeech, transcribeAudio, VoiceName } from './api';

export type ContinuousVoiceStatus =
  | 'ready'
  | 'listening'
  | 'paused'
  | 'processing'
  | 'speaking'
  | 'stopped';

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionResultList {
  length: number;
  [index: number]: BrowserSpeechRecognitionResult;
}

interface BrowserSpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: BrowserSpeechRecognitionResultList;
}

interface BrowserSpeechRecognitionErrorEvent extends Event {
  error: string;
  message?: string;
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: ((ev: Event) => void) | null;
  onend: ((ev: Event) => void) | null;
  onerror: ((ev: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type BrowserSpeechRecognitionCtor = new () => BrowserSpeechRecognition;

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

interface UseVoiceControlsOptions {
  token: string;
  locale: 'en' | 'he';
}

export type VoiceControls = ReturnType<typeof useVoiceControls>;

// Responsive human pause tolerances with click/echo rejection for continuous 24h conversation
const VAD_SILENCE_COMMIT_MS = 950;
const VAD_MAX_UTTERANCE_MS = 120_000;
const VAD_PRE_SPEECH_TRIGGER_MS = 150;
const VAD_MIN_SPEECH_ACTIVE_MS = 220;
const VAD_MIN_BLOB_BYTES = 1400;
const SPEECH_REC_DEBOUNCE_MS = 450;
const SPEECH_REC_INTERIM_EXTEND_MS = 850;
const POST_SPEECH_ECHO_GUARD_MS = 900;
const STARTUP_MIC_SETTLE_MS = 650;
const TTS_SINGLE_CHUNK_MAX_CHARS = 420;
const TTS_FIRST_CHUNK_MAX_CHARS = 240;
const TTS_CHUNK_MAX_CHARS = 520;
const TTS_CHUNK_MIN_MERGE_CHARS = 90;
const MAX_TTS_TOTAL_CHARS = 12_000;
const CHUNK_PLAYBACK_TIMEOUT_MS = 60_000;

function getSpeechRecognitionCtor(): BrowserSpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: BrowserSpeechRecognitionCtor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to encode audio'));
    reader.readAsDataURL(blob);
  });
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function normalizePhrase(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNonSpeechArtifact(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (/^[\[(*<]+[^\]\)*>]{1,40}[\])*>\.\s]*$/i.test(trimmed)) return true;
  const cleaned = trimmed
    .replace(/[\[(][^\])]{1,40}[\])]/g, ' ')
    .replace(/\*[^*]{1,40}\*/g, ' ')
    .trim();
  if (!cleaned || !/[\p{L}\p{N}]/u.test(cleaned)) return true;
  return /^(click|clicking|tap|tapping|pop|static|silence|inaudible|noise|no[_\s-]*speech|blank[_\s-]*audio|applause|cough|sigh|breath(?:ing)?)$/i.test(
    cleaned.replace(/[.!?,;:\s]+$/g, '')
  );
}

function isLikelyEchoPhrase(candidateNorm: string, lastSpokenNorm: string): boolean {
  if (!candidateNorm || !lastSpokenNorm || candidateNorm.length < 3) return false;
  if (lastSpokenNorm.includes(candidateNorm) || candidateNorm === lastSpokenNorm) {
    return true;
  }
  const candWords = candidateNorm.split(' ').filter((w) => w.length >= 2);
  if (candWords.length >= 2) {
    const spokenSet = new Set(lastSpokenNorm.split(' ').filter((w) => w.length >= 2));
    const hits = candWords.filter((w) => spokenSet.has(w)).length;
    if (hits / candWords.length >= 0.8) {
      return true;
    }
  }
  return false;
}

function cleanTextForChunking(input: string): string {
  return input
    .replace(/```[\s\S]*?```/g, ' [code block omitted] ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TTS_TOTAL_CHARS);
}

/**
 * Splits long AI responses on sentence/clause boundaries. Keeps everyday replies
 * (<= 420 chars) in a single TTS request to preserve quota, while breaking very long
 * replies with a compact first chunk (<= 240 chars) for fast first-audio start.
 */
function splitTextIntoSpeechChunks(rawText: string): string[] {
  const cleaned = cleanTextForChunking(rawText);
  if (!cleaned || !/[\p{L}\p{N}]/u.test(cleaned)) return [];
  if (cleaned.length <= TTS_SINGLE_CHUNK_MAX_CHARS) return [cleaned];

  const sentences = cleaned.match(/[^.!?׃\n]+[.!?׃\n]*\s*/g) || [cleaned];
  const rawChunks: string[] = [];
  let current = '';

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence || !/[\p{L}\p{N}]/u.test(sentence)) continue;

    const chunkLimit = rawChunks.length === 0 ? TTS_FIRST_CHUNK_MAX_CHARS : TTS_CHUNK_MAX_CHARS;

    if (current && current.length + sentence.length + 1 > chunkLimit) {
      rawChunks.push(current.trim());
      current = '';
    }

    const activeLimit = rawChunks.length === 0 ? TTS_FIRST_CHUNK_MAX_CHARS : TTS_CHUNK_MAX_CHARS;
    if (sentence.length <= activeLimit) {
      current = current ? `${current} ${sentence}` : sentence;
    } else {
      const words = sentence.split(/\s+/);
      for (const word of words) {
        const wordLimit = rawChunks.length === 0 ? TTS_FIRST_CHUNK_MAX_CHARS : TTS_CHUNK_MAX_CHARS;
        if (current && current.length + word.length + 1 > wordLimit) {
          rawChunks.push(current.trim());
          current = word;
        } else {
          current = current ? `${current} ${word}` : word;
        }
      }
    }

    // Flush chunk 0 immediately once it reaches a clean sentence >= 35 chars so TTS begins ASAP
    if (rawChunks.length === 0 && current.length >= 35 && /[.!?׃]$/.test(current)) {
      rawChunks.push(current.trim());
      current = '';
    }
  }

  if (current.trim()) {
    rawChunks.push(current.trim());
  }

  // Merge any short trailing/orphan chunk (< 90 chars) with its neighbor, preserving compact chunk 0
  const merged: string[] = [];
  for (let i = 0; i < rawChunks.length; i++) {
    const chunk = rawChunks[i];
    if (
      merged.length > 1 &&
      chunk.length < TTS_CHUNK_MIN_MERGE_CHARS &&
      merged[merged.length - 1].length + chunk.length + 1 <= TTS_CHUNK_MAX_CHARS + 120
    ) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${chunk}`;
    } else {
      merged.push(chunk);
    }
  }

  return merged.filter((c) => /[\p{L}\p{N}]/u.test(c));
}

function pickBrowserVoice(locale: 'en' | 'he'): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const prefix = locale === 'he' ? 'he' : 'en';
  const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  if (!matching.length) return null;
  return (
    matching.find((v) => /google|natural|aria|jenny|guy|samantha/i.test(v.name)) ||
    matching.find((v) => v.localService) ||
    matching[0]
  );
}

function speakViaBrowserSynthesis(
  text: string,
  locale: 'en' | 'he',
  isCancelled?: () => boolean
): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.resume?.();

      const segments: string[] = [];
      const sentences = text.match(/[^.!?׃\n]+[.!?׃\n]*\s*/g) || [text];
      let cur = '';
      for (const s of sentences) {
        const clean = s.trim();
        if (!clean) continue;
        if (cur && cur.length + clean.length + 1 > 200) {
          segments.push(cur);
          cur = clean;
        } else {
          cur = cur ? `${cur} ${clean}` : clean;
        }
      }
      if (cur) segments.push(cur);
      if (segments.length === 0) {
        resolve();
        return;
      }

      const chosenVoice = pickBrowserVoice(locale);
      let idx = 0;

      const speakNext = () => {
        if (isCancelled?.() || idx >= segments.length) {
          resolve();
          return;
        }
        const segment = segments[idx++];
        const utterance = new SpeechSynthesisUtterance(segment);
        utterance.lang = locale === 'he' ? 'he-IL' : 'en-US';
        if (chosenVoice) utterance.voice = chosenVoice;
        const safetyTimer = window.setTimeout(speakNext, Math.min(CHUNK_PLAYBACK_TIMEOUT_MS, 25_000));
        utterance.onend = () => {
          window.clearTimeout(safetyTimer);
          speakNext();
        };
        utterance.onerror = () => {
          window.clearTimeout(safetyTimer);
          speakNext();
        };
        window.speechSynthesis.speak(utterance);
      };

      speakNext();
    } catch {
      resolve();
    }
  });
}

export function useVoiceControls({ token, locale }: UseVoiceControlsOptions) {
  // Single-turn push-to-talk states
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  // Speaker / TTS states
  const [autoSpeak, setAutoSpeak] = useState(true);
  const autoSpeakRef = useRef(autoSpeak);
  autoSpeakRef.current = autoSpeak;
  const [voiceName, setVoiceName] = useState<VoiceName>('Kore');
  const [synthesizingId, setSynthesizingId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // Continuous voice upgrade states
  const [isContinuousActive, setIsContinuousActive] = useState(false);
  const [isContinuousPaused, setIsContinuousPaused] = useState(false);
  const [continuousStatus, setContinuousStatus] = useState<ContinuousVoiceStatus>('ready');
  const [micLevel, setMicLevel] = useState(0);
  const [interimTranscript, setInterimTranscript] = useState('');

  // Single-turn dictation & push-to-talk refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const onTranscriptCallbackRef = useRef<((text: string) => void) | null>(null);
  const singleTurnActiveRef = useRef(false);
  const singleTurnSkipTranscribeRef = useRef(false);
  const dictationRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const dictationRestartTimerRef = useRef<number | null>(null);
  const dictationFinalPartsRef = useRef<string[]>([]);
  const dictationInterimRef = useRef('');
  const dictationCapturedAnyRef = useRef(false);
  const dictationErroredRef = useRef(false);
  const dictationLastEmittedRef = useRef('');

  // Unlocked audio playback refs (persists across 24h session without autoplay blocking)
  const playbackAudioCtxRef = useRef<AudioContext | null>(null);
  const activeBufferSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const activeGainNodeRef = useRef<GainNode | null>(null);
  const sharedAudioElRef = useRef<HTMLAudioElement | null>(null);
  const isPlayingAudioRef = useRef(false);
  const echoGuardUntilMsRef = useRef(0);
  const lastSpokenNormalizedRef = useRef('');
  const lastSpokenAtRef = useRef(0);
  const speechTokenRef = useRef(0);
  const ttsServerBypassUntilRef = useRef(0);

  // Continuous voice loop refs
  const continuousActiveRef = useRef(false);
  const continuousPausedRef = useRef(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const recognitionRestartingRef = useRef(false);
  const speechRecHealthyRef = useRef(true);
  const speechRecRetryCountRef = useRef(0);
  const lastFinalSpeechRecAtRef = useRef(0);
  const restartTimerRef = useRef<number | null>(null);
  const pendingSpeechPartsRef = useRef<string[]>([]);
  const speechDebounceTimerRef = useRef<number | null>(null);
  const onContinuousMessageRef = useRef<((text: string) => void) | null>(null);

  // Always-on real mic + VAD capture refs
  const vadStreamRef = useRef<MediaStream | null>(null);
  const vadAudioCtxRef = useRef<AudioContext | null>(null);
  const vadRafRef = useRef<number | null>(null);
  const vadRecorderRef = useRef<MediaRecorder | null>(null);
  const vadChunksRef = useRef<Blob[]>([]);
  const vadSpeakingRef = useRef(false);
  const vadPreSpeechStartMsRef = useRef(0);
  const vadRecordingStartedAtMsRef = useRef(0);
  const vadLastLoudMsRef = useRef(0);
  const vadLastFrameMsRef = useRef(0);
  const vadSpeechActiveMsRef = useRef(0);
  const vadPeakRmsRef = useRef(0);
  const vadNoiseFloorRef = useRef(0.005);
  const vadDiscardNextRef = useRef(false);
  const vadBusyRef = useRef(false);
  const lastMeterUpdateMsRef = useRef(0);

  // 24-hour session watchdog & wake lock refs
  const watchdogTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const recoveringMicRef = useRef(false);

  const localeRef = useRef(locale);
  localeRef.current = locale;
  const tokenRef = useRef(token);
  tokenRef.current = token;

  // Must be callable synchronously inside user click gestures to unlock audio for 24h
  const unlockAudioPlayback = useCallback(() => {
    const AudioCtx = getAudioContextCtor();
    if (AudioCtx) {
      if (!playbackAudioCtxRef.current || playbackAudioCtxRef.current.state === 'closed') {
        playbackAudioCtxRef.current = new AudioCtx();
      }
      const ctx = playbackAudioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      try {
        // Play a 1-sample silent buffer to satisfy strict browser autoplay gates
        const silentBuffer = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silentBuffer;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // Ignore silent unlock edge cases
      }
    }
    if (typeof Audio !== 'undefined' && !sharedAudioElRef.current) {
      sharedAudioElRef.current = new Audio();
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
  }, []);

  const requestWakeLock = useCallback(async () => {
    if (typeof navigator === 'undefined') return;
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock?.request || wakeLockRef.current) return;
    try {
      wakeLockRef.current = await nav.wakeLock.request('screen');
    } catch {
      // Wake lock optional
    }
  }, []);

  const stopSingleTurnRecognition = useCallback(() => {
    if (dictationRestartTimerRef.current !== null) {
      window.clearTimeout(dictationRestartTimerRef.current);
      dictationRestartTimerRef.current = null;
    }
    if (dictationRecRef.current) {
      try {
        dictationRecRef.current.onstart = null;
        dictationRecRef.current.onend = null;
        dictationRecRef.current.onerror = null;
        dictationRecRef.current.onresult = null;
        dictationRecRef.current.stop();
      } catch {
        // Ignore already-stopped recognition
      }
      dictationRecRef.current = null;
    }
  }, []);

  const cleanupSingleTurnRecording = useCallback(() => {
    stopSingleTurnRecognition();
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    dictationFinalPartsRef.current = [];
    dictationInterimRef.current = '';
    dictationCapturedAnyRef.current = false;
    dictationErroredRef.current = false;
    dictationLastEmittedRef.current = '';
  }, [stopSingleTurnRecognition]);

  const clearSpeechDebounce = useCallback(() => {
    if (speechDebounceTimerRef.current !== null) {
      window.clearTimeout(speechDebounceTimerRef.current);
      speechDebounceTimerRef.current = null;
    }
    pendingSpeechPartsRef.current = [];
  }, []);

  const cleanupVadCapture = useCallback(() => {
    if (vadRafRef.current !== null) {
      window.cancelAnimationFrame(vadRafRef.current);
      vadRafRef.current = null;
    }
    if (vadRecorderRef.current && vadRecorderRef.current.state !== 'inactive') {
      vadDiscardNextRef.current = true;
      try {
        vadRecorderRef.current.stop();
      } catch {
        // Ignore stop race
      }
    }
    vadRecorderRef.current = null;
    vadSpeakingRef.current = false;
    vadPreSpeechStartMsRef.current = 0;
    vadRecordingStartedAtMsRef.current = 0;
    vadSpeechActiveMsRef.current = 0;
    vadPeakRmsRef.current = 0;
    vadLastFrameMsRef.current = 0;
    vadChunksRef.current = [];
    if (vadAudioCtxRef.current) {
      vadAudioCtxRef.current.close().catch(() => {});
      vadAudioCtxRef.current = null;
    }
    if (vadStreamRef.current) {
      for (const track of vadStreamRef.current.getTracks()) {
        track.stop();
      }
      vadStreamRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const stopSpeechRecognitionOnly = useCallback(() => {
    clearSpeechDebounce();
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    recognitionRestartingRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onstart = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore already-stopped recognition
      }
      recognitionRef.current = null;
    }
    setInterimTranscript('');
  }, [clearSpeechDebounce]);

  const stopContinuousCapture = useCallback(() => {
    if (watchdogTimerRef.current !== null) {
      window.clearInterval(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
    stopSpeechRecognitionOnly();
    cleanupVadCapture();
    releaseWakeLock();
  }, [cleanupVadCapture, releaseWakeLock, stopSpeechRecognitionOnly]);

  const stopSpeaking = useCallback(() => {
    speechTokenRef.current += 1;

    if (activeGainNodeRef.current && playbackAudioCtxRef.current) {
      try {
        const gainNode = activeGainNodeRef.current;
        const nowTime = playbackAudioCtxRef.current.currentTime;
        gainNode.gain.cancelScheduledValues(nowTime);
        gainNode.gain.setValueAtTime(gainNode.gain.value, nowTime);
        gainNode.gain.linearRampToValueAtTime(0.0001, nowTime + 0.015);
      } catch {
        // Ignore gain fade failure
      }
    }

    if (activeBufferSourceRef.current) {
      const src = activeBufferSourceRef.current;
      const gain = activeGainNodeRef.current;
      activeBufferSourceRef.current = null;
      activeGainNodeRef.current = null;
      src.onended = null;
      window.setTimeout(() => {
        try {
          src.stop();
          src.disconnect();
          gain?.disconnect();
        } catch {
          // Ignore already-stopped source node
        }
      }, 20);
    } else {
      activeGainNodeRef.current = null;
    }

    if (sharedAudioElRef.current) {
      sharedAudioElRef.current.onended = null;
      sharedAudioElRef.current.onerror = null;
      sharedAudioElRef.current.pause();
      sharedAudioElRef.current.currentTime = 0;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speechSynthesis unavailability
      }
    }

    if (isPlayingAudioRef.current) {
      echoGuardUntilMsRef.current = Math.max(
        echoGuardUntilMsRef.current,
        Date.now() + POST_SPEECH_ECHO_GUARD_MS
      );
    }
    isPlayingAudioRef.current = false;
    setSynthesizingId(null);
    setPlayingId(null);
    if (continuousActiveRef.current && !continuousPausedRef.current) {
      setContinuousStatus('listening');
    }
  }, []);

  const handleRecognizedUtterance = useCallback((rawTranscript: string) => {
    const clean = rawTranscript.trim();
    if (!clean || !continuousActiveRef.current || continuousPausedRef.current) return;
    if (isNonSpeechArtifact(clean)) return;

    if (isPlayingAudioRef.current || Date.now() < echoGuardUntilMsRef.current) {
      return;
    }

    const normalized = normalizePhrase(clean);
    const lastSpoken = lastSpokenNormalizedRef.current;
    const elapsedSinceSpeech = Date.now() - lastSpokenAtRef.current;
    if (
      lastSpoken &&
      elapsedSinceSpeech < 5000 &&
      isLikelyEchoPhrase(normalized, lastSpoken)
    ) {
      return;
    }

    setInterimTranscript('');
    setContinuousStatus('processing');

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent<{ text: string }>('artix:message', { detail: { text: clean } })
      );
    } else if (onContinuousMessageRef.current) {
      onContinuousMessageRef.current(clean);
    }
  }, []);

  const startVadCaptureLoop = useCallback(async (): Promise<boolean> => {
    if (!continuousActiveRef.current || continuousPausedRef.current) return false;
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError(
        localeRef.current === 'he'
          ? 'הדפדפן אינו תומך בגישה למיקרופון.'
          : 'Microphone access requires a browser with getUserMedia support.'
      );
      return false;
    }

    try {
      cleanupVadCapture();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (!continuousActiveRef.current || continuousPausedRef.current) {
        for (const track of stream.getTracks()) track.stop();
        return false;
      }

      vadStreamRef.current = stream;
      const AudioCtx = getAudioContextCtor();
      if (!AudioCtx) {
        setVoiceError(
          localeRef.current === 'he'
            ? 'AudioContext אינו זמין בדפדפן.'
            : 'AudioContext is not supported in this browser.'
        );
        return false;
      }
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      vadAudioCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);

      const samples = new Float32Array(analyser.fftSize);
      const preferredMime = pickSupportedRecorderMime();
      const supportsRecorder = typeof MediaRecorder !== 'undefined';

      const beginUtteranceRecording = () => {
        if (!supportsRecorder || vadRecorderRef.current || !vadStreamRef.current) return;
        vadDiscardNextRef.current = false;
        vadSpeechActiveMsRef.current = VAD_PRE_SPEECH_TRIGGER_MS;
        vadPeakRmsRef.current = 0;
        const recorder = preferredMime
          ? new MediaRecorder(vadStreamRef.current, { mimeType: preferredMime })
          : new MediaRecorder(vadStreamRef.current);
        vadChunksRef.current = [];
        vadRecordingStartedAtMsRef.current = performance.now();

        recorder.ondataavailable = (ev: BlobEvent) => {
          if (ev.data && ev.data.size > 0) {
            vadChunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = async () => {
          const mime = recorder.mimeType || preferredMime || 'audio/webm';
          const blob = new Blob(vadChunksRef.current, { type: mime });
          const discarded = vadDiscardNextRef.current;
          const speechActiveMs = vadSpeechActiveMsRef.current;
          const peakRms = vadPeakRmsRef.current;
          const minPeakRequired = Math.max(0.018, vadNoiseFloorRef.current * 3.0);

          vadDiscardNextRef.current = false;
          vadChunksRef.current = [];
          vadRecorderRef.current = null;
          vadSpeakingRef.current = false;
          vadRecordingStartedAtMsRef.current = 0;
          vadSpeechActiveMsRef.current = 0;
          vadPeakRmsRef.current = 0;

          const recDeliveredRecently = Date.now() - lastFinalSpeechRecAtRef.current < 2000;
          const inEchoGuard =
            isPlayingAudioRef.current || Date.now() < echoGuardUntilMsRef.current;

          if (
            discarded ||
            inEchoGuard ||
            recDeliveredRecently ||
            speechActiveMs < VAD_MIN_SPEECH_ACTIVE_MS ||
            peakRms < minPeakRequired ||
            blob.size < VAD_MIN_BLOB_BYTES ||
            !continuousActiveRef.current ||
            continuousPausedRef.current ||
            vadBusyRef.current
          ) {
            if (
              continuousActiveRef.current &&
              !continuousPausedRef.current &&
              !isPlayingAudioRef.current
            ) {
              setContinuousStatus('listening');
            }
            return;
          }

          vadBusyRef.current = true;
          if (!isPlayingAudioRef.current) {
            setContinuousStatus('processing');
          }

          try {
            const base64Audio = await blobToBase64(blob);
            const { transcript } = await transcribeAudio(
              tokenRef.current,
              base64Audio,
              mime,
              localeRef.current
            );
            const cleaned = transcript.trim();
            if (cleaned && !isNonSpeechArtifact(cleaned)) {
              handleRecognizedUtterance(cleaned);
            } else if (
              continuousActiveRef.current &&
              !continuousPausedRef.current &&
              !isPlayingAudioRef.current
            ) {
              setContinuousStatus('listening');
            }
          } catch (err) {
            const msg = (err as Error).message || '';
            if (!/no speech detected/i.test(msg)) {
              setVoiceError(msg);
            }
            if (
              continuousActiveRef.current &&
              !continuousPausedRef.current &&
              !isPlayingAudioRef.current
            ) {
              setContinuousStatus('listening');
            }
          } finally {
            vadBusyRef.current = false;
          }
        };

        vadRecorderRef.current = recorder;
        recorder.start(250);
      };

      vadLastFrameMsRef.current = performance.now();

      const tick = () => {
        if (!continuousActiveRef.current || continuousPausedRef.current || !vadAudioCtxRef.current) {
          return;
        }

        analyser.getFloatTimeDomainData(samples);
        let sumSq = 0;
        for (let i = 0; i < samples.length; i++) {
          sumSq += samples[i] * samples[i];
        }
        const rms = Math.sqrt(sumSq / samples.length);
        const now = performance.now();
        const dtMs = vadLastFrameMsRef.current > 0 ? Math.min(80, Math.max(0, now - vadLastFrameMsRef.current)) : 16;
        vadLastFrameMsRef.current = now;

        const isEchoGated =
          isPlayingAudioRef.current || Date.now() < echoGuardUntilMsRef.current;

        if (now - lastMeterUpdateMsRef.current > 70) {
          lastMeterUpdateMsRef.current = now;
          setMicLevel(isEchoGated ? 0 : Math.min(1, rms * 14));
        }

        if (isEchoGated) {
          if (vadRecorderRef.current && vadRecorderRef.current.state === 'recording') {
            vadDiscardNextRef.current = true;
            vadSpeakingRef.current = false;
            try {
              vadRecorderRef.current.stop();
            } catch {
              // Ignore
            }
          }
          vadPreSpeechStartMsRef.current = 0;
          vadSpeechActiveMsRef.current = 0;
          vadPeakRmsRef.current = 0;
          vadRafRef.current = window.requestAnimationFrame(tick);
          return;
        }

        if (!vadSpeakingRef.current) {
          const updated = vadNoiseFloorRef.current * 0.96 + rms * 0.04;
          vadNoiseFloorRef.current = Math.max(0.003, Math.min(0.018, updated));
        }

        const speakThreshold = Math.max(0.015, vadNoiseFloorRef.current * 2.8);
        const silenceThreshold = Math.max(0.008, vadNoiseFloorRef.current * 1.8);

        if (!vadBusyRef.current) {
          if (!vadSpeakingRef.current) {
            if (rms > speakThreshold) {
              if (vadPreSpeechStartMsRef.current === 0) {
                vadPreSpeechStartMsRef.current = now;
              } else if (now - vadPreSpeechStartMsRef.current >= VAD_PRE_SPEECH_TRIGGER_MS) {
                vadSpeakingRef.current = true;
                vadPreSpeechStartMsRef.current = 0;
                vadLastLoudMsRef.current = now;
                beginUtteranceRecording();
                vadPeakRmsRef.current = Math.max(vadPeakRmsRef.current, rms);
              }
            } else {
              vadPreSpeechStartMsRef.current = 0;
            }
          } else {
            if (rms > vadPeakRmsRef.current) {
              vadPeakRmsRef.current = rms;
            }
            if (rms > silenceThreshold) {
              vadLastLoudMsRef.current = now;
              if (rms > speakThreshold * 0.85) {
                vadSpeechActiveMsRef.current += dtMs;
              }
            } else if (
              vadRecorderRef.current &&
              vadRecorderRef.current.state === 'recording' &&
              (now - vadLastLoudMsRef.current > VAD_SILENCE_COMMIT_MS ||
                now - vadRecordingStartedAtMsRef.current > VAD_MAX_UTTERANCE_MS)
            ) {
              vadSpeakingRef.current = false;
              vadRecorderRef.current.stop();
            }
          }
        }

        vadRafRef.current = window.requestAnimationFrame(tick);
      };

      vadRafRef.current = window.requestAnimationFrame(tick);
      return true;
    } catch (err) {
      cleanupVadCapture();
      continuousActiveRef.current = false;
      continuousPausedRef.current = false;
      setIsContinuousActive(false);
      setIsContinuousPaused(false);
      setContinuousStatus('stopped');
      setVoiceError(
        (err as Error).message ||
          (localeRef.current === 'he'
            ? 'הגישה למיקרופון נדחתה. אשרו מיקרופון בהגדרות הדפדפן.'
            : 'Microphone permission was denied or unavailable.')
      );
      return false;
    }
  }, [cleanupVadCapture, handleRecognizedUtterance]);

  const startSpeechRecognitionFastPath = useCallback(() => {
    if (!continuousActiveRef.current || continuousPausedRef.current || !speechRecHealthyRef.current) {
      return;
    }

    const SpeechRecognitionCtor = getSpeechRecognitionCtor();
    if (!SpeechRecognitionCtor) return;
    if (recognitionRestartingRef.current || recognitionRef.current) return;

    recognitionRestartingRef.current = true;
    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = localeRef.current === 'he' ? 'he-IL' : 'en-US';

    const scheduleFlushSpeechBuffer = (delayMs = SPEECH_REC_DEBOUNCE_MS) => {
      if (speechDebounceTimerRef.current !== null) {
        window.clearTimeout(speechDebounceTimerRef.current);
      }
      speechDebounceTimerRef.current = window.setTimeout(() => {
        speechDebounceTimerRef.current = null;
        if (!continuousActiveRef.current || continuousPausedRef.current) return;
        const combined = pendingSpeechPartsRef.current.join(' ').trim();
        pendingSpeechPartsRef.current = [];
        if (
          !combined ||
          isNonSpeechArtifact(combined) ||
          isPlayingAudioRef.current ||
          Date.now() < echoGuardUntilMsRef.current
        ) {
          return;
        }

        lastFinalSpeechRecAtRef.current = Date.now();
        if (vadRecorderRef.current && vadRecorderRef.current.state === 'recording') {
          vadDiscardNextRef.current = true;
          try {
            vadRecorderRef.current.stop();
          } catch {
            // Ignore
          }
        }
        handleRecognizedUtterance(combined);
      }, delayMs);
    };

    recognition.onstart = () => {
      recognitionRestartingRef.current = false;
      speechRecRetryCountRef.current = 0;
      if (continuousActiveRef.current && !continuousPausedRef.current && !isPlayingAudioRef.current) {
        setContinuousStatus('listening');
      }
    };

    recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
      if (isPlayingAudioRef.current || Date.now() < echoGuardUntilMsRef.current) {
        return;
      }

      let finalTranscript = '';
      let liveInterim = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const alt = result?.[0];
        const piece = alt?.transcript || '';
        if (!piece) continue;
        if (result.isFinal) {
          if (typeof alt.confidence === 'number' && alt.confidence > 0 && alt.confidence < 0.35) {
            continue;
          }
          finalTranscript += `${piece} `;
        } else {
          liveInterim += `${piece} `;
        }
      }

      const trimmedInterim = liveInterim.trim();
      if (trimmedInterim && !isNonSpeechArtifact(trimmedInterim)) {
        setInterimTranscript(trimmedInterim);
        if (pendingSpeechPartsRef.current.length > 0) {
          scheduleFlushSpeechBuffer(SPEECH_REC_INTERIM_EXTEND_MS);
        }
      }

      finalTranscript = finalTranscript.trim();
      if (!finalTranscript || isNonSpeechArtifact(finalTranscript)) return;

      pendingSpeechPartsRef.current.push(finalTranscript);
      setInterimTranscript(pendingSpeechPartsRef.current.join(' '));
      scheduleFlushSpeechBuffer(SPEECH_REC_DEBOUNCE_MS);
    };

    recognition.onerror = (event: BrowserSpeechRecognitionErrorEvent) => {
      recognitionRestartingRef.current = false;
      if (
        event.error === 'network' ||
        event.error === 'service-not-allowed' ||
        event.error === 'language-not-supported' ||
        event.error === 'not-allowed'
      ) {
        speechRecHealthyRef.current = false;
        stopSpeechRecognitionOnly();
        return;
      }
      if (event.error === 'audio-capture' && !vadStreamRef.current) {
        setVoiceError(
          localeRef.current === 'he'
            ? 'לא נמצא מיקרופון זמין.'
            : 'No microphone hardware was detected.'
        );
      }
    };

    recognition.onend = () => {
      recognitionRestartingRef.current = false;
      recognitionRef.current = null;
      if (
        continuousActiveRef.current &&
        !continuousPausedRef.current &&
        speechRecHealthyRef.current
      ) {
        const retryNum = speechRecRetryCountRef.current;
        const delay = retryNum === 0 ? 250 : Math.min(2000, 350 * (retryNum + 1));
        restartTimerRef.current = window.setTimeout(() => {
          restartTimerRef.current = null;
          startSpeechRecognitionFastPath();
        }, delay);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRestartingRef.current = false;
      recognitionRef.current = null;
      speechRecRetryCountRef.current += 1;
      if (continuousActiveRef.current && !continuousPausedRef.current) {
        const retryDelay = Math.min(3000, 400 * speechRecRetryCountRef.current);
        restartTimerRef.current = window.setTimeout(() => {
          restartTimerRef.current = null;
          startSpeechRecognitionFastPath();
        }, retryDelay);
      }
    }
  }, [handleRecognizedUtterance, stopSpeechRecognitionOnly]);

  // 24-hour watchdog: keeps AudioContext & playback AudioContext awake, heals ended mic tracks
  const startWatchdog = useCallback(() => {
    if (watchdogTimerRef.current !== null) {
      window.clearInterval(watchdogTimerRef.current);
    }

    watchdogTimerRef.current = window.setInterval(async () => {
      if (!continuousActiveRef.current || continuousPausedRef.current) return;

      if (vadAudioCtxRef.current && vadAudioCtxRef.current.state === 'suspended') {
        await vadAudioCtxRef.current.resume().catch(() => {});
      }
      if (playbackAudioCtxRef.current && playbackAudioCtxRef.current.state === 'suspended') {
        await playbackAudioCtxRef.current.resume().catch(() => {});
      }

      const stream = vadStreamRef.current;
      const hasLiveTrack = Boolean(
        stream && stream.getAudioTracks().some((t) => t.readyState === 'live')
      );

      if (!hasLiveTrack && !recoveringMicRef.current) {
        recoveringMicRef.current = true;
        try {
          await startVadCaptureLoop();
        } finally {
          recoveringMicRef.current = false;
        }
      }

      if (
        speechRecHealthyRef.current &&
        !recognitionRef.current &&
        !recognitionRestartingRef.current &&
        restartTimerRef.current === null
      ) {
        startSpeechRecognitionFastPath();
      }
    }, 5000);
  }, [startSpeechRecognitionFastPath, startVadCaptureLoop]);

  useEffect(() => {
    const onVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        continuousActiveRef.current &&
        !continuousPausedRef.current
      ) {
        void requestWakeLock();
        if (vadAudioCtxRef.current?.state === 'suspended') {
          void vadAudioCtxRef.current.resume().catch(() => {});
        }
        if (playbackAudioCtxRef.current?.state === 'suspended') {
          void playbackAudioCtxRef.current.resume().catch(() => {});
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [requestWakeLock]);

  useEffect(() => {
    if (
      continuousActiveRef.current &&
      !continuousPausedRef.current &&
      speechRecHealthyRef.current &&
      recognitionRef.current
    ) {
      stopSpeechRecognitionOnly();
      startSpeechRecognitionFastPath();
    }
  }, [locale, startSpeechRecognitionFastPath, stopSpeechRecognitionOnly]);

  const startContinuous = useCallback(
    async (onMessage?: (text: string) => void) => {
      setVoiceError(null);
      unlockAudioPlayback();
      setAutoSpeak(true);

      if (isRecording) {
        mediaRecorderRef.current?.stop();
      }
      if (onMessage) {
        onContinuousMessageRef.current = onMessage;
      }
      speechRecHealthyRef.current = true;
      speechRecRetryCountRef.current = 0;
      continuousActiveRef.current = true;
      continuousPausedRef.current = false;
      setIsContinuousActive(true);
      setIsContinuousPaused(false);
      setContinuousStatus('listening');

      stopSpeaking();
      stopContinuousCapture();
      echoGuardUntilMsRef.current = Math.max(
        echoGuardUntilMsRef.current,
        Date.now() + STARTUP_MIC_SETTLE_MS
      );

      const micReady = await startVadCaptureLoop();
      if (!micReady) return;

      void requestWakeLock();
      startSpeechRecognitionFastPath();
      startWatchdog();
    },
    [
      isRecording,
      requestWakeLock,
      startSpeechRecognitionFastPath,
      startVadCaptureLoop,
      startWatchdog,
      stopContinuousCapture,
      stopSpeaking,
      unlockAudioPlayback,
    ]
  );

  const togglePauseContinuous = useCallback(async () => {
    if (!continuousActiveRef.current) return;
    unlockAudioPlayback();
    const nextPaused = !continuousPausedRef.current;
    continuousPausedRef.current = nextPaused;
    setIsContinuousPaused(nextPaused);

    if (nextPaused) {
      stopContinuousCapture();
      stopSpeaking();
      setContinuousStatus('paused');
    } else {
      echoGuardUntilMsRef.current = Math.max(
        echoGuardUntilMsRef.current,
        Date.now() + STARTUP_MIC_SETTLE_MS
      );
      setContinuousStatus('listening');
      const micReady = await startVadCaptureLoop();
      if (micReady) {
        void requestWakeLock();
        startSpeechRecognitionFastPath();
        startWatchdog();
      }
    }
  }, [
    requestWakeLock,
    startSpeechRecognitionFastPath,
    startVadCaptureLoop,
    startWatchdog,
    stopContinuousCapture,
    stopSpeaking,
    unlockAudioPlayback,
  ]);

  const stopContinuous = useCallback(() => {
    continuousActiveRef.current = false;
    continuousPausedRef.current = false;
    setIsContinuousActive(false);
    setIsContinuousPaused(false);
    stopContinuousCapture();
    stopSpeaking();
    setContinuousStatus('stopped');
  }, [stopContinuousCapture, stopSpeaking]);

  const updateContinuousHandler = useCallback((onMessage: (text: string) => void) => {
    onContinuousMessageRef.current = onMessage;
  }, []);

  const notifyContinuousProcessing = useCallback(() => {
    if (continuousActiveRef.current && !continuousPausedRef.current) {
      setContinuousStatus('processing');
    }
  }, []);

  const notifyContinuousIdle = useCallback(() => {
    if (
      continuousActiveRef.current &&
      !continuousPausedRef.current &&
      !isPlayingAudioRef.current
    ) {
      setContinuousStatus('listening');
    }
  }, []);

  useEffect(() => {
    return () => {
      continuousActiveRef.current = false;
      continuousPausedRef.current = false;
      cleanupSingleTurnRecording();
      stopContinuousCapture();
      stopSpeaking();
      if (playbackAudioCtxRef.current) {
        playbackAudioCtxRef.current.close().catch(() => {});
        playbackAudioCtxRef.current = null;
      }
    };
  }, [cleanupSingleTurnRecording, stopContinuousCapture, stopSpeaking]);

  const startSingleTurnSpeechRecognition = useCallback(() => {
    if (!singleTurnActiveRef.current || dictationErroredRef.current) return;
    const SpeechRecognitionCtor = getSpeechRecognitionCtor();
    if (!SpeechRecognitionCtor || dictationRecRef.current) return;

    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = localeRef.current === 'he' ? 'he-IL' : 'en-US';

    recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
      if (!singleTurnActiveRef.current) return;
      let finalPiece = '';
      let interimPiece = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result?.[0]?.transcript || '';
        if (!text) continue;
        if (result.isFinal) {
          finalPiece += `${text} `;
        } else {
          interimPiece += `${text} `;
        }
      }

      if (finalPiece.trim()) {
        dictationFinalPartsRef.current.push(finalPiece.trim());
      }
      dictationInterimRef.current = interimPiece.trim();

      const combined = [
        ...dictationFinalPartsRef.current,
        dictationInterimRef.current,
      ]
        .filter(Boolean)
        .join(' ')
        .trim();

      if (combined) {
        dictationCapturedAnyRef.current = true;
        dictationLastEmittedRef.current = combined;
        onTranscriptCallbackRef.current?.(combined);
      }
    };

    recognition.onerror = (event: BrowserSpeechRecognitionErrorEvent) => {
      if (
        event.error === 'network' ||
        event.error === 'service-not-allowed' ||
        event.error === 'language-not-supported' ||
        event.error === 'not-allowed'
      ) {
        dictationErroredRef.current = true;
        stopSingleTurnRecognition();
      }
    };

    recognition.onend = () => {
      dictationRecRef.current = null;
      if (dictationInterimRef.current) {
        dictationFinalPartsRef.current.push(dictationInterimRef.current);
        dictationInterimRef.current = '';
      }
      if (singleTurnActiveRef.current && !dictationErroredRef.current) {
        dictationRestartTimerRef.current = window.setTimeout(() => {
          dictationRestartTimerRef.current = null;
          startSingleTurnSpeechRecognition();
        }, 180);
      }
    };

    dictationRecRef.current = recognition;
    try {
      recognition.start();
    } catch {
      dictationRecRef.current = null;
      dictationErroredRef.current = true;
    }
  }, [stopSingleTurnRecognition]);

  // Single-turn Mic dictation into the text input box (manual Speak button in bottom composer)
  const startRecording = useCallback(
    async (onTranscript: (text: string) => void) => {
      setVoiceError(null);
      unlockAudioPlayback();
      if (isRecording || isTranscribing) return;

      if (continuousActiveRef.current) {
        stopContinuous();
      }

      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setVoiceError(
          locale === 'he'
            ? 'הדפדפן אינו תומך בהקלטת מיקרופון.'
            : 'Microphone recording is not supported in this browser.'
        );
        return;
      }

      try {
        stopSpeaking();
        onTranscriptCallbackRef.current = onTranscript;
        singleTurnActiveRef.current = true;
        singleTurnSkipTranscribeRef.current = false;
        dictationFinalPartsRef.current = [];
        dictationInterimRef.current = '';
        dictationCapturedAnyRef.current = false;
        dictationErroredRef.current = false;

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        mediaStreamRef.current = stream;

        const preferredMime = pickSupportedRecorderMime();
        const recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);

        audioChunksRef.current = [];
        recorder.ondataavailable = (ev: BlobEvent) => {
          if (ev.data && ev.data.size > 0) {
            audioChunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = async () => {
          const mime = recorder.mimeType || preferredMime || 'audio/webm';
          const blob = new Blob(audioChunksRef.current, { type: mime });
          const skipTranscribe = singleTurnSkipTranscribeRef.current;
          const hadLiveDictation =
            dictationCapturedAnyRef.current && !dictationErroredRef.current;
          const liveDictatedText = [
            ...dictationFinalPartsRef.current,
            dictationInterimRef.current,
          ]
            .filter(Boolean)
            .join(' ')
            .trim();
          const lastEmitted = dictationLastEmittedRef.current;

          singleTurnActiveRef.current = false;
          singleTurnSkipTranscribeRef.current = false;
          cleanupSingleTurnRecording();
          setIsRecording(false);
          setRecordingSeconds(0);

          if (skipTranscribe) {
            return;
          }

          if (hadLiveDictation && liveDictatedText) {
            if (liveDictatedText !== lastEmitted) {
              onTranscriptCallbackRef.current?.(liveDictatedText);
            }
            return;
          }

          if (blob.size < 256) {
            return;
          }

          setIsTranscribing(true);
          try {
            const base64Audio = await blobToBase64(blob);
            const { transcript } = await transcribeAudio(
              tokenRef.current,
              base64Audio,
              mime,
              localeRef.current
            );
            if (transcript.trim() && onTranscriptCallbackRef.current) {
              onTranscriptCallbackRef.current(transcript.trim());
            }
          } catch (err) {
            setVoiceError((err as Error).message);
          } finally {
            setIsTranscribing(false);
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start(250);
        setIsRecording(true);
        setRecordingSeconds(0);
        timerRef.current = window.setInterval(() => {
          setRecordingSeconds((s) => s + 1);
        }, 1000);

        startSingleTurnSpeechRecognition();
      } catch (err) {
        singleTurnActiveRef.current = false;
        singleTurnSkipTranscribeRef.current = false;
        cleanupSingleTurnRecording();
        setIsRecording(false);
        setVoiceError(
          (err as Error).message ||
            (locale === 'he'
              ? 'גישה למיקרופון נדחתה.'
              : 'Microphone permission was denied.')
        );
      }
    },
    [
      cleanupSingleTurnRecording,
      isRecording,
      isTranscribing,
      locale,
      startSingleTurnSpeechRecognition,
      stopContinuous,
      stopSpeaking,
      unlockAudioPlayback,
    ]
  );

  const stopRecording = useCallback(
    (options?: { skipTranscribe?: boolean }) => {
      singleTurnActiveRef.current = false;
      if (options?.skipTranscribe) {
        singleTurnSkipTranscribeRef.current = true;
      }
      stopSingleTurnRecognition();
      const rec = mediaRecorderRef.current;
      if (rec && rec.state !== 'inactive') {
        rec.stop();
      } else {
        cleanupSingleTurnRecording();
        setIsRecording(false);
        setRecordingSeconds(0);
      }
    },
    [cleanupSingleTurnRecording, stopSingleTurnRecognition]
  );

  const playSynthesizedChunk = useCallback(
    async (
      audioBase64: string,
      mimeType: string,
      chunkText: string,
      currentSpeechToken: number
    ): Promise<void> => {
      if (currentSpeechToken !== speechTokenRef.current) return;

      // Primary path: unlocked Web Audio AudioContext (immune to async HTMLAudioElement autoplay blocks)
      const ctx = playbackAudioCtxRef.current;
      if (ctx && ctx.state !== 'closed') {
        try {
          if (ctx.state === 'suspended') {
            await ctx.resume().catch(() => {});
          }
          const wavBuffer = base64ToArrayBuffer(audioBase64);
          const decoded = await ctx.decodeAudioData(wavBuffer);
          if (currentSpeechToken !== speechTokenRef.current) return;

          await new Promise<void>((resolve) => {
            const source = ctx.createBufferSource();
            const gain = ctx.createGain();
            const dur = Math.max(0.05, decoded.duration);
            const nowAudioTime = ctx.currentTime;

            gain.gain.setValueAtTime(0.001, nowAudioTime);
            gain.gain.linearRampToValueAtTime(1.0, nowAudioTime + Math.min(0.012, dur * 0.25));
            if (dur > 0.04) {
              gain.gain.setValueAtTime(1.0, nowAudioTime + dur - 0.015);
              gain.gain.linearRampToValueAtTime(0.0001, nowAudioTime + dur);
            }

            source.buffer = decoded;
            source.connect(gain);
            gain.connect(ctx.destination);
            activeBufferSourceRef.current = source;
            activeGainNodeRef.current = gain;

            const maxWaitMs = Math.min(
              CHUNK_PLAYBACK_TIMEOUT_MS,
              Math.max(4000, Math.ceil(decoded.duration * 1000) + 2500)
            );
            const safetyTimer = window.setTimeout(() => {
              if (activeBufferSourceRef.current === source) {
                activeBufferSourceRef.current = null;
                activeGainNodeRef.current = null;
              }
              try {
                source.disconnect();
                gain.disconnect();
              } catch {
                // Ignore
              }
              resolve();
            }, maxWaitMs);

            source.onended = () => {
              window.clearTimeout(safetyTimer);
              if (activeBufferSourceRef.current === source) {
                activeBufferSourceRef.current = null;
                activeGainNodeRef.current = null;
              }
              try {
                source.disconnect();
                gain.disconnect();
              } catch {
                // Ignore
              }
              lastSpokenAtRef.current = Date.now();
              resolve();
            };

            source.start(0);
          });
          return;
        } catch {
          // Fall through cleanly to shared HTMLAudioElement / speechSynthesis
        }
      }

      if (currentSpeechToken !== speechTokenRef.current) return;

      // Secondary path: shared reusable HTMLAudioElement
      try {
        await new Promise<void>((resolve, reject) => {
          const audio = sharedAudioElRef.current || new Audio();
          sharedAudioElRef.current = audio;
          audio.src = `data:${mimeType};base64,${audioBase64}`;
          const safetyTimer = window.setTimeout(resolve, CHUNK_PLAYBACK_TIMEOUT_MS);

          audio.onended = () => {
            window.clearTimeout(safetyTimer);
            lastSpokenAtRef.current = Date.now();
            resolve();
          };
          audio.onerror = () => {
            window.clearTimeout(safetyTimer);
            reject(new Error('Audio element playback error'));
          };

          audio.play().catch((err) => {
            window.clearTimeout(safetyTimer);
            reject(err);
          });
        });
        return;
      } catch {
        // Tertiary path: browser speechSynthesis fallback so she NEVER goes silent
        if (currentSpeechToken === speechTokenRef.current) {
          await speakViaBrowserSynthesis(chunkText, localeRef.current);
        }
      }
    },
    []
  );

  const speakText = useCallback(
    async (text: string, messageId = 'latest') => {
      unlockAudioPlayback();
      const chunks = splitTextIntoSpeechChunks(text);
      if (chunks.length === 0) {
        notifyContinuousIdle();
        return;
      }

      setVoiceError(null);

      if (playingId === messageId && isPlayingAudioRef.current) {
        stopSpeaking();
        return;
      }

      stopSpeaking();
      clearSpeechDebounce();
      setInterimTranscript('');
      if (vadRecorderRef.current && vadRecorderRef.current.state === 'recording') {
        vadDiscardNextRef.current = true;
        try {
          vadRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      const currentSpeechToken = ++speechTokenRef.current;
      setSynthesizingId(messageId);
      isPlayingAudioRef.current = true;
      if (continuousActiveRef.current && !continuousPausedRef.current) {
        setContinuousStatus('speaking');
      }

      lastSpokenNormalizedRef.current = normalizePhrase(chunks.join(' '));
      lastSpokenAtRef.current = Date.now();

      type SynthResult = {
        audioBase64: string | null;
        mimeType: string | null;
        voiceName: VoiceName;
        fallback?: 'browser';
        retryAfterMs?: number;
      } | null;

      const safeSynthesize = async (chunk: string): Promise<SynthResult> => {
        if (Date.now() < ttsServerBypassUntilRef.current) {
          return {
            audioBase64: null,
            mimeType: null,
            voiceName,
            fallback: 'browser',
          };
        }
        try {
          const res = await synthesizeSpeech(tokenRef.current, chunk, voiceName, localeRef.current);
          if (!res.audioBase64 || res.fallback === 'browser') {
            const waitMs = Math.min(res.retryAfterMs || 600_000, 3_600_000);
            ttsServerBypassUntilRef.current = Date.now() + waitMs;
          }
          return res;
        } catch {
          return null;
        }
      };

      let nextPromise: Promise<SynthResult> | null = safeSynthesize(chunks[0]);

      try {
        setPlayingId(messageId);

        for (let idx = 0; idx < chunks.length; idx++) {
          if (currentSpeechToken !== speechTokenRef.current) {
            return;
          }

          const synthResult = await nextPromise;

          if (currentSpeechToken !== speechTokenRef.current) {
            return;
          }

          nextPromise =
            idx + 1 < chunks.length ? safeSynthesize(chunks[idx + 1]) : null;

          if (idx === 0) {
            setSynthesizingId(null);
          }

          if (synthResult && synthResult.audioBase64 && synthResult.mimeType) {
            await playSynthesizedChunk(
              synthResult.audioBase64,
              synthResult.mimeType,
              chunks[idx],
              currentSpeechToken
            );
          } else {
            // Smooth browser speechSynthesis fallback when cloud TTS free-tier quota is exhausted
            await speakViaBrowserSynthesis(
              chunks[idx],
              localeRef.current,
              () => currentSpeechToken !== speechTokenRef.current
            );
            lastSpokenAtRef.current = Date.now();
          }
        }
      } finally {
        if (currentSpeechToken === speechTokenRef.current) {
          isPlayingAudioRef.current = false;
          echoGuardUntilMsRef.current = Math.max(
            echoGuardUntilMsRef.current,
            Date.now() + POST_SPEECH_ECHO_GUARD_MS
          );
          clearSpeechDebounce();
          setPlayingId(null);
          setSynthesizingId(null);
          if (continuousActiveRef.current && !continuousPausedRef.current) {
            setContinuousStatus('listening');
          }
        }
      }
    },
    [
      clearSpeechDebounce,
      notifyContinuousIdle,
      playSynthesizedChunk,
      playingId,
      stopSpeaking,
      unlockAudioPlayback,
      voiceName,
    ]
  );

  const speakTextRef = useRef(speakText);
  speakTextRef.current = speakText;

  useEffect(() => {
    let active = true;

    function handleVoiceReply(event: Event) {
      if (!active) return;
      const custom = event as CustomEvent<{ text?: string; messageId?: string } | string>;
      const text =
        typeof custom.detail === 'string'
          ? custom.detail.trim()
          : custom.detail?.text?.trim();
      const messageId =
        typeof custom.detail === 'object' && custom.detail?.messageId
          ? custom.detail.messageId
          : `reply-${Date.now()}`;

      if (!text) {
        notifyContinuousIdle();
        return;
      }

      if (autoSpeakRef.current) {
        void speakTextRef.current(text, messageId);
      } else {
        notifyContinuousIdle();
      }
    }

    window.addEventListener('artix:reply', handleVoiceReply);
    return () => {
      active = false;
      window.removeEventListener('artix:reply', handleVoiceReply);
    };
  }, [notifyContinuousIdle]);

  return {
    isRecording,
    isTranscribing,
    recordingSeconds,
    autoSpeak,
    setAutoSpeak,
    voiceName,
    setVoiceName,
    synthesizingId,
    playingId,
    voiceError,
    clearVoiceError: () => setVoiceError(null),
    startRecording,
    stopRecording,
    speakText,
    stopSpeaking,
    // Continuous Voice Upgrade API
    isContinuousActive,
    isContinuousPaused,
    continuousStatus,
    micLevel,
    interimTranscript,
    startContinuous,
    togglePauseContinuous,
    stopContinuous,
    updateContinuousHandler,
    notifyContinuousProcessing,
    notifyContinuousIdle,
  };
}
