import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Columns2,
  FileCode2,
  FileText,
  Layers,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Paperclip,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Locale, TranslationBundle } from '../../i18n/translations';
import {
  apiRequest,
  fetchPluginCatalog,
  streamPipelineRun,
  uploadDocumentFile,
  VoiceName,
} from '../../lib/api';
import { useVoiceControls } from '../../lib/useVoiceControls';
import { ContinuousVoiceBar } from './ContinuousVoiceBar';
import {
  PIPELINES,
  PLUGINS,
} from '../../shared/plugins';
import type {
  PipelineDefinition,
  PipelineId,
  PipelineSSEEvent,
  PluginDefinition,
  PluginId,
  StageProgressState,
  UploadedDocumentMeta,
} from '../../shared/plugins';
import type { AgentRecord } from './AgentsView';

interface LiveWorkViewProps {
  token: string;
  locale: Locale;
  t: TranslationBundle['work'];
  voiceT: TranslationBundle['voice'];
}

interface PaneMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: UploadedDocumentMeta[];
  createdAt: string;
}

interface PaneState {
  id: 'A' | 'B';
  conversationId?: string;
  pipelineId: PipelineId;
  selectedPluginIds: PluginId[];
  agentId: string;
  provider: 'gemini' | 'openai' | 'anthropic' | 'ollama';
  attachedDocs: UploadedDocumentMeta[];
  messages: PaneMessage[];
  liveRunId: string | null;
  liveActivePlugins: PluginId[];
  liveStages: StageProgressState[];
  isRunning: boolean;
  isUploading: boolean;
  error: string | null;
}

function createInitialPane(id: 'A' | 'B'): PaneState {
  return {
    id,
    conversationId: undefined,
    pipelineId: 'auto-adaptive',
    selectedPluginIds: [],
    agentId: '',
    provider: 'gemini',
    attachedDocs: [],
    messages: [],
    liveRunId: null,
    liveActivePlugins: [],
    liveStages: [],
    isRunning: false,
    isUploading: false,
    error: null,
  };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const LiveWorkView: React.FC<LiveWorkViewProps> = ({ token, locale, t, voiceT }) => {
  const [isSplit, setIsSplit] = useState(false);
  const [activePaneId, setActivePaneId] = useState<'A' | 'B'>('A');
  const [panes, setPanes] = useState<{ A: PaneState; B: PaneState }>({
    A: createInitialPane('A'),
    B: createInitialPane('B'),
  });
  const [draftPrompts, setDraftPrompts] = useState<{ A: string; B: string }>({
    A: '',
    B: '',
  });
  const [showPluginsDrawer, setShowPluginsDrawer] = useState(false);
  const [plugins, setPlugins] = useState<PluginDefinition[]>(Object.values(PLUGINS));
  const [pipelines, setPipelines] = useState<PipelineDefinition[]>(PIPELINES);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [dragActive, setDragActive] = useState(false);

  const voice = useVoiceControls({ token, locale });
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const autoSpeakRef = useRef(voice.autoSpeak);
  autoSpeakRef.current = voice.autoSpeak;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRefs = useRef<{ A: AbortController | null; B: AbortController | null }>({
    A: null,
    B: null,
  });
  const scrollRefs = useRef<{ A: HTMLDivElement | null; B: HTMLDivElement | null }>({
    A: null,
    B: null,
  });

  useEffect(() => {
    fetchPluginCatalog(token)
      .then((catalog) => {
        if (catalog.plugins?.length) setPlugins(catalog.plugins);
        if (catalog.pipelines?.length) setPipelines(catalog.pipelines);
      })
      .catch(() => {
        // Fallback to shared static definitions if offline
      });

    apiRequest<AgentRecord[]>('/agents', token)
      .then((list) =>
        setAgents((Array.isArray(list) ? list : []).filter((a) => a.enabled === 1))
      )
      .catch(() => {
        setAgents([]);
      });
  }, [token]);

  const updatePane = (paneId: 'A' | 'B', updater: (prev: PaneState) => PaneState) => {
    setPanes((prev) => ({
      ...prev,
      [paneId]: updater(prev[paneId]),
    }));
  };

  const scrollToBottom = (paneId: 'A' | 'B') => {
    const el = scrollRefs.current[paneId];
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom('A');
  }, [panes.A.messages.length, panes.A.liveStages]);

  useEffect(() => {
    if (isSplit) {
      scrollToBottom('B');
    }
  }, [isSplit, panes.B.messages.length, panes.B.liveStages]);

  const activePane = panes[activePaneId];
  const activeDraft = draftPrompts[activePaneId];

  const handleFilesSelected = async (files: FileList | null, targetPane: 'A' | 'B' = activePaneId) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files).slice(0, 5);
    updatePane(targetPane, (p) => ({ ...p, isUploading: true, error: null }));

    try {
      const uploaded: UploadedDocumentMeta[] = [];
      for (const file of list) {
        const meta = await uploadDocumentFile(file, token, panes[targetPane].conversationId);
        uploaded.push(meta);
      }
      updatePane(targetPane, (p) => ({
        ...p,
        attachedDocs: [...p.attachedDocs, ...uploaded].slice(0, 6),
        isUploading: false,
      }));
    } catch (err) {
      updatePane(targetPane, (p) => ({
        ...p,
        isUploading: false,
        error: (err as Error).message,
      }));
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemoveDoc = async (paneId: 'A' | 'B', docId: string) => {
    updatePane(paneId, (p) => ({
      ...p,
      attachedDocs: p.attachedDocs.filter((d) => d.id !== docId),
    }));
    apiRequest(`/documents/${docId}`, token, { method: 'DELETE' }).catch(() => {});
  };

  const handleResetPane = (paneId: 'A' | 'B') => {
    abortRefs.current[paneId]?.abort();
    abortRefs.current[paneId] = null;
    setPanes((prev) => ({
      ...prev,
      [paneId]: createInitialPane(paneId),
    }));
    setDraftPrompts((prev) => ({ ...prev, [paneId]: '' }));
  };

  const handleStopRun = (paneId: 'A' | 'B') => {
    abortRefs.current[paneId]?.abort();
    abortRefs.current[paneId] = null;
    updatePane(paneId, (p) => ({
      ...p,
      isRunning: false,
    }));
    voiceRef.current.notifyContinuousIdle();
  };

  const togglePluginSelection = (pluginId: PluginId) => {
    updatePane(activePaneId, (p) => {
      const exists = p.selectedPluginIds.includes(pluginId);
      const next = exists
        ? p.selectedPluginIds.filter((id) => id !== pluginId)
        : [...p.selectedPluginIds, pluginId];
      return { ...p, selectedPluginIds: next };
    });
  };

  const queuedVoiceByPaneRef = useRef<{ A: string[]; B: string[] }>({
    A: [],
    B: [],
  });

  const handleRunPrompt = async (
    paneId: 'A' | 'B',
    customPrompt?: string,
    options: { fromVoice?: boolean } = {}
  ) => {
    const promptText = (customPrompt ?? draftPrompts[paneId]).trim();
    const currentPane = panes[paneId];
    if (!promptText) {
      voiceRef.current.notifyContinuousIdle();
      return;
    }
    if (currentPane.isRunning) {
      if (options.fromVoice) {
        queuedVoiceByPaneRef.current[paneId].push(promptText);
      } else {
        voiceRef.current.notifyContinuousIdle();
      }
      return;
    }

    const docsSnapshot = [...currentPane.attachedDocs];
    const userMsg: PaneMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: promptText,
      attachments: docsSnapshot,
      createdAt: new Date().toISOString(),
    };

    if (customPrompt === undefined) {
      setDraftPrompts((prev) => ({ ...prev, [paneId]: '' }));
    }

    const controller = new AbortController();
    abortRefs.current[paneId] = controller;

    updatePane(paneId, (p) => ({
      ...p,
      messages: [...p.messages, userMsg],
      attachedDocs: [],
      isRunning: true,
      error: null,
      liveStages: [],
      liveActivePlugins: [],
      liveRunId: null,
    }));

    const handleEvent = (event: PipelineSSEEvent) => {
      if (event.type === 'pipeline:started') {
        updatePane(paneId, (p) => ({
          ...p,
          conversationId: event.conversationId,
          liveRunId: event.runId,
          liveActivePlugins: event.pluginIds,
          liveStages: event.stages.map((st) => ({
            stageId: st.stageId,
            pluginId: st.pluginId,
            titleEn: st.titleEn,
            titleHe: st.titleHe,
            status: 'pending',
            output: '',
          })),
        }));
      } else if (event.type === 'stage:started') {
        updatePane(paneId, (p) => ({
          ...p,
          liveStages: p.liveStages.map((st) =>
            st.stageId === event.stageId
              ? { ...st, status: 'running', startedAt: event.startedAt }
              : st
          ),
        }));
      } else if (event.type === 'stage:chunk') {
        updatePane(paneId, (p) => ({
          ...p,
          liveStages: p.liveStages.map((st) =>
            st.stageId === event.stageId
              ? { ...st, output: st.output + event.delta }
              : st
          ),
        }));
        scrollToBottom(paneId);
      } else if (event.type === 'stage:completed') {
        updatePane(paneId, (p) => ({
          ...p,
          liveStages: p.liveStages.map((st) =>
            st.stageId === event.stageId
              ? {
                  ...st,
                  status: 'completed',
                  output: event.output,
                  completedAt: event.completedAt,
                }
              : st
          ),
        }));
      } else if (event.type === 'stage:failed') {
        updatePane(paneId, (p) => ({
          ...p,
          liveStages: p.liveStages.map((st) =>
            st.stageId === event.stageId
              ? { ...st, status: 'failed', error: event.error }
              : st
          ),
        }));
      } else if (event.type === 'pipeline:completed') {
        const msgId = `a-${Date.now()}`;
        const assistantMsg: PaneMessage = {
          id: msgId,
          role: 'assistant',
          content: event.finalOutput,
          createdAt: event.completedAt,
        };
        updatePane(paneId, (p) => ({
          ...p,
          conversationId: event.conversationId,
          isRunning: false,
          messages: [...p.messages, assistantMsg],
        }));
        if (options.fromVoice) {
          window.dispatchEvent(
            new CustomEvent<{ text: string; messageId?: string }>('artix:reply', {
              detail: { text: event.finalOutput, messageId: msgId },
            })
          );
        } else if (autoSpeakRef.current) {
          voiceRef.current.speakText(event.finalOutput, msgId);
        } else {
          voiceRef.current.notifyContinuousIdle();
        }
      } else if (event.type === 'pipeline:error') {
        updatePane(paneId, (p) => ({
          ...p,
          isRunning: false,
          error: event.error,
        }));
        voiceRef.current.notifyContinuousIdle();
      }
    };

    try {
      await streamPipelineRun({
        token,
        prompt: promptText,
        pipelineId: currentPane.pipelineId,
        pluginIds: currentPane.selectedPluginIds,
        agentId: currentPane.agentId || undefined,
        conversationId: currentPane.conversationId,
        documentIds: docsSnapshot.map((d) => d.id),
        provider: currentPane.provider,
        locale,
        signal: controller.signal,
        onEvent: handleEvent,
      });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        updatePane(paneId, (p) => ({
          ...p,
          isRunning: false,
          error: (err as Error).message,
        }));
        voiceRef.current.notifyContinuousIdle();
      }
    } finally {
      abortRefs.current[paneId] = null;
      updatePane(paneId, (p) => (p.isRunning ? { ...p, isRunning: false } : p));
    }
  };

  const handleContinuousSpeechRef = useRef((transcript: string) => {
    void handleRunPrompt(activePaneId, transcript, { fromVoice: true });
  });
  handleContinuousSpeechRef.current = (transcript: string) => {
    void handleRunPrompt(activePaneId, transcript, { fromVoice: true });
  };

  const runPromptLatestRef = useRef(handleRunPrompt);
  runPromptLatestRef.current = handleRunPrompt;

  useEffect(() => {
    for (const pid of ['A', 'B'] as const) {
      if (!panes[pid].isRunning && queuedVoiceByPaneRef.current[pid].length > 0) {
        const next = queuedVoiceByPaneRef.current[pid].shift();
        if (next) {
          void runPromptLatestRef.current(pid, next, { fromVoice: true });
        }
      }
    }
  }, [panes.A.isRunning, panes.B.isRunning]);

  useEffect(() => {
    let active = true;

    function handleVoiceMessage(event: Event) {
      const custom = event as CustomEvent<{ text?: string } | string>;
      const raw =
        typeof custom.detail === 'string' ? custom.detail : custom.detail?.text;
      const message = raw?.trim();
      if (!message || !active) return;
      handleContinuousSpeechRef.current(message);
    }

    window.addEventListener('artix:message', handleVoiceMessage);
    return () => {
      active = false;
      window.removeEventListener('artix:message', handleVoiceMessage);
    };
  }, []);

  const quickPrompts =
    locale === 'he'
      ? [
          {
            label: 'ביקורת קוד וניתוח קלט',
            prompt: 'בצעו ביקורת קוד מלאה (CodeAudit + Third-Party Review) על המסמכים המצורפים וסמנו נקודות קלט וסינקים.',
          },
          {
            label: 'מיפוי API ואבטחה',
            prompt: 'מפו נקודות קצה, פרמטרים וסיכוני הרשאות (BOLA/BFLA/JWT) בהתבסס על התוספים api-recon ו-api-security.',
          },
          {
            label: 'הנדסה לאחור והשוואת תיקונים',
            prompt: 'הכינו תוכנית ניתוח סטטית (REA + Ghidra + Patch Diff) לאיתור בדיקות גבולות ופגיעויות N-day.',
          },
        ]
      : [
          {
            label: 'Audit Code & Dependencies',
            prompt: 'Run a white-box CodeAudit + Third-Party Code Review on the attached documents, tracing user inputs to sinks.',
          },
          {
            label: 'Map API Surface & Security',
            prompt: 'Apply api-recon and api-security checklists to map endpoints, transport schemas, and authorization boundaries.',
          },
          {
            label: 'Binary & Patch Diff Analysis',
            prompt: 'Execute REA + Ghidra + Patch Diff analysis methodology to classify guards, strings, and root-cause risks.',
          },
        ];

  const renderPane = (pane: PaneState) => {
    const isFocused = activePaneId === pane.id;
    const paneTitle = pane.id === 'A' ? t.paneLabelPrimary : t.paneLabelSecondary;
    const isEmpty = pane.messages.length === 0 && pane.liveStages.length === 0 && !pane.error;

    return (
      <section
        key={pane.id}
        onClick={() => setActivePaneId(pane.id)}
        onDragOver={(e) => {
          e.preventDefault();
          setActivePaneId(pane.id);
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          setActivePaneId(pane.id);
          handleFilesSelected(e.dataTransfer.files, pane.id);
        }}
        className={`flex flex-col min-h-0 h-full transition-colors ${
          isSplit && isFocused ? 'bg-[#1D1D22]' : 'bg-[#1A1A1D]'
        }`}
      >
        {isSplit && (
          <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-2 border-b border-white/10 bg-[#232327]/50">
            <div className="flex items-center gap-2 text-xs">
              <span
                className={`font-semibold ${
                  isFocused ? 'text-[#00B8D4]' : 'text-[#B39DDB]'
                }`}
              >
                {paneTitle}
              </span>
              {pane.isRunning && (
                <>
                  <span className="text-white/25" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-[#00B8D4]">
                    <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                    {t.runningBtn}
                  </span>
                </>
              )}
              {pane.liveActivePlugins.length > 0 && (
                <>
                  <span className="text-white/25" aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-[#E0E0E0]/60 truncate max-w-[260px]">
                    {pane.liveActivePlugins.join(', ')}
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleResetPane(pane.id);
              }}
              className="text-xs text-[#E0E0E0]/60 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>{t.newThreadBtn}</span>
            </button>
          </div>
        )}

        <div
          ref={(el) => {
            scrollRefs.current[pane.id] = el;
          }}
          className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-8 py-6 space-y-6"
        >
          {isEmpty ? (
            <div className="h-full flex flex-col justify-center max-w-3xl mx-auto py-8 space-y-6">
              <div className="space-y-2">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#E0E0E0] tracking-tight">
                  {t.openCanvasTitle}
                </h2>
                <p className="text-sm text-[#B39DDB] leading-relaxed max-w-2xl">
                  {t.openCanvasSubtitle}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {quickPrompts.map((qp) => (
                  <button
                    key={qp.label}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActivePaneId(pane.id);
                      handleRunPrompt(pane.id, qp.prompt);
                    }}
                    className="text-start p-4 rounded-xl border border-white/10 bg-[#232327]/70 hover:border-[#00B8D4]/60 hover:bg-[#232327] transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="text-xs font-semibold text-[#00B8D4]">
                      {qp.label}
                    </div>
                    <p className="text-xs text-[#E0E0E0]/75 line-clamp-2 leading-relaxed">
                      {qp.prompt}
                    </p>
                  </button>
                ))}
              </div>

              <div className="pt-2 border-t border-white/10">
                <div className="text-xs font-medium text-[#B39DDB] mb-2.5">
                  {t.connectedPluginsHeading}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#E0E0E0]/70 font-mono-tabular">
                  {plugins.map((pl) => (
                    <span key={pl.id} className="inline-flex items-center gap-1.5">
                      <span className="text-[#00B8D4]">•</span>
                      <span>{locale === 'he' ? pl.nameHe : pl.nameEn}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="max-w-4xl mx-auto space-y-6">
              {pane.messages.map((msg) => (
                <article
                  key={msg.id}
                  className={`space-y-2 ${
                    msg.role === 'user'
                      ? 'border-s-2 border-[#8A003C] ps-4 py-1'
                      : 'border-s-2 border-[#00B8D4]/70 ps-4 py-1'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#B39DDB]">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#E0E0E0]">
                        {msg.role === 'user' ? t.youLabel : t.assistantLabel}
                      </span>
                      <span className="text-white/25" aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-[#E0E0E0]/50">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {msg.role === 'assistant' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          voice.speakText(msg.content, msg.id);
                        }}
                        disabled={voice.synthesizingId === msg.id}
                        className={`inline-flex items-center gap-1.5 text-xs transition-colors cursor-pointer ${
                          voice.playingId === msg.id
                            ? 'text-[#FF80AB]'
                            : 'text-[#00B8D4] hover:text-[#E0E0E0]'
                        }`}
                      >
                        {voice.synthesizingId === msg.id ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            <span>{voiceT.generatingAudio}</span>
                          </>
                        ) : voice.playingId === msg.id ? (
                          <>
                            <Square className="w-3 h-3" aria-hidden="true" />
                            <span>{voiceT.stopAudioBtn}</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{voiceT.listenBtn}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-3 text-xs text-[#00B8D4] font-mono-tabular">
                      {msg.attachments.map((doc) => (
                        <span key={doc.id} className="inline-flex items-center gap-1.5">
                          <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{doc.filename}</span>
                          <span className="text-[#E0E0E0]/45">({formatBytes(doc.sizeBytes)})</span>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="text-sm text-[#E0E0E0] whitespace-pre-wrap leading-relaxed">
                    {msg.content}
                  </div>
                </article>
              ))}

              {pane.liveStages.length > 0 && (
                <div className="border-t border-white/10 pt-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#00B8D4]">
                      {pane.isRunning ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{t.liveStagesHeading}</span>
                    </div>

                    {pane.liveActivePlugins.length > 0 && (
                      <div className="text-xs font-mono-tabular text-[#B39DDB]">
                        {pane.liveActivePlugins.join(' · ')}
                      </div>
                    )}
                  </div>

                  <div className="space-y-4">
                    {pane.liveStages.map((stage) => {
                      const title = locale === 'he' ? stage.titleHe : stage.titleEn;
                      const statusText =
                        stage.status === 'running'
                          ? t.stageRunning
                          : stage.status === 'completed'
                          ? t.stageCompleted
                          : stage.status === 'failed'
                          ? t.stageFailed
                          : t.stagePending;

                      return (
                        <div
                          key={stage.stageId}
                          className={`rounded-xl border p-4 space-y-2 transition-colors ${
                            stage.status === 'running'
                              ? 'border-[#00B8D4]/50 bg-[#232327]'
                              : stage.status === 'failed'
                              ? 'border-[#8A003C] bg-[#8A003C]/15'
                              : 'border-white/10 bg-[#232327]/50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 font-medium text-[#E0E0E0]">
                              {stage.status === 'running' && (
                                <Loader2 className="w-3.5 h-3.5 text-[#00B8D4] animate-spin" aria-hidden="true" />
                              )}
                              {stage.status === 'completed' && (
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80]" aria-hidden="true" />
                              )}
                              {stage.status === 'failed' && (
                                <AlertCircle className="w-3.5 h-3.5 text-[#FF80AB]" aria-hidden="true" />
                              )}
                              <span>{title}</span>
                            </div>

                            <div className="flex items-center gap-2 font-mono-tabular">
                              <span className="text-[#B39DDB]">{stage.pluginId}</span>
                              <span className="text-white/25" aria-hidden="true">·</span>
                              <span
                                className={
                                  stage.status === 'running'
                                    ? 'text-[#00B8D4]'
                                    : stage.status === 'completed'
                                    ? 'text-[#4ADE80]'
                                    : stage.status === 'failed'
                                    ? 'text-[#FF80AB]'
                                    : 'text-[#E0E0E0]/50'
                                }
                              >
                                {statusText}
                              </span>
                            </div>
                          </div>

                          {stage.output && (
                            <div className="text-xs sm:text-sm text-[#E0E0E0]/90 whitespace-pre-wrap leading-relaxed border-t border-white/5 pt-2.5">
                              {stage.output}
                            </div>
                          )}

                          {stage.error && (
                            <div className="text-xs text-[#FF80AB] pt-1">{stage.error}</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {pane.error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-[#8A003C] bg-[#8A003C]/20 p-3 text-xs text-[#FF80AB]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{pane.error}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    );
  };

  return (
    <div className="h-[calc(100dvh-5.75rem)] lg:h-screen flex flex-col bg-[#1A1A1D] overflow-hidden">
      {/* Minimal Open Header Bar */}
      <header className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 border-b border-white/10 bg-[#1A1A1D]">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h1 className="font-display text-base sm:text-lg font-bold text-[#E0E0E0] whitespace-nowrap">
            {t.title}
          </h1>
          <span className="hidden sm:inline text-white/25" aria-hidden="true">·</span>
          <span className="hidden md:inline text-xs text-[#B39DDB] truncate">
            {isSplit ? t.focusPaneHint : t.subtitle}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <ContinuousVoiceBar
            isActive={voice.isContinuousActive}
            isPaused={voice.isContinuousPaused}
            status={voice.continuousStatus}
            micLevel={voice.micLevel}
            interimTranscript={voice.interimTranscript}
            onStart={() => {
              void voice.startContinuous();
            }}
            onTogglePause={() => {
              void voice.togglePauseContinuous();
            }}
            onStop={voice.stopContinuous}
            t={voiceT}
          />

          <button
            type="button"
            onClick={() => {
              if (voice.autoSpeak) {
                voice.stopSpeaking();
                voice.setAutoSpeak(false);
              } else {
                voice.setAutoSpeak(true);
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              voice.autoSpeak
                ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                : 'border-white/15 bg-[#232327] text-[#E0E0E0]/70 hover:border-[#00B8D4]'
            }`}
          >
            {voice.autoSpeak ? (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{voice.autoSpeak ? voiceT.speakerOn : voiceT.speakerOff}</span>
          </button>

          <select
            aria-label={voiceT.voiceLabel}
            value={voice.voiceName}
            onChange={(e) => voice.setVoiceName(e.target.value as VoiceName)}
            className="px-2.5 py-1.5 min-h-[34px] rounded-lg border border-white/15 bg-[#232327] text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
          >
            <option value="Kore">Kore</option>
            <option value="Puck">Puck</option>
            <option value="Zephyr">Zephyr</option>
            <option value="Fenrir">Fenrir</option>
            <option value="Charon">Charon</option>
          </select>

          <button
            type="button"
            onClick={() => setShowPluginsDrawer((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              showPluginsDrawer || activePane.selectedPluginIds.length > 0
                ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                : 'border-white/15 bg-[#232327] text-[#E0E0E0] hover:border-[#00B8D4]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {t.pluginsToggleLabel} (
              {activePane.selectedPluginIds.length || plugins.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsSplit((prev) => {
                const next = !prev;
                if (!next) setActivePaneId('A');
                return next;
              });
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              isSplit
                ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                : 'border-white/15 bg-[#232327] text-[#E0E0E0] hover:border-[#00B8D4]'
            }`}
          >
            {isSplit ? (
              <>
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.singlePaneBtn}</span>
              </>
            ) : (
              <>
                <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.splitPaneBtn}</span>
              </>
            )}
          </button>

          {!isSplit && (
            <button
              type="button"
              onClick={() => handleResetPane('A')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg border border-white/15 bg-[#232327] text-xs font-medium text-[#E0E0E0] hover:border-[#8A003C] transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.newThreadBtn}</span>
            </button>
          )}
        </div>
      </header>

      {/* Collapsible Plugin Binding Drawer */}
      {showPluginsDrawer && (
        <div className="shrink-0 border-b border-white/10 bg-[#232327] px-5 py-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#B39DDB]">
              {activePane.selectedPluginIds.length === 0
                ? t.autoRoutingLabel
                : `${t.pluginsToggleLabel}: ${activePane.selectedPluginIds.join(', ')}`}
            </span>
            {activePane.selectedPluginIds.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  updatePane(activePaneId, (p) => ({ ...p, selectedPluginIds: [] }))
                }
                className="text-xs text-[#00B8D4] hover:underline cursor-pointer"
              >
                {t.clearPluginsBtn}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {plugins.map((pl) => {
              const selected = activePane.selectedPluginIds.includes(pl.id);
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => togglePluginSelection(pl.id)}
                  className={`text-start p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#E0E0E0]'
                      : 'border-white/10 bg-[#1A1A1D] text-[#E0E0E0]/80 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span className="truncate">
                      {locale === 'he' ? pl.nameHe : pl.nameEn}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#00B8D4]">
                      {selected ? 'ON' : pl.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#E0E0E0]/60 line-clamp-1 mt-0.5">
                    {locale === 'he' ? pl.summaryHe : pl.summaryEn}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Open Execution Area (Single or Split Conversation) */}
      <div
        className={`flex-1 min-h-0 grid ${
          isSplit
            ? 'grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x rtl:xl:divide-x-reverse divide-white/10'
            : 'grid-cols-1'
        }`}
      >
        {renderPane(panes.A)}
        {isSplit && renderPane(panes.B)}
      </div>

      {/* Bottom-Docked Chat + Document Upload Bar */}
      <footer
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          handleFilesSelected(e.dataTransfer.files, activePaneId);
        }}
        className={`shrink-0 border-t px-4 sm:px-6 py-3 bg-[#1A1A1D] transition-colors ${
          dragActive ? 'border-[#00B8D4] bg-[#00B8D4]/5' : 'border-white/10'
        }`}
      >
        <div className="max-w-5xl mx-auto space-y-2.5">
          {voice.voiceError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-lg border border-[#8A003C] bg-[#8A003C]/20 px-3 py-2 text-xs text-[#FF80AB]"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{voice.voiceError}</span>
              </div>
              <button
                type="button"
                onClick={voice.clearVoiceError}
                className="hover:text-white cursor-pointer"
                aria-label="Dismiss audio error"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Staged Documents Row */}
          {activePane.attachedDocs.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[#B39DDB]">{t.attachedDocsHeading}:</span>
              {activePane.attachedDocs.map((doc) => (
                <span
                  key={doc.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#00B8D4]/40 bg-[#232327] text-[#E0E0E0] font-mono-tabular"
                >
                  <FileText className="w-3.5 h-3.5 text-[#00B8D4]" aria-hidden="true" />
                  <span className="max-w-[180px] truncate">{doc.filename}</span>
                  <span className="text-[#E0E0E0]/50">({formatBytes(doc.sizeBytes)})</span>
                  <button
                    type="button"
                    aria-label={`Remove ${doc.filename}`}
                    onClick={() => handleRemoveDoc(activePaneId, doc.id)}
                    className="text-[#E0E0E0]/60 hover:text-[#FF80AB] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Compact Pipeline / Agent / Pane Bar */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {isSplit && (
              <div className="inline-flex rounded-md border border-white/15 bg-[#232327] p-0.5">
                {(['A', 'B'] as const).map((pid) => (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => setActivePaneId(pid)}
                    className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                      activePaneId === pid
                        ? 'bg-[#00B8D4] text-[#1A1A1D]'
                        : 'text-[#B39DDB] hover:text-white'
                    }`}
                  >
                    {pid === 'A' ? t.paneLabelPrimary : t.paneLabelSecondary}
                  </button>
                ))}
              </div>
            )}

            <select
              aria-label={t.pipelineLabel}
              value={activePane.pipelineId}
              onChange={(e) =>
                updatePane(activePaneId, (p) => ({
                  ...p,
                  pipelineId: e.target.value as PipelineId,
                }))
              }
              className="px-2.5 py-1.5 rounded-lg bg-[#232327] border border-white/15 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
            >
              {pipelines.map((pipe) => (
                <option key={pipe.id} value={pipe.id}>
                  {locale === 'he' ? pipe.nameHe : pipe.nameEn}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1">
              <Bot className="w-3.5 h-3.5 text-[#00B8D4]" aria-hidden="true" />
              <select
                aria-label={t.agentLabel}
                value={activePane.agentId}
                onChange={(e) =>
                  updatePane(activePaneId, (p) => ({ ...p, agentId: e.target.value }))
                }
                className="px-2.5 py-1.5 rounded-lg bg-[#232327] border border-white/15 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
              >
                <option value="">{t.defaultAgentOption}</option>
                {agents.map((ag) => (
                  <option key={ag.id} value={ag.id}>
                    {ag.name}
                  </option>
                ))}
              </select>
            </div>

            {!activePane.agentId && (
              <select
                aria-label="Provider"
                value={activePane.provider}
                onChange={(e) =>
                  updatePane(activePaneId, (p) => ({
                    ...p,
                    provider: e.target.value as PaneState['provider'],
                  }))
                }
                className="px-2.5 py-1.5 rounded-lg bg-[#232327] border border-white/15 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
              >
                <option value="gemini">Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
                <option value="ollama">Ollama</option>
              </select>
            )}
          </div>

          {/* Bottom Composer Row */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleRunPrompt(activePaneId);
            }}
            className="flex items-end gap-2.5"
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.md,.markdown,.json,.yaml,.yml,.csv,.log,.ts,.tsx,.js,.jsx,.mjs,.cjs,.py,.go,.rs,.java,.c,.cpp,.h,.hpp,.cs,.rb,.php,.sql,.sh,.html,.css,.xml,.pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => handleFilesSelected(e.target.files, activePaneId)}
              className="hidden"
            />

            <button
              type="button"
              disabled={activePane.isUploading || activePane.isRunning}
              onClick={() => fileInputRef.current?.click()}
              title={t.dropHint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] rounded-xl border border-white/15 bg-[#232327] text-xs font-medium text-[#E0E0E0] hover:border-[#00B8D4] hover:text-[#00B8D4] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {activePane.isUploading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#00B8D4]" aria-hidden="true" />
              ) : (
                <Paperclip className="w-4 h-4 text-[#00B8D4]" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {activePane.isUploading ? t.uploadingBtn : t.uploadDocBtn}
              </span>
            </button>

            <button
              type="button"
              disabled={activePane.isRunning || voice.isTranscribing}
              onClick={() => {
                if (voice.isRecording) {
                  voice.stopRecording();
                } else {
                  const targetPane = activePaneId;
                  voice.startRecording((transcript) => {
                    const currentText = draftPrompts[targetPane].trim();
                    if (!currentText) {
                      handleRunPrompt(targetPane, transcript);
                    } else {
                      setDraftPrompts((prev) => ({
                        ...prev,
                        [targetPane]: `${prev[targetPane].trim()} ${transcript}`,
                      }));
                    }
                  });
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                voice.isRecording
                  ? 'border-[#8A003C] bg-[#8A003C] text-white ring-2 ring-[#8A003C]/50'
                  : 'border-white/15 bg-[#232327] text-[#E0E0E0] hover:border-[#00B8D4] hover:text-[#00B8D4]'
              }`}
            >
              {voice.isTranscribing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#00B8D4]" aria-hidden="true" />
                  <span className="hidden sm:inline">{voiceT.transcribing}</span>
                </>
              ) : voice.isRecording ? (
                <>
                  <MicOff className="w-4 h-4" aria-hidden="true" />
                  <span className="font-mono-tabular">
                    {voiceT.micStop} ({voice.recordingSeconds}s)
                  </span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4 text-[#00B8D4]" aria-hidden="true" />
                  <span className="hidden sm:inline">{voiceT.micStart}</span>
                </>
              )}
            </button>

            <textarea
              rows={1}
              value={activeDraft}
              onChange={(e) =>
                setDraftPrompts((prev) => ({
                  ...prev,
                  [activePaneId]: e.target.value,
                }))
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleRunPrompt(activePaneId);
                }
              }}
              placeholder={t.promptPlaceholder}
              className="flex-1 px-4 py-2.5 min-h-[44px] max-h-36 rounded-xl bg-[#232327] border border-white/15 text-sm text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4] resize-y"
            />

            {activePane.isRunning ? (
              <button
                type="button"
                onClick={() => handleStopRun(activePaneId)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-xl border border-[#8A003C] bg-[#8A003C]/25 text-xs font-semibold text-[#FF80AB] hover:bg-[#8A003C] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.stopBtn}</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!activeDraft.trim() || activePane.isUploading || voice.isRecording || voice.isTranscribing}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#8A003C] text-white text-xs sm:text-sm font-medium hover:bg-[#00B8D4] hover:text-[#1A1A1D] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>{t.sendBtn}</span>
              </button>
            )}
          </form>
        </div>
      </footer>
    </div>
  );
};
