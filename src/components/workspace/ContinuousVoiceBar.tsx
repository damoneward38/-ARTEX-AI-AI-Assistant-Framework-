import React from 'react';
import { Mic, Pause, Play, Square } from 'lucide-react';
import { TranslationBundle } from '../../i18n/translations';
import type { ContinuousVoiceStatus } from '../../lib/useVoiceControls';

interface ContinuousVoiceBarProps {
  isActive: boolean;
  isPaused: boolean;
  status: ContinuousVoiceStatus;
  micLevel?: number;
  interimTranscript?: string;
  onStart: () => void;
  onTogglePause: () => void;
  onStop: () => void;
  t: TranslationBundle['voice'];
}

const BAR_FACTORS = [0.45, 0.9, 0.7, 0.5];

function levelHeightClass(level: number, factor: number): string {
  const scaled = level * factor;
  if (scaled > 0.55) return 'h-3.5';
  if (scaled > 0.35) return 'h-3';
  if (scaled > 0.2) return 'h-2.5';
  if (scaled > 0.1) return 'h-2';
  return 'h-1';
}

export const ContinuousVoiceBar: React.FC<ContinuousVoiceBarProps> = ({
  isActive,
  isPaused,
  status,
  micLevel = 0,
  interimTranscript = '',
  onStart,
  onTogglePause,
  onStop,
  t,
}) => {
  const statusLabel =
    status === 'listening'
      ? t.statusListening
      : status === 'paused'
      ? t.statusPaused
      : status === 'processing'
      ? t.statusProcessing
      : status === 'speaking'
      ? t.statusSpeaking
      : status === 'stopped'
      ? t.statusStopped
      : t.statusReady;

  const dotClass =
    status === 'listening'
      ? 'bg-[var(--accent-1)]'
      : status === 'speaking'
      ? 'bg-[#FF80AB]'
      : status === 'processing'
      ? 'bg-[var(--accent-3)]'
      : status === 'paused'
      ? 'bg-[#F59E0B]'
      : 'bg-[var(--text)]/35';

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-[var(--surface)]/80 p-1">
      <button
        type="button"
        disabled={isActive}
        onClick={onStart}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[30px] rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
          isActive
            ? 'bg-[var(--accent-1)]/15 text-[var(--accent-1)]/70 cursor-default'
            : 'bg-[var(--accent-1)]/15 text-[var(--accent-1)] hover:bg-[var(--accent-1)] hover:text-[#141417] cursor-pointer'
        }`}
      >
        <Mic className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{t.startVoice}</span>
      </button>

      <button
        type="button"
        disabled={!isActive}
        onClick={onTogglePause}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[30px] rounded-md border border-white/10 bg-[var(--bg)] text-xs font-medium text-[var(--text)] hover:border-[var(--accent-1)] hover:text-[var(--accent-1)] disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        {isPaused ? (
          <>
            <Play className="w-3 h-3 text-[var(--accent-1)]" aria-hidden="true" />
            <span>{t.resumeVoice}</span>
          </>
        ) : (
          <>
            <Pause className="w-3 h-3 text-[var(--accent-3)]" aria-hidden="true" />
            <span>{t.pauseVoice}</span>
          </>
        )}
      </button>

      <button
        type="button"
        disabled={!isActive}
        onClick={onStop}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[30px] rounded-md border border-white/10 bg-[var(--bg)] text-xs font-medium text-[var(--text)] hover:border-[var(--accent-2)] hover:text-[#FF80AB] disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Square className="w-3 h-3 text-[#FF80AB]" aria-hidden="true" />
        <span>{t.stopVoice}</span>
      </button>

      <div
        aria-live="polite"
        className="inline-flex items-center gap-2 px-2 text-xs text-[var(--text)]/85 whitespace-nowrap"
      >
        {isActive && !isPaused ? (
          <span
            aria-hidden="true"
            className="inline-flex items-center gap-0.5 h-4"
          >
            {BAR_FACTORS.map((factor, idx) => (
              <span
                key={idx}
                className={`w-0.5 rounded-full transition-all duration-75 ${
                  micLevel > 0.08 ? 'bg-[var(--accent-1)]' : 'bg-[var(--accent-1)]/40'
                } ${levelHeightClass(micLevel, factor)}`}
              />
            ))}
          </span>
        ) : (
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
        )}
        <span>{statusLabel}</span>
        {interimTranscript && (
          <span className="text-[var(--accent-1)] italic max-w-[160px] truncate">
            {interimTranscript}
          </span>
        )}
      </div>
    </div>
  );
};
