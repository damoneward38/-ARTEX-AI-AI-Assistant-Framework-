import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Columns2,
  Download,
  FileCode2,
  FileText,
  FolderOpen,
  History,
  Layers,
  Loader2,
  Lock,
  Maximize2,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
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
  fetchPluginCatalog,
  streamPipelineRun,
  uploadDocumentFile,
  VoiceName,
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
import { ContinuousVoiceBar } from './ContinuousVoiceBar';
import {
  PIPELINES,
  PLUGINS,
} from '../../shared/plugins';
import type {
  PipelineDefinition,
  PipelineId,
  PipelineSSEEvent,
  PluginCategory,
  PluginDefinition,
  PluginId,
  StageProgressState,
  UploadedDocumentMeta,
} from '../../shared/plugins';
import type { OrgEntitlementSummary } from '../../shared/entitlements';
import { SECURE_STACK_PLUGINS } from '../../shared/secureStackCatalog';
import type { AgentRecord } from './AgentsView';
import { PriceWallGate } from './PriceWallGate';

interface LiveWorkViewProps {
  token: string;
  userId?: string;
  locale: Locale;
  t: TranslationBundle['work'];
  voiceT: TranslationBundle['voice'];
  templates: TranslationBundle['templates'];
  deleteLabel: string;
  voice: VoiceControls;
  isVoiceTarget?: boolean;
  isActive?: boolean;
  entitlements?: OrgEntitlementSummary | null;
  onUnlocked?: (next?: OrgEntitlementSummary) => void;
  onOpenPriceWall?: () => void;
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
  conversationDocs: UploadedDocumentMeta[];
  messages: PaneMessage[];
  liveRunId: string | null;
  liveActivePlugins: PluginId[];
  liveStages: StageProgressState[];
  isRunning: boolean;
  isUploading: boolean;
  error: string | null;
}

interface PersistedPaneConfig {
  conversationId?: string;
  pipelineId: PipelineId;
  selectedPluginIds: PluginId[];
  agentId: string;
  provider: 'gemini' | 'openai' | 'anthropic' | 'ollama';
}

interface SavedConversationRow {
  id: string;
  title: string;
  created_at: string;
  message_count?: number;
  last_message_preview?: string | null;
}

interface SavedPipelineRunRow {
  id: string;
  conversation_id: string | null;
  pipeline_id: string;
  prompt: string;
  status: string;
  started_at: string;
  completed_at: string | null;
}

function createInitialPane(id: 'A' | 'B', saved?: Partial<PersistedPaneConfig>): PaneState {
  return {
    id,
    conversationId: saved?.conversationId,
    pipelineId: saved?.pipelineId || 'auto-adaptive',
    selectedPluginIds: Array.isArray(saved?.selectedPluginIds) ? saved.selectedPluginIds : [],
    agentId: saved?.agentId || '',
    provider: saved?.provider || 'gemini',
    attachedDocs: [],
    conversationDocs: [],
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

export const LiveWorkView: React.FC<LiveWorkViewProps> = ({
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
  entitlements,
  onUnlocked,
  onOpenPriceWall,
}) => {
  const initialLayout = loadUserDraft<{ isSplit: boolean; activePaneId: 'A' | 'B' }>(
    userId,
    'work_layout',
    { isSplit: false, activePaneId: 'A' }
  );
  const initialPaneACfg = loadUserDraft<PersistedPaneConfig | undefined>(
    userId,
    'work_pane_A',
    undefined
  );
  const initialPaneBCfg = loadUserDraft<PersistedPaneConfig | undefined>(
    userId,
    'work_pane_B',
    undefined
  );
  const initialDraftPrompts = loadUserDraft<{ A: string; B: string }>(
    userId,
    'work_drafts',
    { A: '', B: '' }
  );

  const [isSplit, setIsSplit] = useState(Boolean(initialLayout.isSplit));
  const [activePaneId, setActivePaneId] = useState<'A' | 'B'>(
    initialLayout.activePaneId === 'B' ? 'B' : 'A'
  );
  const [panes, setPanes] = useState<{ A: PaneState; B: PaneState }>({
    A: createInitialPane('A', initialPaneACfg),
    B: createInitialPane('B', initialPaneBCfg),
  });
  const [draftPrompts, setDraftPrompts] = useState<{ A: string; B: string }>({
    A: initialDraftPrompts.A || '',
    B: initialDraftPrompts.B || '',
  });
  const [showPluginsDrawer, setShowPluginsDrawer] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [historyTab, setHistoryTab] = useState<'chats' | 'runs' | 'files'>('chats');
  const [showTemplatesDrawer, setShowTemplatesDrawer] = useState(false);
  const [savedConversations, setSavedConversations] = useState<SavedConversationRow[]>([]);
  const [savedPipelineRuns, setSavedPipelineRuns] = useState<SavedPipelineRunRow[]>([]);
  const [savedDocuments, setSavedDocuments] = useState<UploadedDocumentMeta[]>([]);
  const [plugins, setPlugins] = useState<PluginDefinition[]>(Object.values(PLUGINS));
  const [pipelines, setPipelines] = useState<PipelineDefinition[]>(PIPELINES);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [pluginSearch, setPluginSearch] = useState('');
  const [pluginCategory, setPluginCategory] = useState<'all' | PluginCategory>('all');
  const [paywallPluginId, setPaywallPluginId] = useState<PluginId | null>(null);

  const filteredPlugins = plugins.filter((pl) => {
    if (pluginCategory !== 'all' && pl.category !== pluginCategory) return false;
    const q = pluginSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      pl.id.toLowerCase().includes(q) ||
      pl.nameEn.toLowerCase().includes(q) ||
      pl.nameHe.toLowerCase().includes(q) ||
      pl.summaryEn.toLowerCase().includes(q) ||
      pl.summaryHe.toLowerCase().includes(q) ||
      pl.category.toLowerCase().includes(q)
    );
  });

  const isVoiceTargetRef = useRef(isVoiceTarget ?? isActive);
  isVoiceTargetRef.current = isVoiceTarget ?? isActive;

  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const autoSpeakRef = useRef(voice.autoSpeak);
  autoSpeakRef.current = voice.autoSpeak;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const promptTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dictationBaseDraftRef = useRef<{ paneId: 'A' | 'B'; text: string }>({
    paneId: 'A',
    text: '',
  });
  const abortRefs = useRef<{ A: AbortController | null; B: AbortController | null }>({
    A: null,
    B: null,
  });
  const scrollRefs = useRef<{ A: HTMLDivElement | null; B: HTMLDivElement | null }>({
    A: null,
    B: null,
  });
  const pendingRestoreConvRef = useRef<{ A?: string; B?: string }>({
    A: initialPaneACfg?.conversationId,
    B: initialPaneBCfg?.conversationId,
  });
  const panesRef = useRef(panes);
  panesRef.current = panes;

  useEffect(() => {
    saveUserDraft(userId, 'work_layout', { isSplit, activePaneId });
  }, [userId, isSplit, activePaneId]);

  useEffect(() => {
    saveUserDraft(userId, 'work_drafts', draftPrompts);
  }, [userId, draftPrompts]);

  useEffect(() => {
    saveUserDraft<PersistedPaneConfig>(userId, 'work_pane_A', {
      conversationId: panes.A.conversationId,
      pipelineId: panes.A.pipelineId,
      selectedPluginIds: panes.A.selectedPluginIds,
      agentId: panes.A.agentId,
      provider: panes.A.provider,
    });
  }, [
    userId,
    panes.A.conversationId,
    panes.A.pipelineId,
    panes.A.selectedPluginIds,
    panes.A.agentId,
    panes.A.provider,
  ]);

  useEffect(() => {
    saveUserDraft<PersistedPaneConfig>(userId, 'work_pane_B', {
      conversationId: panes.B.conversationId,
      pipelineId: panes.B.pipelineId,
      selectedPluginIds: panes.B.selectedPluginIds,
      agentId: panes.B.agentId,
      provider: panes.B.provider,
    });
  }, [
    userId,
    panes.B.conversationId,
    panes.B.pipelineId,
    panes.B.selectedPluginIds,
    panes.B.agentId,
    panes.B.provider,
  ]);

  const updatePane = (paneId: 'A' | 'B', updater: (prev: PaneState) => PaneState) => {
    setPanes((prev) => ({
      ...prev,
      [paneId]: updater(prev[paneId]),
    }));
  };

  const loadConversationIntoPane = async (
    paneId: 'A' | 'B',
    conversationId: string,
    options: { silentNotFound?: boolean } = {}
  ) => {
    try {
      const data = await apiRequest<{
        id: string;
        messages?: Array<{
          id?: string;
          role: 'user' | 'assistant';
          content: string;
          created_at?: string;
        }>;
        documents?: UploadedDocumentMeta[];
        pipelineRuns?: Array<{
          id: string;
          pipeline_id?: string;
          plugin_ids_json?: string;
          stages_json?: string;
        }>;
      }>(`/conversations/${conversationId}`, token);

      pendingRestoreConvRef.current[paneId] = undefined;

      const loadedMsgs: PaneMessage[] = Array.isArray(data?.messages)
        ? data.messages.map((m, idx) => ({
            id: m.id || `loaded-${idx}-${Date.now()}`,
            role: m.role === 'user' ? 'user' : 'assistant',
            content: m.content,
            createdAt: m.created_at || new Date().toISOString(),
          }))
        : [];

      const loadedDocs: UploadedDocumentMeta[] = Array.isArray(data?.documents)
        ? data.documents
        : [];

      let latestStages: StageProgressState[] = [];
      let latestPlugins: PluginId[] = [];
      const latestRun = Array.isArray(data?.pipelineRuns) ? data.pipelineRuns[0] : undefined;
      if (latestRun?.stages_json) {
        try {
          const parsedStages = JSON.parse(latestRun.stages_json);
          if (Array.isArray(parsedStages)) latestStages = parsedStages;
        } catch {
          latestStages = [];
        }
      }
      if (latestRun?.plugin_ids_json) {
        try {
          const parsedPlugins = JSON.parse(latestRun.plugin_ids_json);
          if (Array.isArray(parsedPlugins)) latestPlugins = parsedPlugins;
        } catch {
          latestPlugins = [];
        }
      }

      updatePane(paneId, (p) => ({
        ...p,
        conversationId,
        conversationDocs: loadedDocs,
        messages: loadedMsgs,
        liveRunId: latestRun?.id || null,
        liveActivePlugins: latestPlugins,
        liveStages: latestStages,
        error: null,
      }));
    } catch (err) {
      if (options.silentNotFound) {
        return;
      }
      pendingRestoreConvRef.current[paneId] = undefined;
      updatePane(paneId, (p) => ({
        ...p,
        conversationId: undefined,
        error: (err as Error).message,
      }));
    }
  };

  const loadSavedConversations = async () => {
    try {
      const [list, runs, docs] = await Promise.all([
        apiRequest<SavedConversationRow[]>('/conversations', token),
        apiRequest<SavedPipelineRunRow[]>('/pipelines/runs', token),
        apiRequest<UploadedDocumentMeta[]>('/documents', token),
      ]);
      setSavedConversations(Array.isArray(list) ? list : []);
      setSavedPipelineRuns(Array.isArray(runs) ? runs : []);
      setSavedDocuments(Array.isArray(docs) ? docs : []);
    } catch {
      // Ignore transient list errors
    }
  };

  const handleDeleteSavedConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await apiRequest(`/conversations/${id}`, token, { method: 'DELETE' });
      markLocalMirrorDeleted(userId, 'conversations', id);
      for (const pid of ['A', 'B'] as const) {
        if (pendingRestoreConvRef.current[pid] === id) {
          pendingRestoreConvRef.current[pid] = undefined;
        }
        if (panes[pid].conversationId === id) {
          handleResetPane(pid);
        }
      }
      await loadSavedConversations();
      notifyWorkspaceUpdated('conversations');
    } catch (err) {
      updatePane(activePaneId, (p) => ({ ...p, error: (err as Error).message }));
    }
  };

  const handleDeleteSavedDoc = async (docId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      await apiRequest(`/documents/${docId}`, token, { method: 'DELETE' });
      markLocalMirrorDeleted(userId, 'documents', docId);
      setPanes((prev) => ({
        A: {
          ...prev.A,
          attachedDocs: prev.A.attachedDocs.filter((d) => d.id !== docId),
          conversationDocs: prev.A.conversationDocs.filter((d) => d.id !== docId),
        },
        B: {
          ...prev.B,
          attachedDocs: prev.B.attachedDocs.filter((d) => d.id !== docId),
          conversationDocs: prev.B.conversationDocs.filter((d) => d.id !== docId),
        },
      }));
      await loadSavedConversations();
      notifyWorkspaceUpdated('conversations');
    } catch (err) {
      updatePane(activePaneId, (p) => ({ ...p, error: (err as Error).message }));
    }
  };

  const handleAttachExistingDoc = (doc: UploadedDocumentMeta) => {
    updatePane(activePaneId, (p) => {
      if (p.attachedDocs.some((d) => d.id === doc.id)) return p;
      return {
        ...p,
        attachedDocs: [...p.attachedDocs, doc].slice(0, 6),
      };
    });
  };

  const loadAgentsList = async () => {
    try {
      const list = await apiRequest<AgentRecord[]>('/agents', token);
      setAgents((Array.isArray(list) ? list : []).filter((a) => a.enabled === 1));
    } catch {
      setAgents([]);
    }
  };

  useEffect(() => {
    fetchPluginCatalog(token)
      .then((catalog) => {
        if (catalog.plugins?.length) setPlugins(catalog.plugins);
        if (catalog.pipelines?.length) setPipelines(catalog.pipelines);
      })
      .catch(() => {
        // Fallback to shared static definitions if offline
      });

    void loadAgentsList();
    void loadSavedConversations();

    if (initialPaneACfg?.conversationId) {
      void loadConversationIntoPane('A', initialPaneACfg.conversationId, {
        silentNotFound: true,
      });
    }
    if (initialPaneBCfg?.conversationId) {
      void loadConversationIntoPane('B', initialPaneBCfg.conversationId, {
        silentNotFound: true,
      });
    }
  }, [token]);

  const activePaneRef = useRef(activePaneId);
  activePaneRef.current = activePaneId;

  useEffect(() => {
    const unsubUpdated = subscribeWorkspaceUpdated((scope) => {
      if (scope === 'agents' || scope === 'all') {
        void loadAgentsList();
      }
      if (scope === 'conversations' || scope === 'all') {
        void loadSavedConversations();
      }
      if (scope === 'all') {
        for (const pid of ['A', 'B'] as const) {
          const pendingId = pendingRestoreConvRef.current[pid];
          if (pendingId && panesRef.current[pid].messages.length === 0) {
            void loadConversationIntoPane(pid, pendingId, { silentNotFound: true });
          }
        }
      }
    });

    const unsubAction = subscribeWorkspaceAction((action) => {
      if (action.type === 'navigate' && action.tab === 'work') {
        if (typeof action.splitView === 'boolean') {
          setIsSplit(action.splitView);
          if (!action.splitView) setActivePaneId('A');
        }
        if (action.activePane === 'A' || action.activePane === 'B') {
          setActivePaneId(action.activePane);
        }
      } else if (action.type === 'fill_form' && action.target === 'work_prompt') {
        const f = action.fields || {};
        if (typeof f.prompt === 'string') {
          const pid = activePaneRef.current;
          setDraftPrompts((prev) => ({ ...prev, [pid]: String(f.prompt) }));
        }
      } else if (action.type === 'open_conversation' && action.target === 'work') {
        void loadConversationIntoPane(activePaneRef.current, action.conversationId);
      }
    });

    return () => {
      unsubUpdated();
      unsubAction();
    };
  }, [token]);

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
      if (uploaded.length > 0) {
        void loadSavedConversations();
        notifyWorkspaceUpdated('conversations');
      }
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

  const handleRemoveDoc = (paneId: 'A' | 'B', docId: string) => {
    updatePane(paneId, (p) => ({
      ...p,
      attachedDocs: p.attachedDocs.filter((d) => d.id !== docId),
    }));
  };

  const handleResetPane = (paneId: 'A' | 'B') => {
    pendingRestoreConvRef.current[paneId] = undefined;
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

  const isPluginUnlocked = (pluginId: PluginId): boolean => {
    if (!entitlements) return true;
    return entitlements.unlockedPlugins.includes(pluginId);
  };

  const togglePluginSelection = (pluginId: PluginId) => {
    if (!isPluginUnlocked(pluginId)) {
      setPaywallPluginId((prev) => (prev === pluginId ? null : pluginId));
      return;
    }
    setPaywallPluginId(null);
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
    if (customPrompt === undefined && voiceRef.current.isRecording) {
      voiceRef.current.stopRecording({ skipTranscribe: true });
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

    pendingRestoreConvRef.current[paneId] = undefined;

    updatePane(paneId, (p) => {
      const existingIds = new Set(p.conversationDocs.map((d) => d.id));
      const mergedDocs = [
        ...docsSnapshot.filter((d) => !existingIds.has(d.id)),
        ...p.conversationDocs,
      ];
      return {
        ...p,
        messages: [...p.messages, userMsg],
        attachedDocs: [],
        conversationDocs: mergedDocs,
        isRunning: true,
        error: null,
        liveStages: [],
        liveActivePlugins: [],
        liveRunId: null,
      };
    });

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
      } else if (event.type === 'workspace:actions') {
        dispatchWorkspaceActions(event.actions);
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
        void loadSavedConversations();
        notifyWorkspaceUpdated('conversations');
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

    const selectedAgentObj = currentPane.agentId
      ? agents.find((a) => a.id === currentPane.agentId)
      : undefined;
    const effectiveProvider = selectedAgentObj ? selectedAgentObj.provider : currentPane.provider;

    try {
      let useBrowserLocalOllama = false;
      if (effectiveProvider === 'ollama' && isLocalOllamaBridgeSelected()) {
        const browserProbe = await ARTEXLocalOllama.probeBrowserOllamaUnified().catch(() => null);
        if (browserProbe?.connected) {
          useBrowserLocalOllama = true;
        } else {
          const serverStatus = await apiRequest<{ connected?: boolean }>(
            '/providers/ollama/status',
            token
          ).catch(() => ({ connected: false }));
          if (!serverStatus?.connected) {
            useBrowserLocalOllama = true;
          }
        }
      }

      if (effectiveProvider === 'ollama' && useBrowserLocalOllama) {
        const localModel = selectedAgentObj?.model || ARTEXLocalOllama.getPreferredModel();
        const stageId = `local-ollama-${Date.now()}`;
        const pluginLabel: PluginId = currentPane.selectedPluginIds[0] || 'scopesentry';

        updatePane(paneId, (p) => ({
          ...p,
          liveRunId: stageId,
          liveActivePlugins: currentPane.selectedPluginIds,
          liveStages: [
            {
              stageId,
              pluginId: pluginLabel,
              titleEn: `Local Ollama (${localModel}) · Offline Only`,
              titleHe: `Ollama מקומי (${localModel}) · מצב אופליין`,
              status: 'running',
              output: '',
              startedAt: new Date().toISOString(),
            },
          ],
        }));

        const docContext =
          docsSnapshot.length > 0
            ? `\n\nAttached files:\n${docsSnapshot
                .map((d) => `- ${d.filename}: ${d.previewText || '(binary attachment)'}`)
                .join('\n')}`
            : '';

        const localRes = await sendToARTEXLocalModel({
          prompt: `${promptText}${docContext}`,
          history: currentPane.messages.slice(-12).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          systemPrompt: selectedAgentObj?.role
            ? `You are ${selectedAgentObj.name}: ${selectedAgentObj.role}`
            : undefined,
          model: localModel,
          signal: controller.signal,
        });

        let savedConversationId = currentPane.conversationId;
        try {
          const saved = await apiRequest<{ conversationId: string }>(
            '/conversations/record-local-turn',
            token,
            {
              method: 'POST',
              body: JSON.stringify({
                conversationId: currentPane.conversationId,
                prompt: promptText,
                answer: localRes.response,
                provider: 'ollama',
                model: localRes.model || localModel,
                documentIds: docsSnapshot.map((d) => d.id),
              }),
            }
          );
          if (saved?.conversationId) {
            savedConversationId = saved.conversationId;
          }
        } catch {
          // Local offline inference completed even if workspace save failed
        }

        const completedAt = new Date().toISOString();
        const msgId = `a-${Date.now()}`;
        const assistantMsg: PaneMessage = {
          id: msgId,
          role: 'assistant',
          content: localRes.response,
          createdAt: completedAt,
        };

        updatePane(paneId, (p) => ({
          ...p,
          conversationId: savedConversationId,
          isRunning: false,
          messages: [...p.messages, assistantMsg],
          liveStages: p.liveStages.map((st) =>
            st.stageId === stageId
              ? {
                  ...st,
                  status: 'completed',
                  output: localRes.response,
                  completedAt,
                }
              : st
          ),
        }));
        void loadSavedConversations();
        notifyWorkspaceUpdated('conversations');

        if (options.fromVoice) {
          window.dispatchEvent(
            new CustomEvent<{ text: string; messageId?: string }>('artix:reply', {
              detail: { text: localRes.response, messageId: msgId },
            })
          );
        } else if (autoSpeakRef.current) {
          voiceRef.current.speakText(localRes.response, msgId);
        } else {
          voiceRef.current.notifyContinuousIdle();
        }
      } else {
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
          voiceMode: options.fromVoice === true,
          workspaceContext: {
            activeTab: 'work',
            isSplit,
            activePaneId: paneId,
            draftPrompt: draftPrompts[paneId],
          },
          signal: controller.signal,
          onEvent: handleEvent,
        });
      }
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
      if (!isVoiceTargetRef.current) return;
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
                  {t.connectedPluginsHeading} ({plugins.length})
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#E0E0E0]/70 font-mono-tabular max-h-36 overflow-y-auto pe-1">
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
              {pane.conversationDocs.length > 0 && (
                <div className="rounded-lg border border-white/10 bg-[#232327]/70 px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#B39DDB] font-medium">
                    <FolderOpen className="w-3.5 h-3.5 text-[#00B8D4]" aria-hidden="true" />
                    <span>Saved files ({pane.conversationDocs.length}):</span>
                  </span>
                  {pane.conversationDocs.map((doc) => (
                    <span
                      key={doc.id}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-white/10 bg-[#1A1A1D] text-[#E0E0E0] font-mono-tabular"
                    >
                      <span className="max-w-[160px] truncate">{doc.filename}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void downloadDocumentFile(doc.id, doc.filename, token);
                        }}
                        title={`Download ${doc.filename}`}
                        aria-label={`Download ${doc.filename}`}
                        className="text-[#00B8D4] hover:text-white cursor-pointer"
                      >
                        <Download className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActivePaneId(pane.id);
                          updatePane(pane.id, (p) =>
                            p.attachedDocs.some((d) => d.id === doc.id)
                              ? p
                              : { ...p, attachedDocs: [...p.attachedDocs, doc].slice(0, 6) }
                          );
                        }}
                        title={`Attach ${doc.filename} to next message`}
                        aria-label={`Attach ${doc.filename}`}
                        className="text-[#B39DDB] hover:text-[#00B8D4] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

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
    <div className="h-[calc(100dvh-5.75rem)] lg:h-screen flex flex-col bg-[var(--bg)] overflow-hidden">
      {/* Minimal Open Header Bar */}
      <header className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 border-b border-white/10 bg-[var(--bg)]">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h1 className="font-display text-base sm:text-lg font-bold text-[var(--text)] whitespace-nowrap">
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
            onClick={() => {
              if (showHistoryDrawer && historyTab !== 'files') {
                setHistoryTab('chats');
              } else {
                setHistoryTab('chats');
                setShowHistoryDrawer((v) => !v);
              }
              setShowPluginsDrawer(false);
              void loadSavedConversations();
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              showHistoryDrawer && historyTab !== 'files'
                ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                : 'border-white/15 bg-[#232327] text-[#E0E0E0] hover:border-[#00B8D4]'
            }`}
          >
            <History className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {t.savedChatsBtn} ({savedConversations.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (showHistoryDrawer && historyTab === 'files') {
                setShowHistoryDrawer(false);
              } else {
                setHistoryTab('files');
                setShowHistoryDrawer(true);
              }
              setShowPluginsDrawer(false);
              void loadSavedConversations();
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              showHistoryDrawer && historyTab === 'files'
                ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                : 'border-white/15 bg-[#232327] text-[#E0E0E0] hover:border-[#00B8D4]'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Files ({savedDocuments.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowPluginsDrawer((v) => !v);
              setShowHistoryDrawer(false);
            }}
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

      {/* Saved Chats & Pipeline Runs Drawer */}
      {showHistoryDrawer && (
        <div className="shrink-0 border-b border-white/10 bg-[#232327] px-5 py-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHistoryTab('chats')}
                className={`px-2.5 py-1 rounded border text-xs font-medium cursor-pointer transition-colors ${
                  historyTab === 'chats'
                    ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                    : 'border-white/10 text-[#B39DDB] hover:text-white'
                }`}
              >
                {t.savedChatsBtn} ({savedConversations.length})
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('runs')}
                className={`px-2.5 py-1 rounded border text-xs font-medium cursor-pointer transition-colors ${
                  historyTab === 'runs'
                    ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                    : 'border-white/10 text-[#B39DDB] hover:text-white'
                }`}
              >
                {t.liveStagesHeading} ({savedPipelineRuns.length})
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('files')}
                className={`px-2.5 py-1 rounded border text-xs font-medium cursor-pointer transition-colors ${
                  historyTab === 'files'
                    ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                    : 'border-white/10 text-[#B39DDB] hover:text-white'
                }`}
              >
                Saved Files ({savedDocuments.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowHistoryDrawer(false)}
              className="text-xs text-[#00B8D4] hover:underline cursor-pointer"
            >
              {t.closeBtn}
            </button>
          </div>
          {historyTab === 'chats' ? (
            savedConversations.length === 0 ? (
              <p className="text-xs text-[#E0E0E0]/60 py-1">{t.noSavedChats}</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-56 overflow-y-auto">
                {savedConversations.map((conv) => {
                  const selected = activePane.conversationId === conv.id;
                  return (
                    <div
                      key={conv.id}
                      className={`flex items-stretch rounded-lg border transition-colors ${
                        selected
                          ? 'border-[var(--accent-1)] bg-[var(--accent-1)]/15 text-[var(--text)]'
                          : 'border-white/10 bg-[var(--bg)] text-[var(--text)]/85 hover:border-[var(--accent-1)]/50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          void loadConversationIntoPane(activePaneId, conv.id);
                          setShowHistoryDrawer(false);
                        }}
                        className="flex-1 min-w-0 text-start p-2.5 cursor-pointer"
                      >
                        <div className="text-xs font-semibold truncate">{conv.title}</div>
                        {conv.last_message_preview && (
                          <div className="text-[11px] text-[var(--text)]/60 truncate mt-0.5">
                            {conv.last_message_preview}
                          </div>
                        )}
                        <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[var(--accent-3)] mt-1">
                          <span>{new Date(conv.created_at).toLocaleDateString()}</span>
                          {typeof conv.message_count === 'number' && (
                            <span>{conv.message_count} msg</span>
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSavedConversation(conv.id, e)}
                        aria-label={deleteLabel}
                        title={deleteLabel}
                        className="px-2 text-[var(--text)]/45 hover:text-[#FF80AB] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )
          ) : historyTab === 'runs' ? (
            savedPipelineRuns.length === 0 ? (
              <p className="text-xs text-[#E0E0E0]/60 py-1">{t.noSavedChats}</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-56 overflow-y-auto">
                {savedPipelineRuns.map((run) => (
                  <button
                    key={run.id}
                    type="button"
                    disabled={!run.conversation_id}
                    onClick={() => {
                      if (run.conversation_id) {
                        void loadConversationIntoPane(activePaneId, run.conversation_id);
                        setShowHistoryDrawer(false);
                      }
                    }}
                    className="text-start p-2.5 rounded-lg border border-white/10 bg-[var(--bg)] text-[var(--text)]/85 hover:border-[var(--accent-1)]/50 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular">
                      <span className="text-[#00B8D4] truncate">{run.pipeline_id}</span>
                      <span className={run.status === 'completed' ? 'text-[#4ADE80]' : 'text-[#F59E0B]'}>
                        {run.status}
                      </span>
                    </div>
                    <div className="text-xs font-medium truncate mt-1">{run.prompt}</div>
                    <div className="text-[10px] font-mono-tabular text-[var(--accent-3)] mt-1">
                      {new Date(run.started_at).toLocaleString()}
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : savedDocuments.length === 0 ? (
            <p className="text-xs text-[#E0E0E0]/60 py-1">
              No saved files yet. Upload a document below and it will stay saved here across sessions.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-56 overflow-y-auto">
              {savedDocuments.map((doc) => {
                const alreadyAttached = activePane.attachedDocs.some((d) => d.id === doc.id);
                return (
                  <div
                    key={doc.id}
                    className="flex flex-col justify-between gap-2 p-2.5 rounded-lg border border-white/10 bg-[var(--bg)] text-[var(--text)]/90"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold truncate">
                        <FileText className="w-3.5 h-3.5 text-[#00B8D4] shrink-0" aria-hidden="true" />
                        <span className="truncate">{doc.filename}</span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[var(--accent-3)] mt-1">
                        <span>{formatBytes(doc.sizeBytes)}</span>
                        <span>{new Date(doc.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => handleAttachExistingDoc(doc)}
                        disabled={alreadyAttached}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#00B8D4]/40 text-[11px] text-[#00B8D4] hover:bg-[#00B8D4]/15 disabled:opacity-50 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                        <span>{alreadyAttached ? 'Attached' : 'Attach'}</span>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void downloadDocumentFile(doc.id, doc.filename, token)}
                          title={`Download ${doc.filename}`}
                          aria-label={`Download ${doc.filename}`}
                          className="p-1 text-[var(--text)]/65 hover:text-[#00B8D4] cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => void handleDeleteSavedDoc(doc.id, e)}
                          title={deleteLabel}
                          aria-label={`Delete ${doc.filename}`}
                          className="p-1 text-[var(--text)]/50 hover:text-[#FF80AB] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Plugin Binding Drawer */}
      {showPluginsDrawer && (
        <div className="shrink-0 border-b border-white/10 bg-[#232327] px-5 py-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#B39DDB]">
              {activePane.selectedPluginIds.length === 0
                ? t.autoRoutingLabel
                : `${t.pluginsToggleLabel} (${activePane.selectedPluginIds.length}): ${activePane.selectedPluginIds.join(', ')}`}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-[#E0E0E0]/45 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={pluginSearch}
                  onChange={(e) => setPluginSearch(e.target.value)}
                  placeholder={t.searchPluginsPlaceholder}
                  className="w-52 sm:w-64 ps-8 pe-2.5 py-1 rounded-md bg-[#1A1A1D] border border-white/15 text-xs text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4]"
                />
              </div>
              <select
                aria-label={t.allCategoriesLabel}
                value={pluginCategory}
                onChange={(e) => setPluginCategory(e.target.value as 'all' | PluginCategory)}
                className="px-2.5 py-1 rounded-md bg-[#1A1A1D] border border-white/15 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
              >
                <option value="all">{t.allCategoriesLabel}</option>
                <option value="recon">recon</option>
                <option value="security">security</option>
                <option value="audit">audit</option>
                <option value="reverse-engineering">reverse-engineering</option>
                <option value="automation">automation</option>
                <option value="governance">governance</option>
              </select>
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 max-h-72 overflow-y-auto pe-1">
            {filteredPlugins.map((pl) => {
              const selected = activePane.selectedPluginIds.includes(pl.id);
              const unlocked = isPluginUnlocked(pl.id);
              const commercial = SECURE_STACK_PLUGINS.find((c) => c.id === pl.id);
              const priceLabel = commercial ? `$${commercial.annualPrice}/yr` : '$45/yr';

              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => togglePluginSelection(pl.id)}
                  className={`text-start p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    !unlocked
                      ? 'border-[#8A003C]/50 bg-[#1A1A1D] text-[#E0E0E0]/75 hover:border-[#FF80AB]'
                      : selected
                        ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#E0E0E0]'
                        : 'border-white/10 bg-[#1A1A1D] text-[#E0E0E0]/80 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span className="truncate">
                      {locale === 'he' ? pl.nameHe : pl.nameEn}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono-tabular text-[11px] shrink-0 ${
                        !unlocked ? 'text-[#FF80AB]' : 'text-[#00B8D4]'
                      }`}
                    >
                      {!unlocked ? (
                        <>
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          <span>{priceLabel}</span>
                        </>
                      ) : (
                        <span>{selected ? 'ON' : pl.category}</span>
                      )}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#E0E0E0]/60 line-clamp-1 mt-0.5">
                    {locale === 'he' ? pl.summaryHe : pl.summaryEn}
                  </p>
                </button>
              );
            })}
          </div>

          {paywallPluginId && !isPluginUnlocked(paywallPluginId) && (
            <div className="pt-2 border-t border-white/10">
              <PriceWallGate
                token={token}
                feature="live-work-plugins"
                pluginId={paywallPluginId}
                entitlements={entitlements}
                onUnlocked={(next) => {
                  onUnlocked?.(next);
                  const unlockedId = paywallPluginId;
                  setPaywallPluginId(null);
                  updatePane(activePaneId, (p) => ({
                    ...p,
                    selectedPluginIds: p.selectedPluginIds.includes(unlockedId)
                      ? p.selectedPluginIds
                      : [...p.selectedPluginIds, unlockedId],
                  }));
                }}
                onOpenFullStore={onOpenPriceWall}
              />
            </div>
          )}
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
              <>
                <select
                  aria-label="Provider"
                  value={activePane.provider}
                  onChange={(e) =>
                    updatePane(activePaneId, (p) => ({
                      ...p,
                      provider: e.target.value as PaneState['provider'],
                    }))
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-white/15 text-xs text-[var(--text)] focus:outline-none focus:border-[var(--accent-1)]"
                >
                  <option value="gemini">Gemini</option>
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic</option>
                  <option value="ollama">Ollama</option>
                </select>
                {activePane.provider === 'ollama' && (
                  <span className="font-mono-tabular text-[11px] text-[#00B8D4] px-2 py-1 rounded-md border border-[#00B8D4]/30 bg-[#00B8D4]/10">
                    Local Ollama · Bridge / Server
                  </span>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => setShowTemplatesDrawer((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showTemplatesDrawer
                  ? 'border-[var(--accent-1)] bg-[var(--accent-1)]/15 text-[var(--accent-1)]'
                  : 'border-white/15 bg-[var(--surface)] text-[var(--accent-3)] hover:border-[var(--accent-1)] hover:text-[var(--text)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{templates.toggleBtn}</span>
            </button>
          </div>

          {showTemplatesDrawer && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {templates.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setDraftPrompts((prev) => ({
                      ...prev,
                      [activePaneId]: item.prompt,
                    }));
                    setShowTemplatesDrawer(false);
                    window.requestAnimationFrame(() => promptTextareaRef.current?.focus());
                  }}
                  className="text-start px-3 py-2 rounded-lg border border-white/10 bg-[var(--surface)] hover:border-[var(--accent-1)] text-xs font-medium text-[var(--text)] transition-colors cursor-pointer truncate"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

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
                  promptTextareaRef.current?.focus();
                } else {
                  const targetPane = activePaneId;
                  dictationBaseDraftRef.current = {
                    paneId: targetPane,
                    text: draftPrompts[targetPane].trim(),
                  };
                  voice.startRecording((transcript) => {
                    const { paneId, text: prefix } = dictationBaseDraftRef.current;
                    setDraftPrompts((prev) => ({
                      ...prev,
                      [paneId]: prefix ? `${prefix} ${transcript}` : transcript,
                    }));
                    window.requestAnimationFrame(() => {
                      const el = promptTextareaRef.current;
                      if (el) {
                        el.scrollTop = el.scrollHeight;
                      }
                    });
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
              ref={promptTextareaRef}
              rows={voice.isRecording || activeDraft.includes('\n') || activeDraft.length > 70 ? 2 : 1}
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
                disabled={!activeDraft.trim() || activePane.isUploading || voice.isTranscribing}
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
