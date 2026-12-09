import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  GitBranch,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';

interface TelephonyProviderInfo {
  id: 'twilio' | 'ghl_voice';
  name: string;
  configured: boolean;
  requiresPaidAccount: boolean;
  fromNumber: string;
  supportsInbound: boolean;
  supportsOutbound: boolean;
  supportsBargeIn: boolean;
  supportsTermination: boolean;
  viaEnv?: boolean;
}

interface TelephonyTurn {
  id: string;
  callId: string;
  speaker: 'caller' | 'agent' | 'operator' | 'system';
  content: string;
  actionTaken: string;
  createdAt: string;
}

interface TelephonyPendingAction {
  type: 'schedule_followup' | 'update_deal' | 'create_task';
  title: string;
  description: string;
  scheduledFor?: string;
  contactName?: string;
  requiresConfirmation: boolean;
}

interface TelephonyCall {
  id: string;
  provider: 'twilio' | 'ghl_voice';
  direction: 'outbound' | 'inbound';
  mode: 'twilio_live' | 'interactive_session';
  externalCallSid: string;
  fromNumber: string;
  toNumber: string;
  contactId: string;
  contactName: string;
  agentId: string;
  aiProvider: 'gemini' | 'ollama';
  aiModel: string;
  status: 'initiating' | 'ringing' | 'active' | 'muted' | 'ended' | 'failed';
  muted: boolean;
  redirectNote: string;
  pendingAction: TelephonyPendingAction | null;
  createdTaskIds: string[];
  summary: string;
  briefingMarkdown: string;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
  updatedAt: string;
  turns?: TelephonyTurn[];
}

interface TelephonyOverview {
  providers: TelephonyProviderInfo[];
  aiProviders: {
    defaultProvider: 'gemini' | 'ollama';
    geminiConfigured: boolean;
    geminiModel: string;
    ollamaConfigured: boolean;
    ollamaModel: string;
  };
  webhooks: {
    voiceUrl: string;
    statusUrl: string;
  };
  calls: TelephonyCall[];
  tasks: Array<{
    id: string;
    title: string;
    description: string;
    status: string;
    createdAt: string;
  }>;
  agents: Array<{
    id: string;
    name: string;
    role: string;
    defaultProvider: string;
    defaultModel: string;
  }>;
  contacts: Array<{
    id: string;
    name: string;
    email: string;
    phone: string;
    title: string;
    leadStatus: string;
  }>;
}

interface TelephonyPanelProps {
  token: string;
  onNotice?: (msg: string) => void;
  onError?: (msg: string) => void;
  onOpenCommsSettings?: () => void;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const TelephonyPanel: React.FC<TelephonyPanelProps> = ({
  token,
  onNotice,
  onError,
  onOpenCommsSettings,
}) => {
  const [overview, setOverview] = useState<TelephonyOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedCallId, setSelectedCallId] = useState<string>('');
  const [aiProvider, setAiProvider] = useState<'gemini' | 'ollama'>('gemini');
  const [agentId, setAgentId] = useState<string>('');
  const [contactId, setContactId] = useState<string>('');
  const [toNumber, setToNumber] = useState<string>('');
  const [openingGoal, setOpeningGoal] = useState<string>('');
  const [inboundFrom, setInboundFrom] = useState<string>('+15550194420');
  const [inboundCallerName, setInboundCallerName] = useState<string>('');
  const [utteranceInput, setUtteranceInput] = useState<string>('');
  const [redirectInput, setRedirectInput] = useState<string>('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [voicePlayback, setVoicePlayback] = useState<boolean>(false);
  const [listeningMic, setListeningMic] = useState<boolean>(false);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const recognitionRef = useRef<{ stop?: () => void } | null>(null);

  const loadOverview = async () => {
    try {
      const data = await apiRequest<TelephonyOverview>('/telephony/overview', token);
      setOverview(data);
      if (data.calls.length > 0 && (!selectedCallId || !data.calls.some((c) => c.id === selectedCallId))) {
        setSelectedCallId(data.calls[0].id);
      }
    } catch (err) {
      onError?.((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, [token]);

  const activeCall = useMemo(
    () => overview?.calls.find((c) => c.id === selectedCallId) || overview?.calls[0] || null,
    [overview, selectedCallId]
  );

  useEffect(() => {
    if (!activeCall || activeCall.status === 'ended') return;
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeCall?.id, activeCall?.status]);

  const speakText = (text: string) => {
    if (!voicePlayback || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore browser TTS restriction errors
    }
  };

  const twilioProvider = overview?.providers.find((p) => p.id === 'twilio');
  const ghlVoiceProvider = overview?.providers.find((p) => p.id === 'ghl_voice');

  const handleStartOutbound = async (options: { callMe?: boolean; mode?: 'auto' | 'interactive_session' }) => {
    setBusyAction('outbound');
    try {
      const res = await apiRequest<{ call: TelephonyCall }>('/telephony/calls/outbound', token, {
        method: 'POST',
        body: JSON.stringify({
          toNumber: toNumber.trim(),
          callMe: Boolean(options.callMe),
          contactId,
          agentId,
          aiProvider,
          mode: options.mode || 'auto',
          openingGoal: openingGoal.trim(),
        }),
      });
      await loadOverview();
      if (res.call?.id) {
        setSelectedCallId(res.call.id);
        const firstAgentTurn = res.call.turns?.find((t) => t.speaker === 'agent');
        if (firstAgentTurn) speakText(firstAgentTurn.content);
      }
      onNotice?.(
        res.call?.mode === 'twilio_live'
          ? `Live Twilio outbound call initiated (${res.call.externalCallSid}).`
          : 'Interactive AI voice call session started.'
      );
    } catch (err) {
      onError?.((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartInbound = async () => {
    setBusyAction('inbound');
    try {
      const res = await apiRequest<{ call: TelephonyCall }>('/telephony/calls/inbound-simulate', token, {
        method: 'POST',
        body: JSON.stringify({
          fromNumber: inboundFrom.trim() || '+15550194420',
          callerName: inboundCallerName.trim(),
          contactId,
          agentId,
          aiProvider,
        }),
      });
      await loadOverview();
      if (res.call?.id) {
        setSelectedCallId(res.call.id);
        const firstAgentTurn = res.call.turns?.find((t) => t.speaker === 'agent');
        if (firstAgentTurn) speakText(firstAgentTurn.content);
      }
      onNotice?.('Inbound AI call session answered.');
    } catch (err) {
      onError?.((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendTurn = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeCall || !utteranceInput.trim()) return;
    setBusyAction('turn');
    try {
      const res = await apiRequest<{ reply: string; call: TelephonyCall }>(
        `/telephony/calls/${activeCall.id}/turn`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            message: utteranceInput.trim(),
            speaker: 'caller',
            aiProvider,
          }),
        }
      );
      setUtteranceInput('');
      if (res.reply) speakText(res.reply);
      await loadOverview();
    } catch (err) {
      onError?.((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRedirectCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCall || !redirectInput.trim()) return;
    setBusyAction('redirect');
    try {
      const res = await apiRequest<{ result?: { reply?: string } }>(
        `/telephony/calls/${activeCall.id}/redirect`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            instruction: redirectInput.trim(),
            speakNow: true,
          }),
        }
      );
      setRedirectInput('');
      if (res.result?.reply) speakText(res.result.reply);
      await loadOverview();
      onNotice?.('Call redirected with live operator instruction.');
    } catch (err) {
      onError?.((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleMute = async () => {
    if (!activeCall) return;
    setBusyAction('mute');
    try {
      await apiRequest(`/telephony/calls/${activeCall.id}/mute`, token, {
        method: 'PATCH',
        body: JSON.stringify({ muted: !activeCall.muted }),
      });
      await loadOverview();
    } catch (err) {
      onError?.((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmPendingAction = async (decision: 'confirm' | 'cancel') => {
    if (!activeCall) return;
    setBusyAction('confirm');
    try {
      const res = await apiRequest<{ createdTask?: { title: string } | null }>(
        `/telephony/calls/${activeCall.id}/confirm-action`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({ decision }),
        }
      );
      await loadOverview();
      onNotice?.(
        decision === 'confirm' && res.createdTask
          ? `Confirmed and created task: ${res.createdTask.title}`
          : 'Pending action canceled.'
      );
    } catch (err) {
      onError?.((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleEndCall = async () => {
    if (!activeCall) return;
    setBusyAction('end');
    try {
      await apiRequest(`/telephony/calls/${activeCall.id}/end`, token, {
        method: 'POST',
      });
      await loadOverview();
      onNotice?.('Call terminated and Executive Business Briefing generated.');
    } catch (err) {
      onError?.((err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteCall = async (id: string) => {
    try {
      await apiRequest(`/telephony/calls/${id}`, token, { method: 'DELETE' });
      await loadOverview();
    } catch (err) {
      onError?.((err as Error).message);
    }
  };

  const toggleBrowserMic = () => {
    if (listeningMic) {
      recognitionRef.current?.stop?.();
      setListeningMic(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      onError?.('Browser speech recognition is unavailable here; type your spoken phrase below to test the call.');
      return;
    }
    const rec = new Rec();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setUtteranceInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListeningMic(false);
    rec.onend = () => setListeningMic(false);
    recognitionRef.current = rec;
    setListeningMic(true);
    rec.start();
  };

  const liveElapsedSeconds = useMemo(() => {
    if (!activeCall) return 0;
    if (activeCall.status === 'ended') return activeCall.durationSeconds;
    const startedMs = new Date(activeCall.startedAt).getTime();
    if (!Number.isFinite(startedMs)) return activeCall.durationSeconds;
    return Math.max(activeCall.durationSeconds, Math.round((nowTick - startedMs) / 1000));
  }, [activeCall, nowTick]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-xs text-[#B39DDB]">
        <Loader2 className="w-4 h-4 animate-spin mr-2" />
        Loading ARTEX Telephony Engine...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Provider & AI Registry Readiness Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#E0E0E0]">Twilio Programmable Voice</span>
            <span
              className={`font-mono-tabular text-[11px] font-semibold ${
                twilioProvider?.configured ? 'text-[#4ADE80]' : 'text-[#FDE047]'
              }`}
            >
              {twilioProvider?.configured ? 'LIVE READY' : 'INTERACTIVE MODE'}
            </span>
          </div>
          <p className="text-[11px] text-[#B39DDB]">
            {twilioProvider?.configured
              ? `Caller ID: ${twilioProvider.fromNumber} · PSTN Inbound + Outbound active`
              : 'Configure Twilio SID/Token in Comms & Scheduler to dial real PSTN phones, or test live AI voice calls interactively below.'}
          </p>
          {!twilioProvider?.configured && onOpenCommsSettings && (
            <button
              type="button"
              onClick={onOpenCommsSettings}
              className="text-[11px] text-[#00B8D4] hover:underline cursor-pointer"
            >
              Open Comms & Twilio Secrets →
            </button>
          )}
        </div>

        <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#E0E0E0]">Modular Voice Adapters</span>
            <span className="font-mono-tabular text-[11px] text-[#00B8D4]">
              {ghlVoiceProvider?.configured ? 'TWILIO + GHL HOOKED' : 'TWILIO + MODULAR GHL'}
            </span>
          </div>
          <p className="text-[11px] text-[#B39DDB]">
            Zero paid GoHighLevel account required. Credentials are stored strictly in encrypted server secrets and webhooks verify X-Twilio-Signature.
          </p>
          {overview?.webhooks.voiceUrl && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(overview.webhooks.voiceUrl);
                onNotice?.('Copied Twilio Voice Webhook URL to clipboard.');
              }}
              className="inline-flex items-center gap-1 text-[11px] text-[#00B8D4] hover:underline cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              <span>Copy Twilio Voice Webhook URL</span>
            </button>
          )}
        </div>

        <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#E0E0E0]">AI Voice Brain (Registry)</span>
            <span className="font-mono-tabular text-[11px] text-[#4ADE80]">
              {aiProvider === 'gemini' ? 'GEMINI DEFAULT' : 'LOCAL OLLAMA'}
            </span>
          </div>
          <select
            value={aiProvider}
            onChange={(e) => setAiProvider(e.target.value as 'gemini' | 'ollama')}
            className="w-full px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
          >
            <option value="gemini">
              Gemini ({overview?.aiProviders.geminiModel || 'Default'})
              {overview?.aiProviders.geminiConfigured ? ' · Ready' : ' · Unavailable'}
            </option>
            <option value="ollama">
              Ollama ({overview?.aiProviders.ollamaModel || 'qwen2.5:0.5b'}) · Local Option
            </option>
          </select>
          <div className="flex items-center justify-between text-[11px] text-[#B39DDB]">
            <button
              type="button"
              onClick={() => setVoicePlayback((v) => !v)}
              className="inline-flex items-center gap-1 hover:text-[#00B8D4] cursor-pointer"
            >
              {voicePlayback ? <Volume2 className="w-3.5 h-3.5 text-[#4ADE80]" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{voicePlayback ? 'Spoken Audio Playback ON' : 'Spoken Audio Playback OFF'}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="inline-flex items-center gap-1 hover:text-[#00B8D4] cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Dialer/Inbound + Live Call Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Launch Outbound & Inbound + History */}
        <div className="lg:col-span-5 space-y-5">
          {/* Outbound Dialer */}
          <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-5 space-y-3.5">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#E0E0E0]">
                <PhoneCall className="w-4 h-4 text-[#00B8D4]" />
                <span>Outbound AI Voice Call</span>
              </div>
              <span className="text-[11px] text-[#B39DDB]">CRM + Tasks Linked</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="block text-[11px] text-[#B39DDB] mb-1">CRM Contact (optional)</label>
                <select
                  value={contactId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setContactId(id);
                    const c = overview?.contacts.find((x) => x.id === id);
                    if (c?.phone) setToNumber(c.phone);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                >
                  <option value="">Manual Phone / Custom Caller</option>
                  {overview?.contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#B39DDB] mb-1">Agent Role Persona</label>
                <select
                  value={agentId}
                  onChange={(e) => setAgentId(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                >
                  <option value="">ARTEX Executive Voice Specialist</option>
                  {overview?.agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <input
                type="tel"
                dir="ltr"
                value={toNumber}
                onChange={(e) => setToNumber(e.target.value)}
                placeholder="Destination E.164 phone (e.g. +15551234567)"
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
              />
              <input
                type="text"
                value={openingGoal}
                onChange={(e) => setOpeningGoal(e.target.value)}
                placeholder="Call objective (e.g. Confirm security audit kickoff on Thursday)"
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleStartOutbound({ mode: 'auto' })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#00B8D4] text-[#141417] text-xs font-semibold hover:bg-[#4DD0E1] disabled:opacity-50 cursor-pointer"
              >
                {busyAction === 'outbound' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Phone className="w-3.5 h-3.5" />}
                <span>{twilioProvider?.configured ? 'Dial Outbound Call' : 'Start Interactive Outbound'}</span>
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleStartOutbound({ callMe: true, mode: 'auto' })}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#00B8D4]/50 bg-[#00B8D4]/10 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Call Me</span>
              </button>
            </div>
          </div>

          {/* Inbound Call Desk */}
          <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2 font-semibold text-[#E0E0E0]">
                <PhoneIncoming className="w-4 h-4 text-[#4ADE80]" />
                <span>Inbound Call Reception</span>
              </div>
              <span className="text-[11px] text-[#B39DDB]">Live Webhook + Interactive</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="tel"
                dir="ltr"
                value={inboundFrom}
                onChange={(e) => setInboundFrom(e.target.value)}
                placeholder="Caller phone (+1...)"
                className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
              />
              <input
                type="text"
                value={inboundCallerName}
                onChange={(e) => setInboundCallerName(e.target.value)}
                placeholder="Caller name (auto-matched in CRM)"
                className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
              />
            </div>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleStartInbound()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#4ADE80]/40 bg-[#4ADE80]/10 text-xs font-medium text-[#4ADE80] hover:bg-[#4ADE80] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
            >
              {busyAction === 'inbound' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PhoneIncoming className="w-3.5 h-3.5" />}
              <span>Answer / Test Inbound Call</span>
            </button>
          </div>

          {/* Call History */}
          <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-5 space-y-3 text-xs">
            <div className="font-semibold text-[#E0E0E0] border-b border-white/10 pb-2">
              Call History ({overview?.calls.length || 0})
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {(!overview?.calls || overview.calls.length === 0) ? (
                <div className="text-[#B39DDB] py-4 text-center">No calls recorded yet.</div>
              ) : (
                overview.calls.map((c) => {
                  const selected = c.id === activeCall?.id;
                  return (
                    <div
                      key={c.id}
                      onClick={() => setSelectedCallId(c.id)}
                      className={`rounded-lg border p-2.5 cursor-pointer transition-colors ${
                        selected
                          ? 'border-[#00B8D4] bg-[#00B8D4]/10'
                          : 'border-white/10 bg-[var(--bg)] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-medium text-[#E0E0E0] truncate">
                          {c.direction === 'inbound' ? 'Inbound' : 'Outbound'} · {c.contactName || c.toNumber || c.fromNumber}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-mono-tabular text-[10px] font-semibold uppercase ${
                              c.status === 'ended' ? 'text-[#B39DDB]' : 'text-[#4ADE80]'
                            }`}
                          >
                            {c.status}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteCall(c.id);
                            }}
                            className="text-[#E0E0E0]/40 hover:text-[#FF80AB] cursor-pointer"
                            aria-label="Delete call"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="text-[11px] text-[#B39DDB] flex items-center justify-between mt-1">
                        <span>{c.aiProvider.toUpperCase()} · {c.mode === 'twilio_live' ? 'Twilio PSTN' : 'Interactive'}</span>
                        <span className="font-mono-tabular">{formatDuration(c.durationSeconds)}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Live Call Console, Interrupt/Redirect, Transcript & Briefing */}
        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-5 space-y-4">
            {!activeCall ? (
              <div className="py-16 text-center space-y-2">
                <Phone className="w-8 h-8 text-[#00B8D4]/50 mx-auto" />
                <div className="text-sm font-medium text-[#E0E0E0]">No Active Call Selected</div>
                <p className="text-xs text-[#B39DDB] max-w-md mx-auto">
                  Start an Outbound AI Call, click Call Me, or Answer an Inbound Call to begin a real-time speech conversation connected to CRM records and task workflows.
                </p>
              </div>
            ) : (
              <>
                {/* Call Header & Termination / Mute Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#E0E0E0]">
                        {activeCall.contactName || activeCall.toNumber || activeCall.fromNumber}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono-tabular uppercase ${
                          activeCall.status === 'ended'
                            ? 'border-white/15 text-[#B39DDB]'
                            : activeCall.muted
                              ? 'border-[#FDE047]/40 bg-[#FDE047]/10 text-[#FDE047]'
                              : 'border-[#4ADE80]/40 bg-[#4ADE80]/10 text-[#4ADE80]'
                        }`}
                      >
                        {activeCall.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#B39DDB] font-mono-tabular mt-0.5 flex items-center gap-2">
                      <Clock className="w-3 h-3" />
                      <span>Duration {formatDuration(liveElapsedSeconds)}</span>
                      <span>·</span>
                      <span>{activeCall.direction.toUpperCase()}</span>
                      <span>·</span>
                      <span>{activeCall.aiProvider.toUpperCase()} ({activeCall.aiModel})</span>
                    </div>
                  </div>

                  {activeCall.status !== 'ended' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleToggleMute()}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                          activeCall.muted
                            ? 'border-[#FDE047] bg-[#FDE047]/15 text-[#FDE047]'
                            : 'border-white/15 bg-[var(--bg)] text-[#E0E0E0] hover:border-[#00B8D4]'
                        }`}
                      >
                        {activeCall.muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                        <span>{activeCall.muted ? 'Unmute' : 'Mute'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleEndCall()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#8A003C] text-white text-xs font-semibold hover:bg-[#b0004d] disabled:opacity-50 cursor-pointer"
                      >
                        <PhoneOff className="w-3.5 h-3.5" />
                        <span>End Call</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Confirmation Gate for High-Impact Actions */}
                {activeCall.pendingAction && (
                  <div className="rounded-lg border border-[#FDE047]/50 bg-[#FDE047]/10 p-3.5 space-y-2 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-[#FDE047]">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>Confirmation Required Before Executing Business Action</span>
                    </div>
                    <p className="text-[#E0E0E0]">
                      <strong>{activeCall.pendingAction.title}</strong> — {activeCall.pendingAction.description}
                    </p>
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleConfirmPendingAction('confirm')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#4ADE80] text-[#141417] text-xs font-semibold hover:opacity-90 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Confirm &amp; Schedule Task</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleConfirmPendingAction('cancel')}
                        className="px-3 py-1.5 rounded border border-white/20 text-[#E0E0E0] text-xs hover:bg-white/10 cursor-pointer"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                )}

                {/* Live Transcript */}
                <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-3.5 space-y-2.5 max-h-72 overflow-y-auto">
                  {(!activeCall.turns || activeCall.turns.length === 0) ? (
                    <div className="text-xs text-[#B39DDB]">Waiting for voice transcript turns...</div>
                  ) : (
                    activeCall.turns.map((turn) => (
                      <div
                        key={turn.id}
                        className={`rounded-lg p-2.5 text-xs space-y-1 ${
                          turn.speaker === 'agent'
                            ? 'bg-[#00B8D4]/10 border border-[#00B8D4]/25 text-[#E0E0E0]'
                            : turn.speaker === 'operator'
                              ? 'bg-[#FDE047]/10 border border-[#FDE047]/30 text-[#FDE047]'
                              : turn.speaker === 'system'
                                ? 'bg-white/5 border border-white/10 text-[#B39DDB]'
                                : 'bg-[var(--surface)] border border-white/10 text-[#E0E0E0]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono-tabular uppercase opacity-75">
                          <span>{turn.speaker}</span>
                          <span>{new Date(turn.createdAt).toLocaleTimeString()}</span>
                        </div>
                        <div className="whitespace-pre-wrap">{turn.content}</div>
                        {turn.actionTaken && (
                          <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4ADE80] pt-0.5">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{turn.actionTaken}</span>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Caller Speech / Operator Redirect Controls */}
                {activeCall.status !== 'ended' && (
                  <div className="space-y-3">
                    <form onSubmit={handleSendTurn} className="flex gap-2">
                      <button
                        type="button"
                        onClick={toggleBrowserMic}
                        title="Dictate speech via browser microphone"
                        className={`px-3 py-2 rounded-lg border text-xs cursor-pointer ${
                          listeningMic
                            ? 'border-[#FF4D6D] bg-[#8A003C]/30 text-[#FF80AB]'
                            : 'border-white/15 bg-[var(--bg)] text-[#E0E0E0] hover:border-[#00B8D4]'
                        }`}
                      >
                        {listeningMic ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      </button>
                      <input
                        type="text"
                        value={utteranceInput}
                        onChange={(e) => setUtteranceInput(e.target.value)}
                        placeholder={
                          activeCall.muted
                            ? 'Call muted — unmute or send note...'
                            : 'Speak or enter caller message (e.g. "Create a task to review SOC2 scope tomorrow")'
                        }
                        className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
                      />
                      <button
                        type="submit"
                        disabled={busyAction !== null || !utteranceInput.trim()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#00B8D4] text-[#141417] text-xs font-semibold hover:bg-[#4DD0E1] disabled:opacity-50 cursor-pointer"
                      >
                        {busyAction === 'turn' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        <span>Speak</span>
                      </button>
                    </form>

                    <form onSubmit={handleRedirectCall} className="flex gap-2 pt-1 border-t border-white/10">
                      <input
                        type="text"
                        value={redirectInput}
                        onChange={(e) => setRedirectInput(e.target.value)}
                        placeholder="Interrupt & Redirect Agent (e.g. Pivot to annual enterprise pricing & book a Friday demo)"
                        className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg)] border border-[#FDE047]/30 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#FDE047]"
                      />
                      <button
                        type="submit"
                        disabled={busyAction !== null || !redirectInput.trim()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#FDE047]/50 bg-[#FDE047]/15 text-xs font-medium text-[#FDE047] hover:bg-[#FDE047] hover:text-[#141417] disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        <GitBranch className="w-3.5 h-3.5" />
                        <span>Interrupt &amp; Redirect</span>
                      </button>
                    </form>
                  </div>
                )}

                {/* Executive Business Briefing (shown after call completion) */}
                {activeCall.briefingMarkdown && (
                  <div className="rounded-lg border border-[#00B8D4]/40 bg-[var(--bg)] p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between font-semibold text-[#00B8D4]">
                      <span>Executive Call Business Briefing</span>
                      <span className="font-mono-tabular text-[11px] text-[#B39DDB]">
                        {activeCall.createdTaskIds.length} Tasks Linked
                      </span>
                    </div>
                    <div className="text-[#E0E0E0] whitespace-pre-wrap leading-relaxed">
                      {activeCall.briefingMarkdown}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Generated Business Tasks Panel */}
          <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="font-semibold text-[#E0E0E0]">Recent Spoken &amp; Workflow Tasks</span>
              <span className="text-[11px] text-[#B39DDB]">{overview?.tasks.length || 0} Total</span>
            </div>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {(!overview?.tasks || overview.tasks.length === 0) ? (
                <div className="text-[#B39DDB] py-3">
                  Tasks created from spoken call requests appear here and in the Workspace Tasks pipeline.
                </div>
              ) : (
                overview.tasks.slice(0, 8).map((task) => (
                  <div
                    key={task.id}
                    className="rounded-lg border border-white/10 bg-[var(--bg)] p-2.5 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#E0E0E0] truncate">{task.title}</div>
                      <div className="text-[11px] text-[#B39DDB] line-clamp-2 mt-0.5">
                        {task.description}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded border border-[#00B8D4]/30 bg-[#00B8D4]/10 text-[10px] font-mono-tabular uppercase text-[#00B8D4] shrink-0">
                      {task.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
