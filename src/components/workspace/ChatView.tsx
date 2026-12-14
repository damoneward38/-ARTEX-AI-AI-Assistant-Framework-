import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  FileCode2,
  FileText,
  FolderOpen,
  Loader2,
  MessageSquarePlus,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Locale, TranslationBundle } from '../../i18n/translations';
import {
  apiRequest,
  downloadDocumentFile,
  uploadDocumentFile,
  VoiceName,
  WorkspaceAction,
} from '../../lib/api';
import { markLocalMirrorDeleted } from '../../lib/cloudSync';
import {
  ARTEXLocalOllama,
  isLocalOllamaBridgeSelected,
  sendToARTEXLocalModel,
} from '../../lib/localOllama';
import type { VoiceControls } from '../../lib/useVoiceControls';
import {
  dispatchWorkspaceActions,
  loadUserDraft,
  notifyWorkspaceUpdated,
  saveUserDraft,
  subscribeWorkspaceAction,
  subscribeWorkspaceUpdated,
} from '../../lib/workspaceBridge';
import type { UploadedDocumentMeta } from '../../shared/plugins';
import { ContinuousVoiceBar } from './ContinuousVoiceBar';

interface ConversationSummary {
  id: string;
  title: string;
  created_at: string;
  message_count?: number;
  last_message_preview?: string | null;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments?: UploadedDocumentMeta[];
  provider?: string;
  model?: string;
  created_at?: string;
}

interface ChatViewProps {
  token: string;
  userId?: string;
  locale: Locale;
  t: TranslationBundle['chat'];
  voiceT: TranslationBundle['voice'];
  templates: TranslationBundle['templates'];
  deleteLabel: string;
  voice: VoiceControls;
  isVoiceTarget?: boolean;
  isActive?: boolean;
}

interface ChatDraft {
  activeConversationId: string | null;
  provider: 'gemini' | 'openai' | 'anthropic' | 'ollama';
  model: string;
  prompt: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ChatView: React.FC<ChatViewProps> = ({
  token,
  userId,
  locale,
  t,
  voiceT,
  templates,
  deleteLabel,
  voice,
  isVoiceTarget,
  isActive = true,
}) => {
  const initialDraft = loadUserDraft<ChatDraft>(userId, 'chat_state', {
    activeConversationId: null,
    provider: 'gemini',
    model: '',
    prompt: '',
  });

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [savedDocuments, setSavedDocuments] = useState<UploadedDocumentMeta[]>([]);
  const [conversationDocs, setConversationDocs] = useState<UploadedDocumentMeta[]>([]);
  const [attachedDocs, setAttachedDocs] = useState<UploadedDocumentMeta[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'chats' | 'files'>('chats');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    initialDraft.activeConversationId
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [provider, setProvider] = useState<'gemini' | 'openai' | 'anthropic' | 'ollama'>(
    initialDraft.provider || 'gemini'
  );
  const [model, setModel] = useState(initialDraft.model || '');
  const [prompt, setPrompt] = useState(initialDraft.prompt || '');
  const [sending, setSending] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const isVoiceTargetRef = useRef(isVoiceTarget ?? isActive);
  isVoiceTargetRef.current = isVoiceTarget ?? isActive;
  const activeConvIdRef = useRef(activeConversationId);
  activeConvIdRef.current = activeConversationId;
  const messagesLenRef = useRef(messages.length);
  messagesLenRef.current = messages.length;

  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const autoSpeakRef = useRef(voice.autoSpeak);
  autoSpeakRef.current = voice.autoSpeak;

  useEffect(() => {
    saveUserDraft<ChatDraft>(userId, 'chat_state', {
      activeConversationId,
      provider,
      model,
      prompt,
    });
  }, [userId, activeConversationId, provider, model, prompt]);

  const selectConversation = async (
    id: string,
    options: { silentNotFound?: boolean } = {}
  ) => {
    setError(null);
    setActiveConversationId(id);
    try {
      const data = await apiRequest<{
        messages?: ChatMessage[];
        documents?: UploadedDocumentMeta[];
      }>(`/conversations/${id}`, token);
      setMessages(Array.isArray(data?.messages) ? data.messages : []);
      setConversationDocs(Array.isArray(data?.documents) ? data.documents : []);
    } catch (err) {
      if (!options.silentNotFound) {
        setError((err as Error).message);
      }
    }
  };

  const loadConversations = async (hydrateIfMissing = false) => {
    try {
      const [list, docs] = await Promise.all([
        apiRequest<ConversationSummary[]>('/conversations', token),
        apiRequest<UploadedDocumentMeta[]>('/documents', token),
      ]);
      const safeList = Array.isArray(list) ? list : [];
      setConversations(safeList);
      setSavedDocuments(Array.isArray(docs) ? docs : []);

      const currentId = activeConvIdRef.current;
      if (hydrateIfMissing && safeList.length > 0) {
        if (currentId && safeList.some((c) => c.id === currentId)) {
          await selectConversation(currentId, { silentNotFound: true });
        } else if (!currentId && safeList[0]) {
          await selectConversation(safeList[0].id, { silentNotFound: true });
        }
      } else if (
        currentId &&
        safeList.some((c) => c.id === currentId) &&
        messagesLenRef.current === 0
      ) {
        await selectConversation(currentId, { silentNotFound: true });
      } else if (!currentId && safeList.length > 0 && messagesLenRef.current === 0) {
        await selectConversation(safeList[0].id, { silentNotFound: true });
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    void loadConversations(true);
  }, [token]);

  useEffect(() => {
    const unsubUpdated = subscribeWorkspaceUpdated((scope) => {
      if (scope === 'conversations' || scope === 'all') {
        void loadConversations(scope === 'all');
      }
    });

    const unsubAction = subscribeWorkspaceAction((action) => {
      if (action.type === 'fill_form' && action.target === 'chat_prompt') {
        const f = action.fields || {};
        if (typeof f.prompt === 'string') setPrompt(f.prompt);
      } else if (action.type === 'open_conversation' && action.target === 'chat') {
        void selectConversation(action.conversationId);
      }
    });

    return () => {
      unsubUpdated();
      unsubAction();
    };
  }, [token]);

  const handleNewChat = () => {
    setActiveConversationId(null);
    setMessages([]);
    setConversationDocs([]);
    setError(null);
  };

  const handleDeleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setError(null);
    try {
      await apiRequest(`/conversations/${id}`, token, { method: 'DELETE' });
      markLocalMirrorDeleted(userId, 'conversations', id);
      if (activeConversationId === id) {
        setActiveConversationId(null);
        setMessages([]);
        setConversationDocs([]);
      }
      await loadConversations(false);
      notifyWorkspaceUpdated('conversations');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files).slice(0, 5);
    setUploadingDoc(true);
    setError(null);
    try {
      const uploaded: UploadedDocumentMeta[] = [];
      for (const file of list) {
        const meta = await uploadDocumentFile(
          file,
          token,
          activeConversationId || undefined
        );
        uploaded.push(meta);
      }
      setAttachedDocs((prev) => [...prev, ...uploaded].slice(0, 6));
      if (uploaded.length > 0) {
        await loadConversations(false);
        notifyWorkspaceUpdated('conversations');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploadingDoc(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDeleteSavedDoc = async (docId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setError(null);
    try {
      await apiRequest(`/documents/${docId}`, token, { method: 'DELETE' });
      markLocalMirrorDeleted(userId, 'documents', docId);
      setAttachedDocs((prev) => prev.filter((d) => d.id !== docId));
      setConversationDocs((prev) => prev.filter((d) => d.id !== docId));
      await loadConversations(false);
      notifyWorkspaceUpdated('conversations');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleAttachExistingDoc = (doc: UploadedDocumentMeta) => {
    setAttachedDocs((prev) =>
      prev.some((d) => d.id === doc.id) ? prev : [...prev, doc].slice(0, 6)
    );
  };

  const queuedVoiceMessagesRef = useRef<string[]>([]);
  const promptTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dictationBasePromptRef = useRef('');

  const sendPromptText = async (
    rawText: string,
    options: { fromVoice?: boolean } = {}
  ) => {
    const currentPrompt = rawText.trim();
    if (!currentPrompt) {
      voiceRef.current.notifyContinuousIdle();
      return;
    }
    if (sending) {
      if (options.fromVoice) {
        queuedVoiceMessagesRef.current.push(currentPrompt);
      } else {
        voiceRef.current.notifyContinuousIdle();
      }
      return;
    }
    const docsSnapshot = [...attachedDocs];
    setError(null);
    setSending(true);
    voiceRef.current.notifyContinuousProcessing();

    try {
      let resolvedConvId = activeConversationId || '';
      let resolvedProvider = provider;
      let resolvedModel = model.trim();
      let resolvedAnswer = '';
      let resolvedActions: WorkspaceAction[] = [];

      let useBrowserLocalOllama = false;
      if (provider === 'ollama' && isLocalOllamaBridgeSelected()) {
        const browserProbe = await ARTEXLocalOllama.probeBrowserOllamaUnified().catch(() => null);
        if (browserProbe?.connected) {
          useBrowserLocalOllama = true;
        } else {
          // Check if server has a reachable/configured Ollama endpoint before giving up on browser-local
          const serverStatus = await apiRequest<{ connected?: boolean }>(
            '/providers/ollama/status',
            token
          ).catch(() => ({ connected: false }));
          if (!serverStatus?.connected) {
            useBrowserLocalOllama = true;
          }
        }
      }

      if (provider === 'ollama' && useBrowserLocalOllama) {
        const docContext =
          docsSnapshot.length > 0
            ? `\n\nAttached files:\n${docsSnapshot
                .map((d) => `- ${d.filename}: ${d.previewText || '(binary attachment)'}`)
                .join('\n')}`
            : '';

        const localRes = await sendToARTEXLocalModel({
          prompt: `${currentPrompt}${docContext}`,
          history: messages.slice(-14).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          model: model.trim() || ARTEXLocalOllama.getPreferredModel(),
        });
        resolvedProvider = 'ollama';
        resolvedModel = localRes.model || model.trim() || ARTEXLocalOllama.getPreferredModel();
        resolvedAnswer = localRes.response;

        try {
          const saved = await apiRequest<{ conversationId: string }>(
            '/conversations/record-local-turn',
            token,
            {
              method: 'POST',
              body: JSON.stringify({
                conversationId: activeConversationId || undefined,
                prompt: currentPrompt,
                answer: resolvedAnswer,
                provider: 'ollama',
                model: resolvedModel,
                documentIds: docsSnapshot.map((d) => d.id),
              }),
            }
          );
          if (saved?.conversationId) {
            resolvedConvId = saved.conversationId;
          }
        } catch {
          // Local offline inference succeeded even if workspace persistence request failed
        }
      } else {
        const res = await apiRequest<{
          conversationId: string;
          provider: string;
          model: string;
          answer: string;
          actions?: WorkspaceAction[];
        }>('/chat', token, {
          method: 'POST',
          body: JSON.stringify({
            prompt: currentPrompt,
            provider,
            model: model.trim() || undefined,
            conversationId: activeConversationId || undefined,
            documentIds: docsSnapshot.map((d) => d.id),
            ...(options.fromVoice ? { voiceMode: true } : {}),
            workspaceContext: {
              activeTab: isActiveRef.current ? 'chat' : 'work',
              draftPrompt: prompt,
            },
          }),
        });
        resolvedConvId = res.conversationId;
        resolvedProvider = res.provider as typeof provider;
        resolvedModel = res.model;
        resolvedAnswer = res.answer;
        resolvedActions = res.actions || [];
      }

      const msgAudioId = `chat-${Date.now()}`;
      if (resolvedConvId) {
        setActiveConversationId(resolvedConvId);
      }
      setAttachedDocs([]);
      if (docsSnapshot.length > 0) {
        setConversationDocs((prev) => {
          const seen = new Set(prev.map((d) => d.id));
          return [...docsSnapshot.filter((d) => !seen.has(d.id)), ...prev];
        });
      }
      setMessages((prev) => [
        ...prev,
        {
          role: 'user',
          content: currentPrompt,
          attachments: docsSnapshot,
          provider: resolvedProvider,
          model: resolvedModel,
        },
        {
          role: 'assistant',
          content: resolvedAnswer,
          provider: resolvedProvider,
          model: resolvedModel,
        },
      ]);
      setPrompt('');
      void loadConversations(false);
      notifyWorkspaceUpdated('conversations');

      if (resolvedActions.length) {
        dispatchWorkspaceActions(resolvedActions);
      }

      if (options.fromVoice) {
        window.dispatchEvent(
          new CustomEvent<{ text: string; messageId?: string }>('artix:reply', {
            detail: { text: resolvedAnswer, messageId: msgAudioId },
          })
        );
      } else if (autoSpeakRef.current) {
        voiceRef.current.speakText(resolvedAnswer, msgAudioId);
      } else {
        voiceRef.current.notifyContinuousIdle();
      }
    } catch (err) {
      setError((err as Error).message);
      voiceRef.current.notifyContinuousIdle();
    } finally {
      setSending(false);
    }
  };

  const sendPromptTextRef = useRef(sendPromptText);
  sendPromptTextRef.current = sendPromptText;

  useEffect(() => {
    if (!sending && queuedVoiceMessagesRef.current.length > 0) {
      const next = queuedVoiceMessagesRef.current.shift();
      if (next) {
        void sendPromptTextRef.current(next, { fromVoice: true });
      }
    }
  }, [sending]);

  useEffect(() => {
    let active = true;

    function handleVoiceMessage(event: Event) {
      if (!isVoiceTargetRef.current) return;
      const custom = event as CustomEvent<{ text?: string } | string>;
      const raw =
        typeof custom.detail === 'string' ? custom.detail : custom.detail?.text;
      const message = raw?.trim();
      if (!message || !active) return;
      void sendPromptTextRef.current(message, { fromVoice: true });
    }

    window.addEventListener('artix:message', handleVoiceMessage);
    return () => {
      active = false;
      window.removeEventListener('artix:message', handleVoiceMessage);
    };
  }, []);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (voice.isRecording) {
      voice.stopRecording({ skipTranscribe: Boolean(prompt.trim()) });
    }
    await sendPromptText(prompt);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#E0E0E0]">{t.title}</h1>
          <p className="text-sm text-[#B39DDB] mt-1">{t.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
            className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              voice.autoSpeak
                ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                : 'border-white/15 bg-[#232327] text-[#E0E0E0]/75 hover:border-[#00B8D4]'
            }`}
          >
            {voice.autoSpeak ? (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <VolumeX className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{voice.autoSpeak ? voiceT.speakerOn : voiceT.speakerOff}</span>
          </button>

          <select
            aria-label={voiceT.voiceLabel}
            value={voice.voiceName}
            onChange={(e) => voice.setVoiceName(e.target.value as VoiceName)}
            className="px-3 py-2 min-h-[40px] rounded-lg border border-white/15 bg-[#232327] text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
          >
            <option value="Kore">Kore</option>
            <option value="Puck">Puck</option>
            <option value="Zephyr">Zephyr</option>
            <option value="Fenrir">Fenrir</option>
            <option value="Charon">Charon</option>
          </select>

          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg border border-white/15 bg-[#232327] text-xs font-medium text-[#E0E0E0] hover:border-[#00B8D4] hover:text-[#00B8D4] transition-colors whitespace-nowrap cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4" aria-hidden="true" />
            <span>{t.newChat}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Conversation History & Saved Files */}
        <div className="lg:col-span-4 bg-[var(--surface)] border border-white/10 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
            <button
              type="button"
              onClick={() => setSidebarTab('chats')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                sidebarTab === 'chats'
                  ? 'bg-[var(--accent-1)]/15 text-[var(--accent-1)] border border-[var(--accent-1)]/40'
                  : 'text-[var(--accent-3)] hover:text-white border border-transparent'
              }`}
            >
              {t.conversationsTitle} ({conversations.length})
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab('files')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                sidebarTab === 'files'
                  ? 'bg-[var(--accent-1)]/15 text-[var(--accent-1)] border border-[var(--accent-1)]/40'
                  : 'text-[var(--accent-3)] hover:text-white border border-transparent'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Files ({savedDocuments.length})</span>
            </button>
          </div>

          {sidebarTab === 'chats' ? (
            !Array.isArray(conversations) || conversations.length === 0 ? (
              <p className="text-xs text-[var(--text)]/60 py-4">{t.emptyConversations}</p>
            ) : (
              <ul className="space-y-1.5 max-h-[460px] overflow-y-auto">
                {conversations.map((conv) => {
                  const active = conv.id === activeConversationId;
                  return (
                    <li key={conv.id} className="group flex items-stretch gap-1">
                      <button
                        type="button"
                        onClick={() => selectConversation(conv.id)}
                        className={`flex-1 min-w-0 text-start px-3 py-2.5 rounded-lg text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--accent-1)]/15 text-[var(--accent-1)] border border-[var(--accent-1)]/30'
                            : 'text-[var(--text)]/85 hover:bg-white/[0.04] border border-transparent'
                        }`}
                      >
                        <div className="font-medium truncate">{conv.title}</div>
                        {conv.last_message_preview && (
                          <div className="text-[11px] text-[var(--text)]/55 truncate mt-0.5">
                            {conv.last_message_preview}
                          </div>
                        )}
                        <div className="font-mono-tabular text-[11px] text-[var(--text)]/45 mt-0.5 flex items-center justify-between">
                          <span>{new Date(conv.created_at).toLocaleDateString()}</span>
                          {typeof conv.message_count === 'number' && (
                            <span>{conv.message_count} msg</span>
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteConversation(conv.id, e)}
                        aria-label={deleteLabel}
                        title={deleteLabel}
                        className="px-2 rounded-lg text-[var(--text)]/45 hover:text-[#FF80AB] hover:bg-white/[0.04] transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )
          ) : savedDocuments.length === 0 ? (
            <p className="text-xs text-[var(--text)]/60 py-4">
              No saved files yet. Attach a file in the composer below to keep it stored across sessions.
            </p>
          ) : (
            <ul className="space-y-2 max-h-[460px] overflow-y-auto">
              {savedDocuments.map((doc) => {
                const alreadyAttached = attachedDocs.some((d) => d.id === doc.id);
                return (
                  <li
                    key={doc.id}
                    className="rounded-lg border border-white/10 bg-[#1A1A1D] p-2.5 space-y-2 text-xs"
                  >
                    <div className="flex items-center gap-1.5 font-medium text-[#E0E0E0] truncate">
                      <FileText className="w-3.5 h-3.5 text-[#00B8D4] shrink-0" aria-hidden="true" />
                      <span className="truncate">{doc.filename}</span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[#B39DDB]">
                      <span>{formatBytes(doc.sizeBytes)}</span>
                      <span>{new Date(doc.createdAt).toLocaleDateString()}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => handleAttachExistingDoc(doc)}
                        disabled={alreadyAttached}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#00B8D4]/40 text-[11px] text-[#00B8D4] hover:bg-[#00B8D4]/15 disabled:opacity-50 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                        <span>{alreadyAttached ? 'Attached' : 'Attach'}</span>
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void downloadDocumentFile(doc.id, doc.filename, token)}
                          title={`Download ${doc.filename}`}
                          aria-label={`Download ${doc.filename}`}
                          className="p-1 text-[#E0E0E0]/70 hover:text-[#00B8D4] cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => void handleDeleteSavedDoc(doc.id, e)}
                          title={deleteLabel}
                          aria-label={`Delete ${doc.filename}`}
                          className="p-1 text-[#E0E0E0]/50 hover:text-[#FF80AB] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Message Thread + Composer */}
        <div className="lg:col-span-8 bg-[var(--surface)] border border-white/10 rounded-xl p-5 flex flex-col gap-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-b border-white/10 pb-4">
            <div>
              <label className="block text-xs text-[#B39DDB] mb-1.5">
                {t.providerLabel}
              </label>
              <select
                value={provider}
                onChange={(e) =>
                  setProvider(
                    e.target.value as 'gemini' | 'openai' | 'anthropic' | 'ollama'
                  )
                }
                className="w-full px-3 py-2 min-h-[40px] rounded-lg bg-[#1A1A1D] border border-white/15 text-sm text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
              >
                <option value="gemini">Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
                <option value="ollama">Ollama</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#B39DDB] mb-1.5">
                {t.modelLabel}
              </label>
              <input
                type="text"
                dir="ltr"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={
                  provider === 'ollama'
                    ? 'qwen2.5:0.5b or llama3.2:3b'
                    : t.modelPlaceholder
                }
                className="w-full px-3 py-2 min-h-[40px] rounded-lg bg-[#1A1A1D] border border-white/15 text-sm text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4]"
              />
              {provider === 'ollama' && (
                <p className="mt-1.5 text-[11px] font-mono-tabular text-[#00B8D4]">
                  Local Ollama (qwen2.5:0.5b · llama3.2:3b) · Bridge, Direct, or Tunnel URL (Zero cloud fallback)
                </p>
              )}
            </div>
          </div>

          {conversationDocs.length > 0 && (
            <div className="rounded-lg border border-white/10 bg-[#1A1A1D] px-3 py-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[#B39DDB] font-medium">
                <FolderOpen className="w-3.5 h-3.5 text-[#00B8D4]" aria-hidden="true" />
                <span>Saved files ({conversationDocs.length}):</span>
              </span>
              {conversationDocs.map((doc) => (
                <span
                  key={doc.id}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-white/10 bg-[#232327] text-[#E0E0E0] font-mono-tabular"
                >
                  <span className="max-w-[160px] truncate">{doc.filename}</span>
                  <button
                    type="button"
                    onClick={() => void downloadDocumentFile(doc.id, doc.filename, token)}
                    title={`Download ${doc.filename}`}
                    aria-label={`Download ${doc.filename}`}
                    className="text-[#00B8D4] hover:text-white cursor-pointer"
                  >
                    <Download className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAttachExistingDoc(doc)}
                    title={`Attach ${doc.filename}`}
                    aria-label={`Attach ${doc.filename}`}
                    className="text-[#B39DDB] hover:text-[#00B8D4] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="min-h-[260px] max-h-[420px] overflow-y-auto space-y-4 pe-1">
            {messages.length === 0 ? (
              <div className="h-[240px] flex items-center justify-center text-sm text-[#E0E0E0]/55 text-center px-6">
                {t.emptyMessages}
              </div>
            ) : (
              messages.map((msg, idx) => {
                const msgAudioId = `chat-${idx}`;
                return (
                  <div
                    key={idx}
                    className={`rounded-lg p-4 border ${
                      msg.role === 'user'
                        ? 'bg-[#1A1A1D] border-white/10'
                        : 'bg-[#1A1A1D]/60 border-[#00B8D4]/25'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#B39DDB] mb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#00B8D4]">
                          {msg.role === 'user' ? t.youLabel : t.assistantLabel}
                        </span>
                        {msg.provider && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">
                              {msg.provider} / {msg.model}
                            </span>
                          </>
                        )}
                      </div>

                      {msg.role === 'assistant' && (
                        <button
                          type="button"
                          onClick={() => voice.speakText(msg.content, msgAudioId)}
                          disabled={voice.synthesizingId === msgAudioId}
                          className={`inline-flex items-center gap-1.5 text-xs transition-colors cursor-pointer ${
                            voice.playingId === msgAudioId
                              ? 'text-[#FF80AB]'
                              : 'text-[#00B8D4] hover:text-[#E0E0E0]'
                          }`}
                        >
                          {voice.synthesizingId === msgAudioId ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              <span>{voiceT.generatingAudio}</span>
                            </>
                          ) : voice.playingId === msgAudioId ? (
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
                      <div className="flex flex-wrap gap-3 text-xs text-[#00B8D4] font-mono-tabular mb-2">
                        {msg.attachments.map((doc) => (
                          <span key={doc.id} className="inline-flex items-center gap-1.5">
                            <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{doc.filename}</span>
                            <span className="text-[#E0E0E0]/45">({formatBytes(doc.sizeBytes)})</span>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="text-sm leading-relaxed text-[#E0E0E0] whitespace-pre-wrap break-words">
                      {msg.content}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {(error || voice.voiceError) && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-[#8A003C] bg-[#8A003C]/20 p-3 text-xs text-[#FF80AB]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error || voice.voiceError}</span>
            </div>
          )}

          <form onSubmit={handleSend} className="space-y-3 border-t border-white/10 pt-4">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.md,.markdown,.json,.yaml,.yml,.csv,.log,.ts,.tsx,.js,.jsx,.mjs,.cjs,.py,.go,.rs,.java,.c,.cpp,.h,.hpp,.cs,.rb,.php,.sql,.sh,.html,.css,.xml,.pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => void handleFilesSelected(e.target.files)}
              className="hidden"
            />

            {attachedDocs.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[#B39DDB]">Attached:</span>
                {attachedDocs.map((doc) => (
                  <span
                    key={doc.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#00B8D4]/40 bg-[#1A1A1D] text-[#E0E0E0] font-mono-tabular"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#00B8D4]" aria-hidden="true" />
                    <span className="max-w-[180px] truncate">{doc.filename}</span>
                    <span className="text-[#E0E0E0]/50">({formatBytes(doc.sizeBytes)})</span>
                    <button
                      type="button"
                      aria-label={`Remove ${doc.filename}`}
                      onClick={() =>
                        setAttachedDocs((prev) => prev.filter((d) => d.id !== doc.id))
                      }
                      className="text-[#E0E0E0]/60 hover:text-[#FF80AB] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowTemplates((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showTemplates
                      ? 'border-[var(--accent-1)] bg-[var(--accent-1)]/15 text-[var(--accent-1)]'
                      : 'border-white/15 bg-[var(--bg)] text-[var(--accent-3)] hover:border-[var(--accent-1)] hover:text-[var(--text)]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{templates.toggleBtn}</span>
                </button>
                {showTemplates && (
                  <span className="text-[11px] text-[var(--text)]/55 truncate">
                    {templates.heading}
                  </span>
                )}
              </div>

              {showTemplates && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {templates.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setPrompt(item.prompt);
                        setShowTemplates(false);
                        window.requestAnimationFrame(() => promptTextareaRef.current?.focus());
                      }}
                      className="text-start px-3 py-2 rounded-lg border border-white/10 bg-[var(--bg)] hover:border-[var(--accent-1)] text-xs font-medium text-[var(--text)] transition-colors cursor-pointer truncate"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <textarea
              ref={promptTextareaRef}
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t.promptPlaceholder}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg)] border border-white/15 text-sm text-[var(--text)] placeholder:text-[var(--text)]/40 focus:outline-none focus:border-[var(--accent-1)] resize-y"
            />
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={uploadingDoc || sending}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg border border-white/15 bg-[var(--bg)] text-xs sm:text-sm font-medium text-[var(--text)] hover:border-[var(--accent-1)] hover:text-[var(--accent-1)] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {uploadingDoc ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-1)]" aria-hidden="true" />
                ) : (
                  <Paperclip className="w-4 h-4 text-[var(--accent-1)]" aria-hidden="true" />
                )}
                <span>{uploadingDoc ? 'Uploading…' : 'Upload File'}</span>
              </button>

              <button
                type="button"
                disabled={sending || voice.isTranscribing}
                onClick={() => {
                  if (voice.isRecording) {
                    voice.stopRecording();
                    promptTextareaRef.current?.focus();
                  } else {
                    dictationBasePromptRef.current = prompt.trim();
                    voice.startRecording((transcript) => {
                      const prefix = dictationBasePromptRef.current;
                      setPrompt(prefix ? `${prefix} ${transcript}` : transcript);
                      window.requestAnimationFrame(() => {
                        const el = promptTextareaRef.current;
                        if (el) {
                          el.scrollTop = el.scrollHeight;
                        }
                      });
                    });
                  }
                }}
                className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg border text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                  voice.isRecording
                    ? 'border-[var(--accent-2)] bg-[var(--accent-2)] text-white ring-2 ring-[var(--accent-2)]/50'
                    : 'border-white/15 bg-[var(--bg)] text-[var(--text)] hover:border-[var(--accent-1)] hover:text-[var(--accent-1)]'
                }`}
              >
                {voice.isTranscribing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-1)]" aria-hidden="true" />
                    <span>{voiceT.transcribing}</span>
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
                    <Mic className="w-4 h-4 text-[var(--accent-1)]" aria-hidden="true" />
                    <span>{voiceT.micStart}</span>
                  </>
                )}
              </button>

              <button
                type="submit"
                disabled={sending || uploadingDoc || !prompt.trim() || voice.isTranscribing}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-[var(--accent-2)] text-white text-sm font-medium hover:bg-[var(--accent-1)] hover:text-[#141417] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>{sending ? t.sendingBtn : t.sendBtn}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
