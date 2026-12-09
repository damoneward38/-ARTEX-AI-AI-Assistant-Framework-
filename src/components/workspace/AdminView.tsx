import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  CreditCard,
  Download,
  KeyRound,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { TranslationBundle } from '../../i18n/translations';
import { apiRequest } from '../../lib/api';
import {
  exportServerWorkspace,
  hydrateAndSyncWorkspace,
  recordCloudBackupSnapshot,
  restoreServerWorkspace,
  type WorkspaceBackupBundle,
} from '../../lib/cloudSync';
import {
  ARTEXLocalOllama,
  downloadOllamaBridgeScript,
} from '../../lib/localOllama';
import {
  getProviderLabel,
  loadProviderReadiness,
  type ProviderStatus,
} from '../../lib/providerReadiness';
import { notifyWorkspaceUpdated, subscribeWorkspaceUpdated } from '../../lib/workspaceBridge';
import type { OrgEntitlementSummary } from '../../shared/entitlements';
import { useFirebaseAuth } from '../FirebaseProvider';
import { PriceWallGate } from './PriceWallGate';

interface OverviewResponse {
  organization: { id: string; name: string; plan: string; created_at: string };
  users: number;
  agents: number;
  tasks: Array<{ status: string; count: number }>;
  workflows: number;
  memories: number;
}

interface UsageRow {
  provider: string;
  model: string;
  requests: number;
  input_characters: number;
  output_characters: number;
  estimated_input_tokens?: number;
  estimated_output_tokens?: number;
}

interface ApiKeyRow {
  id: string;
  name: string;
  created_at: string;
  revoked_at: string | null;
}

interface AuditRow {
  action: string;
  details: string;
  created_at: string;
}

interface AdminViewProps {
  token: string;
  userId: string;
  t: TranslationBundle['admin'];
  entitlements?: OrgEntitlementSummary | null;
  onUnlocked?: (next?: OrgEntitlementSummary) => void;
  onOpenPriceWall?: () => void;
  onConnectGoogle?: () => void;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const AdminView: React.FC<AdminViewProps> = ({
  token,
  userId,
  t,
  entitlements,
  onUnlocked,
  onOpenPriceWall,
  onConnectGoogle,
}) => {
  const { firebaseUser, syncStatus, setSyncStatus } = useFirebaseAuth();
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [usage, setUsage] = useState<UsageRow[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKeyRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditRow[]>([]);
  const [brandVoice, setBrandVoice] = useState('');
  const [savingBrandVoice, setSavingBrandVoice] = useState(false);
  const [brandVoiceNotice, setBrandVoiceNotice] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [syncingManual, setSyncingManual] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [newKeyName, setNewKeyName] = useState('');
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [pullingOllama, setPullingOllama] = useState(false);
  const [refreshingProviders, setRefreshingProviders] = useState(false);
  const [ollamaSetupOpen, setOllamaSetupOpen] = useState(false);
  const [ollamaServerUrl, setOllamaServerUrl] = useState('');
  const [ollamaServerModel, setOllamaServerModel] = useState(() => ARTEXLocalOllama.getPreferredModel());
  const [ollamaBridgeToken, setOllamaBridgeToken] = useState(() => ARTEXLocalOllama.getToken());
  const [serverHasBridgeToken, setServerHasBridgeToken] = useState(false);
  const [serverBridgeTokenPreview, setServerBridgeTokenPreview] = useState('');
  const [ollamaDiagnostics, setOllamaDiagnostics] = useState<{
    source: string;
    baseUrl: string;
    steps: {
      tokenSaved: boolean;
      bridgeReachable: boolean;
      authenticationSuccessful: boolean;
      ollamaReachable: boolean;
      qwenInstalled: boolean;
    };
    configured: boolean;
    connected: boolean;
    ready: boolean;
    installedModels: string[];
    stageFailed: string | null;
    failureReason: string | null;
  } | null>(null);
  const [testingOllamaBridge, setTestingOllamaBridge] = useState(false);
  const [savingOllamaSetup, setSavingOllamaSetup] = useState(false);
  const [ollamaSetupNotice, setOllamaSetupNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    setError(null);
    try {
      const [ov, readyList, usg, keys, aud, bv, ollamaCfg] = await Promise.all([
        apiRequest<OverviewResponse>('/admin/overview', token),
        loadProviderReadiness(token),
        apiRequest<UsageRow[]>('/analytics/usage', token),
        apiRequest<ApiKeyRow[]>('/api-keys', token).catch(() => [] as ApiKeyRow[]),
        apiRequest<AuditRow[]>('/audit', token).catch(() => [] as AuditRow[]),
        apiRequest<{ brandVoice: string }>('/admin/brand-voice', token).catch(() => ({
          brandVoice: '',
        })),
        apiRequest<{
          customBaseUrl?: string;
          baseUrl?: string;
          model?: string;
          hasBridgeToken?: boolean;
          bridgeTokenPreview?: string;
        }>('/providers/ollama/config', token).catch(() => null),
      ]);
      setOverview(ov);
      setProviders(readyList);
      setUsage(Array.isArray(usg) ? usg : []);
      setApiKeys(Array.isArray(keys) ? keys : []);
      setAuditLogs(Array.isArray(aud) ? aud.slice(0, 50) : []);
      setBrandVoice(typeof bv?.brandVoice === 'string' ? bv.brandVoice : '');
      if (ollamaCfg) {
        const savedUrl =
          typeof ollamaCfg.customBaseUrl === 'string'
            ? ollamaCfg.customBaseUrl
            : typeof ollamaCfg.baseUrl === 'string'
              ? ollamaCfg.baseUrl
              : '';
        setOllamaServerUrl(savedUrl);
        if (typeof ollamaCfg.model === 'string' && ollamaCfg.model.trim()) {
          setOllamaServerModel(ollamaCfg.model.trim());
        }
        setServerHasBridgeToken(Boolean(ollamaCfg.hasBridgeToken));
        setServerBridgeTokenPreview(ollamaCfg.bridgeTokenPreview || '');
      }
      const ollamaEntry = readyList.find((p) => p.provider === 'ollama');
      if (ollamaEntry?.diagnostics) {
        setOllamaDiagnostics({
          source: ollamaEntry.source || 'server',
          baseUrl: ollamaEntry.diagnostics.baseUrl || ollamaEntry.baseUrl || '',
          steps: ollamaEntry.diagnostics.steps,
          configured: ollamaEntry.diagnostics.configured,
          connected: ollamaEntry.diagnostics.connected,
          ready: ollamaEntry.diagnostics.ready,
          installedModels: ollamaEntry.diagnostics.installedModels || ollamaEntry.models || [],
          stageFailed: ollamaEntry.diagnostics.stageFailed,
          failureReason: ollamaEntry.diagnostics.failureReason || ollamaEntry.error || null,
        });
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleRefreshProviders = async () => {
    setRefreshingProviders(true);
    setError(null);
    try {
      const readyList = await loadProviderReadiness(token);
      setProviders(readyList);
      const ollamaEntry = readyList.find((p) => p.provider === 'ollama');
      if (ollamaEntry?.diagnostics) {
        setOllamaDiagnostics({
          source: ollamaEntry.source || 'server',
          baseUrl: ollamaEntry.diagnostics.baseUrl || ollamaEntry.baseUrl || '',
          steps: ollamaEntry.diagnostics.steps,
          configured: ollamaEntry.diagnostics.configured,
          connected: ollamaEntry.diagnostics.connected,
          ready: ollamaEntry.diagnostics.ready,
          installedModels: ollamaEntry.diagnostics.installedModels || ollamaEntry.models || [],
          stageFailed: ollamaEntry.diagnostics.stageFailed,
          failureReason: ollamaEntry.diagnostics.failureReason || ollamaEntry.error || null,
        });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRefreshingProviders(false);
    }
  };

  const handleRunBridgeTest = async (overrideToken?: string, overrideUrl?: string) => {
    setTestingOllamaBridge(true);
    setError(null);
    try {
      const cleanToken = (overrideToken ?? ollamaBridgeToken).trim();
      if (cleanToken) {
        ARTEXLocalOllama.setToken(cleanToken);
      }
      const urlToTest = (overrideUrl ?? ollamaServerUrl).trim();
      const [serverDiag, browserDiag] = await Promise.all([
        apiRequest<{
          baseUrl: string;
          steps: {
            tokenSaved: boolean;
            bridgeReachable: boolean;
            authenticationSuccessful: boolean;
            ollamaReachable: boolean;
            qwenInstalled: boolean;
          };
          configured: boolean;
          connected: boolean;
          ready: boolean;
          installedModels: string[];
          stageFailed: string | null;
          failureReason: string | null;
        }>('/providers/ollama/test-bridge', token, {
          method: 'POST',
          body: JSON.stringify({
            ...(urlToTest ? { baseUrl: urlToTest } : {}),
            model: ollamaServerModel.trim() || 'qwen2.5:0.5b',
            ...(cleanToken ? { bridgeToken: cleanToken } : {}),
          }),
        }).catch(() => null),
        ARTEXLocalOllama.probeBrowserBridgeDiagnostics().catch(() => null),
      ]);

      const chosen =
        serverDiag?.ready || serverDiag?.connected
          ? { ...serverDiag, source: urlToTest ? 'configured-server' : 'server' }
          : browserDiag && (browserDiag.ready || browserDiag.steps.bridgeReachable)
            ? { ...browserDiag, source: browserDiag.source }
            : serverDiag
              ? { ...serverDiag, source: urlToTest ? 'configured-server' : 'server' }
              : browserDiag
                ? { ...browserDiag, source: browserDiag.source }
                : null;

      if (chosen) {
        setOllamaDiagnostics(chosen);
        if (chosen.ready) {
          setOllamaSetupNotice(`Bridge verified (${chosen.baseUrl}) — qwen2.5:0.5b ready.`);
        } else {
          setOllamaSetupNotice(chosen.failureReason || 'Bridge check finished with incomplete checks.');
        }
      }
      await handleRefreshProviders();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setTestingOllamaBridge(false);
    }
  };

  const handlePullOllamaModel = async (modelName: string, source?: string) => {
    setPullingOllama(true);
    setError(null);
    setOllamaSetupNotice(null);
    try {
      if (source === 'browser-bridge') {
        await ARTEXLocalOllama.pullModel(modelName);
      } else {
        await apiRequest<{ success: boolean }>('/providers/ollama/pull', token, {
          method: 'POST',
          body: JSON.stringify({ model: modelName }),
        });
      }
      setOllamaSetupNotice(`Pulled ${modelName} successfully.`);
      await handleRunBridgeTest();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPullingOllama(false);
    }
  };

  const handleSaveOllamaServerConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOllamaSetup(true);
    setError(null);
    setOllamaSetupNotice(null);
    try {
      const targetModel = ollamaServerModel.trim() || 'qwen2.5:0.5b';
      const trimmedToken = ollamaBridgeToken.trim();
      if (trimmedToken) {
        ARTEXLocalOllama.setToken(trimmedToken);
      }
      ARTEXLocalOllama.setPreferredModel(targetModel);

      const saved = await apiRequest<{
        customBaseUrl?: string;
        model?: string;
        hasBridgeToken?: boolean;
        bridgeTokenPreview?: string;
        diagnostics?: {
          baseUrl: string;
          steps: {
            tokenSaved: boolean;
            bridgeReachable: boolean;
            authenticationSuccessful: boolean;
            ollamaReachable: boolean;
            qwenInstalled: boolean;
          };
          configured: boolean;
          connected: boolean;
          ready: boolean;
          installedModels: string[];
          stageFailed: string | null;
          failureReason: string | null;
        };
      }>('/providers/ollama/config', token, {
        method: 'PUT',
        body: JSON.stringify({
          baseUrl: ollamaServerUrl.trim(),
          model: targetModel,
          ...(trimmedToken ? { bridgeToken: trimmedToken } : {}),
        }),
      });

      setServerHasBridgeToken(Boolean(saved?.hasBridgeToken));
      setServerBridgeTokenPreview(saved?.bridgeTokenPreview || '');
      await handleRunBridgeTest(trimmedToken, ollamaServerUrl.trim());
      notifyWorkspaceUpdated('admin');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingOllamaSetup(false);
    }
  };

  const handleSaveBridgeToken = async () => {
    setError(null);
    setOllamaSetupNotice(null);
    const trimmed = ollamaBridgeToken.trim();
    if (!trimmed) {
      setError('Paste the 64-character local bridge token from ~/.artex-ollama/access.token first.');
      return;
    }
    setSavingOllamaSetup(true);
    try {
      ARTEXLocalOllama.setToken(trimmed);
      ARTEXLocalOllama.setPreferredModel(ollamaServerModel.trim() || 'qwen2.5:0.5b');
      const saved = await apiRequest<{
        hasBridgeToken?: boolean;
        bridgeTokenPreview?: string;
      }>('/providers/ollama/config', token, {
        method: 'PUT',
        body: JSON.stringify({
          baseUrl: ollamaServerUrl.trim(),
          model: ollamaServerModel.trim() || 'qwen2.5:0.5b',
          bridgeToken: trimmed,
        }),
      });
      setServerHasBridgeToken(Boolean(saved?.hasBridgeToken));
      setServerBridgeTokenPreview(saved?.bridgeTokenPreview || '');
      await handleRunBridgeTest(trimmed, ollamaServerUrl.trim());
      notifyWorkspaceUpdated('admin');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingOllamaSetup(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [token]);

  useEffect(() => {
    return subscribeWorkspaceUpdated(() => {
      void loadAll();
    });
  }, [token]);

  const handleSaveBrandVoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBrandVoice(true);
    setBrandVoiceNotice(null);
    setError(null);
    try {
      const res = await apiRequest<{ brandVoice: string }>('/admin/brand-voice', token, {
        method: 'PATCH',
        body: JSON.stringify({ brandVoice }),
      });
      setBrandVoice(res.brandVoice);
      setBrandVoiceNotice(t.brandVoiceSaved);
      notifyWorkspaceUpdated('admin');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingBrandVoice(false);
    }
  };

  const handleManualSyncSnapshot = async () => {
    setSyncingManual(true);
    setBackupNotice(null);
    setError(null);
    setSyncStatus((prev) => ({ ...prev, state: 'syncing', error: null }));
    try {
      const result = await hydrateAndSyncWorkspace({
        token,
        userId,
        forceCloudPull: true,
      });
      if (result.cloudActive) {
        await recordCloudBackupSnapshot('manual-backup');
      }
      setSyncStatus({
        state: result.cloudActive ? 'synced' : 'disconnected',
        lastSyncedAt: result.syncedAt,
        error: null,
        counts: result.counts,
      });
      if (result.restoredCount > 0) {
        notifyWorkspaceUpdated('all');
        setBackupNotice(`${t.restoredNotice} (+${result.restoredCount})`);
      } else {
        setBackupNotice(t.syncedLabel);
      }
      await loadAll();
    } catch (err) {
      const msg = (err as Error).message || 'Sync failed';
      setSyncStatus((prev) => ({ ...prev, state: 'error', error: msg }));
      setError(msg);
    } finally {
      setSyncingManual(false);
    }
  };

  const handleDownloadBackup = async () => {
    setExportingBackup(true);
    setError(null);
    setBackupNotice(null);
    try {
      const bundle = await exportServerWorkspace(token);
      triggerFileDownload(
        `artex-workspace-backup-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(bundle, null, 2),
        'application/json'
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setExportingBackup(false);
    }
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoringBackup(true);
    setError(null);
    setBackupNotice(null);
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as WorkspaceBackupBundle;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.agents)) {
        throw new Error('Invalid ARTEX backup JSON format.');
      }
      const res = await restoreServerWorkspace(token, parsed);
      const totalRestored =
        res.restored.agents +
        res.restored.memories +
        res.restored.workflows +
        res.restored.tasks +
        res.restored.conversations +
        res.restored.messages +
        res.restored.documents +
        (res.restored.engagements ?? 0) +
        (res.restored.findings ?? 0) +
        (res.restored.invoices ?? 0) +
        (res.restored.subscriptions ?? 0) +
        (res.restored.contracts ?? 0) +
        (res.restored.scheduledJobs ?? 0) +
        (res.restored.nativeHubRecords ?? 0);
      notifyWorkspaceUpdated('all');
      setBackupNotice(`${t.restoredNotice} (+${totalRestored})`);
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRestoringBackup(false);
      if (restoreInputRef.current) {
        restoreInputRef.current.value = '';
      }
    }
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;
    setError(null);
    try {
      const res = await apiRequest<{ key: string }>('/api-keys', token, {
        method: 'POST',
        body: JSON.stringify({ name: newKeyName.trim() }),
      });
      setRevealedKey(res.key);
      setCopiedKey(false);
      setNewKeyName('');
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleRevokeKey = async (id: string) => {
    setError(null);
    try {
      await apiRequest(`/api-keys/${id}`, token, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleCheckout = async () => {
    setError(null);
    setBackupNotice(null);
    try {
      const currentPlan = overview?.organization.plan;
      const payload =
        currentPlan && currentPlan !== 'free' ? { plan: currentPlan } : {};
      const res = await apiRequest<{
        url?: string;
        activatedNatively?: boolean;
        plan?: string;
        amount?: number;
      }>('/billing/checkout', token, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.url && res.url.startsWith('https://')) {
        setCheckoutUrl(res.url);
      } else if (res.activatedNatively) {
        setCheckoutUrl(null);
        setBackupNotice(
          `Native workspace billing active on ${(res.plan || 'core-essential').toUpperCase()}${
            typeof res.amount === 'number' && res.amount > 0 ? ` ($${res.amount}/mo)` : ''
          }.`
        );
        notifyWorkspaceUpdated('plan');
        notifyWorkspaceUpdated('business');
        await loadAll();
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const exportUsage = (format: 'csv' | 'json') => {
    if (format === 'json') {
      triggerFileDownload(
        `artex-usage-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(usage, null, 2),
        'application/json'
      );
      return;
    }
    const headers = [
      'provider',
      'model',
      'requests',
      'input_characters',
      'output_characters',
      'estimated_tokens',
    ];
    const lines = [
      headers.join(','),
      ...usage.map((u) => {
        const estIn = u.estimated_input_tokens ?? Math.ceil((u.input_characters || 0) / 4);
        const estOut = u.estimated_output_tokens ?? Math.ceil((u.output_characters || 0) / 4);
        return [
          escapeCsvCell(u.provider),
          escapeCsvCell(u.model),
          u.requests,
          u.input_characters,
          u.output_characters,
          estIn + estOut,
        ].join(',');
      }),
    ];
    triggerFileDownload(
      `artex-usage-${new Date().toISOString().slice(0, 10)}.csv`,
      lines.join('\n'),
      'text/csv;charset=utf-8'
    );
  };

  const exportAudit = (format: 'csv' | 'json') => {
    if (format === 'json') {
      triggerFileDownload(
        `artex-audit-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(auditLogs, null, 2),
        'application/json'
      );
      return;
    }
    const headers = ['action', 'details', 'created_at'];
    const lines = [
      headers.join(','),
      ...auditLogs.map((a) =>
        [escapeCsvCell(a.action), escapeCsvCell(a.details), escapeCsvCell(a.created_at)].join(',')
      ),
    ];
    triggerFileDownload(
      `artex-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      lines.join('\n'),
      'text/csv;charset=utf-8'
    );
  };

  const handleCopyKey = async () => {
    if (!revealedKey) return;
    try {
      await navigator.clipboard.writeText(revealedKey);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      // Ignore clipboard denial inside sandboxed iframes
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text)]">{t.title}</h1>
          <p className="text-sm text-[var(--accent-3)] mt-1">{t.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCheckout}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[var(--accent-1)] hover:text-[#141417] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.billingBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg border border-white/15 bg-[var(--surface)] text-xs font-medium text-[var(--text)] hover:border-[var(--accent-1)] hover:text-[var(--accent-1)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.refreshBtn}</span>
          </button>
        </div>
      </div>

      {checkoutUrl && (
        <div className="rounded-lg border border-[var(--accent-1)]/40 bg-[var(--accent-1)]/10 p-4 flex items-center justify-between gap-4 text-xs">
          <span className="text-[var(--text)]">{t.billingBtn}</span>
          <a
            href={checkoutUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-md bg-[var(--accent-1)] text-[#141417] font-semibold whitespace-nowrap shrink-0"
          >
            Stripe Checkout
          </a>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-[var(--accent-2)] bg-[var(--accent-2)]/20 p-3 text-xs text-[#FF80AB]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Overview KPI Strip */}
      {overview && (
        <section aria-label={t.overviewTitle}>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
            <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-4">
              <div className="text-xs text-[var(--accent-3)]">{t.orgLabel}</div>
              <div className="font-display text-base font-semibold text-[var(--text)] mt-1 truncate">
                {overview.organization.name}
              </div>
            </div>
            <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-4">
              <div className="text-xs text-[var(--accent-3)]">{t.planLabel}</div>
              <div className="font-mono-tabular text-base font-semibold text-[var(--accent-1)] mt-1 uppercase">
                {overview.organization.plan}
              </div>
            </div>
            <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-4">
              <div className="text-xs text-[var(--accent-3)]">{t.usersLabel}</div>
              <div className="font-mono-tabular text-xl font-bold text-[var(--text)] mt-1">
                {overview.users}
              </div>
            </div>
            <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-4">
              <div className="text-xs text-[var(--accent-3)]">{t.agentsLabel}</div>
              <div className="font-mono-tabular text-xl font-bold text-[var(--text)] mt-1">
                {overview.agents}
              </div>
            </div>
            <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-4">
              <div className="text-xs text-[var(--accent-3)]">{t.workflowsLabel}</div>
              <div className="font-mono-tabular text-xl font-bold text-[var(--text)] mt-1">
                {overview.workflows}
              </div>
            </div>
            <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-4">
              <div className="text-xs text-[var(--accent-3)]">{t.memoriesLabel}</div>
              <div className="font-mono-tabular text-xl font-bold text-[var(--text)] mt-1">
                {overview.memories}
              </div>
            </div>
          </div>

          {overview.tasks.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-4 rounded-xl border border-white/10 bg-[var(--surface)] px-4 py-2.5 text-xs">
              <span className="text-[var(--accent-3)] font-medium">{t.taskBreakdownLabel}:</span>
              {overview.tasks.map((item) => (
                <span key={item.status} className="inline-flex items-center gap-1.5 font-mono-tabular">
                  <span className="uppercase text-[var(--text)]/70">{item.status}</span>
                  <span className="font-semibold text-[var(--accent-1)]">{item.count}</span>
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Cloud Sync & Workspace Backup */}
      <section className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Cloud
                className={`w-4 h-4 ${
                  syncStatus.state === 'error'
                    ? 'text-[#FF80AB]'
                    : firebaseUser
                    ? 'text-[#4ADE80]'
                    : 'text-[var(--accent-1)]'
                }`}
                aria-hidden="true"
              />
              <h2 className="font-display text-base font-semibold text-[var(--text)]">
                {t.cloudSyncTitle}
              </h2>
            </div>
            <p className="text-xs text-[var(--accent-3)] max-w-2xl">{t.cloudSyncDesc}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!firebaseUser && onConnectGoogle && (
              <button
                type="button"
                onClick={onConnectGoogle}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-[var(--accent-1)] text-[#141417] text-xs font-semibold hover:bg-[var(--accent-3)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.connectGoogleBtn}</span>
              </button>
            )}

            {firebaseUser && (
              <button
                type="button"
                onClick={() => void handleManualSyncSnapshot()}
                disabled={syncingManual || syncStatus.state === 'syncing'}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-[var(--accent-1)] text-[#141417] text-xs font-semibold hover:bg-[var(--accent-3)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    syncingManual || syncStatus.state === 'syncing' ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {syncingManual || syncStatus.state === 'syncing'
                    ? t.syncingLabel
                    : t.syncNowBtn}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleDownloadBackup()}
              disabled={exportingBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-white/15 bg-[var(--bg)] text-xs font-medium text-[var(--text)] hover:border-[var(--accent-1)] hover:text-[var(--accent-1)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.exportBackupBtn}</span>
            </button>

            <input
              ref={restoreInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleImportBackupFile(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => restoreInputRef.current?.click()}
              disabled={restoringBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-white/15 bg-[var(--bg)] text-xs font-medium text-[var(--text)] hover:border-[var(--accent-1)] hover:text-[var(--accent-1)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.importBackupBtn}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[var(--bg)] px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[var(--accent-3)]">{t.connectedAsLabel}:</span>
            <span
              className={`font-mono-tabular font-semibold ${
                firebaseUser ? 'text-[#4ADE80]' : 'text-[#F59E0B]'
              }`}
            >
              {firebaseUser ? firebaseUser.email || firebaseUser.uid : t.notConnectedCloudLabel}
            </span>
          </div>

          {syncStatus.counts && (
            <div className="flex flex-wrap items-center gap-3 font-mono-tabular text-[11px] text-[var(--text)]/80">
              <span>{t.agentsLabel}: {syncStatus.counts.agents}</span>
              <span>{t.memoriesLabel}: {syncStatus.counts.memories}</span>
              <span>{t.workflowsLabel}: {syncStatus.counts.workflows}</span>
              <span>{t.tasksLabel}: {syncStatus.counts.tasks}</span>
              <span>{t.chatsLabel}: {syncStatus.counts.conversations}</span>
              <span>{t.docsLabel}: {syncStatus.counts.documents}</span>
              <span>Business: {syncStatus.counts.businessRecords ?? 0}</span>
            </div>
          )}
        </div>

        {!firebaseUser && (
          <p className="text-[11px] text-[var(--text)]/70">{t.offlineBackupHint}</p>
        )}

        {backupNotice && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-[#4ADE80]/40 bg-[#4ADE80]/10 p-2.5 text-xs text-[#E0E0E0]"
          >
            <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" aria-hidden="true" />
            <span>{backupNotice}</span>
          </div>
        )}
      </section>

      {/* Brand Voice & Organization Guidelines */}
      <section className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--text)]">
              {t.brandVoiceTitle}
            </h2>
            <p className="text-xs text-[var(--accent-3)] mt-0.5">{t.brandVoiceDesc}</p>
          </div>
        </div>

        {brandVoiceNotice && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-[var(--accent-1)]/40 bg-[var(--accent-1)]/10 p-2.5 text-xs text-[var(--text)]"
          >
            <CheckCircle2 className="w-4 h-4 text-[var(--accent-1)] shrink-0" aria-hidden="true" />
            <span>{brandVoiceNotice}</span>
          </div>
        )}

        <form onSubmit={handleSaveBrandVoice} className="space-y-3">
          <textarea
            rows={3}
            maxLength={4000}
            value={brandVoice}
            onChange={(e) => setBrandVoice(e.target.value)}
            placeholder={t.brandVoicePlaceholder}
            className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg)] border border-white/15 text-xs sm:text-sm text-[var(--text)] placeholder:text-[var(--text)]/40 focus:outline-none focus:border-[var(--accent-1)] resize-y"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingBrandVoice}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[38px] rounded-lg bg-[var(--accent-1)] text-[#141417] text-xs font-semibold hover:bg-[var(--accent-3)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{savingBrandVoice ? t.brandVoiceSavingBtn : t.brandVoiceSaveBtn}</span>
            </button>
          </div>
        </form>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Providers */}
        <section className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[var(--text)]">
              {t.providersTitle}
            </h2>
            <button
              type="button"
              onClick={() => void handleRefreshProviders()}
              disabled={refreshingProviders}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/15 bg-[var(--bg)] text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent-1)] hover:text-[var(--accent-1)] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-3 h-3 ${refreshingProviders ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Live Check</span>
            </button>
          </div>
          <div className="divide-y divide-white/10">
            {providers.map((p) => {
              const isOllama = p.provider === 'ollama';
              const statusText = isOllama
                ? getProviderLabel(p)
                : p.configured
                  ? t.configuredLabel
                  : t.notConfiguredLabel;
              const statusTone = isOllama
                ? p.ready
                  ? 'text-[#4ADE80]'
                  : p.connected || p.bridgeNeedsToken
                    ? 'text-[#FBBF24]'
                    : 'text-[var(--text)]/60'
                : p.configured
                  ? 'text-[#4ADE80]'
                  : 'text-[var(--text)]/50';
              return (
                <div key={p.provider} className="py-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div>
                      <span className="font-medium capitalize text-[var(--text)]">
                        {p.provider}
                      </span>
                      <span className="mx-2 text-[var(--text)]/30" aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-xs text-[var(--accent-3)]">
                        {p.model}
                      </span>
                      {isOllama && (
                        <span className="ml-2 text-[11px] text-[var(--text)]/60">
                          · Local · No API key
                        </span>
                      )}
                      {isOllama && p.models && p.models.length > 0 && (
                        <span className="ml-1.5 text-[11px] text-[var(--text)]/60">
                          ({p.models.join(', ')})
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {isOllama && p.connected && !p.modelInstalled && (
                        <button
                          type="button"
                          onClick={() => void handlePullOllamaModel(p.model || 'qwen2.5:0.5b', p.source)}
                          disabled={pullingOllama}
                          className="px-2.5 py-1 rounded border border-[#00B8D4]/50 bg-[#00B8D4]/10 text-[11px] font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
                        >
                          {pullingOllama ? 'Pulling...' : `Pull ${p.model}`}
                        </button>
                      )}
                      {isOllama && (
                        <button
                          type="button"
                          onClick={() => setOllamaSetupOpen((v) => !v)}
                          className="px-2.5 py-1 rounded border border-white/15 bg-[var(--bg)] text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent-1)] hover:text-[var(--accent-1)] cursor-pointer"
                        >
                          {ollamaSetupOpen ? 'Hide Setup' : p.ready ? 'Configure' : 'Connect Ollama'}
                        </button>
                      )}
                      <span className={`text-xs font-medium ${statusTone}`}>
                        {statusText}
                      </span>
                    </div>
                  </div>

                  {isOllama && (ollamaSetupOpen || p.bridgeNeedsToken) && (
                    <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-3.5 space-y-3 text-xs">
                      <form onSubmit={handleSaveOllamaServerConfig} className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] text-[#B39DDB] mb-1">
                              Active Model (Quinn / Llama)
                            </label>
                            <select
                              value={ollamaServerModel}
                              onChange={(e) => setOllamaServerModel(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[var(--text)] focus:outline-none focus:border-[#00B8D4]"
                            >
                              <option value="qwen2.5:0.5b">qwen2.5:0.5b (Quinn · Fast Local)</option>
                              <option value="llama3.2:3b">llama3.2:3b (Llama 3.2 · Balanced)</option>
                              {p.models
                                ?.filter((m) => m !== 'qwen2.5:0.5b' && m !== 'llama3.2:3b')
                                .map((m) => (
                                  <option key={m} value={m}>
                                    {m}
                                  </option>
                                ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#B39DDB] mb-1">
                              Bridge / Ollama URL (tunnel/LAN URL for Cloud Run, blank = 127.0.0.1:11434)
                            </label>
                            <input
                              type="url"
                              dir="ltr"
                              value={ollamaServerUrl}
                              onChange={(e) => setOllamaServerUrl(e.target.value)}
                              placeholder="https://your-bridge-tunnel.example.com (blank = local 127.0.0.1)"
                              className="w-full px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[var(--text)] placeholder:text-[var(--text)]/35 focus:outline-none focus:border-[#00B8D4]"
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="submit"
                            disabled={savingOllamaSetup || testingOllamaBridge}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#00B8D4] text-[#141417] text-[11px] font-semibold hover:bg-[#4DD0E1] disabled:opacity-50 cursor-pointer"
                          >
                            <Save className="w-3 h-3" />
                            <span>{savingOllamaSetup ? 'Saving...' : 'Save & Test Bridge'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={testingOllamaBridge}
                            onClick={() => void handleRunBridgeTest()}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-white/15 bg-[var(--surface)] text-[11px] text-[var(--text)] hover:border-[#00B8D4] cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${testingOllamaBridge ? 'animate-spin' : ''}`} />
                            <span>{testingOllamaBridge ? 'Testing...' : 'Test Bridge Auth'}</span>
                          </button>
                          {(p.connected || p.bridgeReachable) && (
                            <>
                              <button
                                type="button"
                                disabled={pullingOllama}
                                onClick={() => void handlePullOllamaModel('qwen2.5:0.5b', p.source)}
                                className="px-2.5 py-1.5 rounded border border-white/15 bg-[var(--surface)] text-[11px] text-[var(--text)] hover:border-[#00B8D4] cursor-pointer disabled:opacity-50"
                              >
                                Pull qwen2.5:0.5b
                              </button>
                              <button
                                type="button"
                                disabled={pullingOllama}
                                onClick={() => void handlePullOllamaModel('llama3.2:3b', p.source)}
                                className="px-2.5 py-1.5 rounded border border-white/15 bg-[var(--surface)] text-[11px] text-[var(--text)] hover:border-[#00B8D4] cursor-pointer disabled:opacity-50"
                              >
                                Pull llama3.2:3b
                              </button>
                            </>
                          )}
                        </div>
                      </form>

                      <div className="border-t border-white/10 pt-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-[#B39DDB]">
                            Bridge Token ({serverHasBridgeToken ? `Saved on server (${serverBridgeTokenPreview})` : 'Not saved on server yet'}) · Local PC Bridge (<code className="text-[var(--text)]">127.0.0.1:11435</code>)
                          </span>
                          <button
                            type="button"
                            onClick={downloadOllamaBridgeScript}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/15 bg-[var(--surface)] text-[11px] text-[#00B8D4] hover:border-[#00B8D4] cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>Download Bridge (.mjs)</span>
                          </button>
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="password"
                            dir="ltr"
                            value={ollamaBridgeToken}
                            onChange={(e) => setOllamaBridgeToken(e.target.value)}
                            placeholder={
                              serverHasBridgeToken
                                ? `Token stored securely (${serverBridgeTokenPreview}) — paste to update`
                                : 'Paste bridge token from ~/.artex-ollama/access.token'
                            }
                            className="flex-1 px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[var(--text)] placeholder:text-[var(--text)]/35 focus:outline-none focus:border-[#00B8D4]"
                          />
                          <button
                            type="button"
                            disabled={savingOllamaSetup || testingOllamaBridge}
                            onClick={() => void handleSaveBridgeToken()}
                            className="px-3 py-1.5 rounded border border-[#00B8D4]/50 bg-[#00B8D4]/15 text-[11px] font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer disabled:opacity-50"
                          >
                            Save & Verify Token
                          </button>
                        </div>
                      </div>

                      {ollamaDiagnostics && (
                        <div className="border-t border-white/10 pt-2.5 space-y-2">
                          <div className="text-[11px] font-medium text-[#B39DDB]">
                            Connection Verification ({ollamaDiagnostics.baseUrl || '127.0.0.1'})
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[11px]">
                            {[
                              { key: 'tokenSaved', label: '1. Token Saved', ok: ollamaDiagnostics.steps.tokenSaved },
                              { key: 'bridgeReachable', label: '2. Bridge Reachable', ok: ollamaDiagnostics.steps.bridgeReachable },
                              { key: 'authenticationSuccessful', label: '3. Auth Passed', ok: ollamaDiagnostics.steps.authenticationSuccessful },
                              { key: 'ollamaReachable', label: '4. Ollama Reachable', ok: ollamaDiagnostics.steps.ollamaReachable },
                              { key: 'qwenInstalled', label: '5. qwen2.5:0.5b', ok: ollamaDiagnostics.steps.qwenInstalled },
                            ].map((step) => (
                              <div
                                key={step.key}
                                className={`px-2 py-1.5 rounded border ${
                                  step.ok
                                    ? 'border-[#4ADE80]/40 bg-[#4ADE80]/10 text-[#4ADE80]'
                                    : 'border-white/10 bg-[var(--surface)] text-[var(--text)]/55'
                                }`}
                              >
                                <div className="font-mono-tabular font-semibold">
                                  {step.ok ? 'PASS' : 'FAIL'}
                                </div>
                                <div className="truncate">{step.label}</div>
                              </div>
                            ))}
                          </div>
                          {ollamaDiagnostics.failureReason && (
                            <div className="rounded border border-[#FF80AB]/40 bg-[#8A003C]/15 px-2.5 py-2 text-[11px] text-[#FF80AB]">
                              {ollamaDiagnostics.failureReason}
                            </div>
                          )}
                        </div>
                      )}

                      {ollamaSetupNotice && !ollamaDiagnostics?.failureReason && (
                        <div className="text-[11px] text-[#4ADE80]">{ollamaSetupNotice}</div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Usage Analytics */}
        <section className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[var(--text)]">
              {t.usageTitle}
            </h2>
            {usage.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => exportUsage('csv')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/15 bg-[var(--bg)] text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent-1)] hover:text-[var(--accent-1)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  <span>{t.exportCsvBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportUsage('json')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/15 bg-[var(--bg)] text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent-1)] hover:text-[var(--accent-1)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  <span>{t.exportJsonBtn}</span>
                </button>
              </div>
            )}
          </div>
          {usage.length === 0 ? (
            <p className="text-xs text-[var(--text)]/60 py-4">{t.noUsage}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead>
                  <tr className="border-b border-white/10 text-[var(--accent-3)]">
                    <th className="py-2 text-start font-medium">Provider / Model</th>
                    <th className="py-2 text-end font-medium">Requests</th>
                    <th className="py-2 text-end font-medium">Input</th>
                    <th className="py-2 text-end font-medium">Output</th>
                    <th className="py-2 text-end font-medium">{t.estTokensCol}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 font-mono-tabular">
                  {usage.map((u, idx) => {
                    const estTokens =
                      (u.estimated_input_tokens ?? Math.ceil((u.input_characters || 0) / 4)) +
                      (u.estimated_output_tokens ?? Math.ceil((u.output_characters || 0) / 4));
                    return (
                      <tr key={idx}>
                        <td className="py-2.5 text-[var(--text)]">
                          {u.provider} / {u.model}
                        </td>
                        <td className="py-2.5 text-end text-[var(--accent-1)]">{u.requests}</td>
                        <td className="py-2.5 text-end text-[var(--text)]/75">
                          {u.input_characters}
                        </td>
                        <td className="py-2.5 text-end text-[var(--text)]/75">
                          {u.output_characters}
                        </td>
                        <td className="py-2.5 text-end text-[#4ADE80]">{estTokens}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* API Keys & Audit Events */}
      {entitlements && !entitlements.unlockedFeatures.includes('api-keys-audit') ? (
        <PriceWallGate
          token={token}
          feature="api-keys-audit"
          title="Unlock API Key Management & Full Audit Export"
          subtitle="Issue tenant API keys and export security/billing audit trails. Unlock standalone ($39/mo) or upgrade to Integrations ($179/mo) / Enterprise ($229/mo)."
          entitlements={entitlements}
          onUnlocked={onUnlocked}
          onOpenFullStore={onOpenPriceWall}
        />
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-[var(--text)]">
            {t.apiKeysTitle}
          </h2>

          <form onSubmit={handleCreateKey} className="flex gap-2">
            <input
              type="text"
              required
              minLength={2}
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder={t.keyNamePlaceholder}
              className="flex-1 px-3 py-2 min-h-[40px] rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[var(--text)] placeholder:text-[var(--text)]/40 focus:outline-none focus:border-[var(--accent-1)]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-[var(--accent-1)] text-[#141417] text-xs font-semibold hover:bg-[var(--accent-3)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.createKeyBtn}</span>
            </button>
          </form>

          {revealedKey && (
            <div className="rounded-lg border border-[var(--accent-1)] bg-[var(--bg)] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 text-[#4ADE80]">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy now (shown once):</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyKey}
                  className="inline-flex items-center gap-1 text-[var(--accent-1)] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copiedKey ? (
                    <Check className="w-3 h-3" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3 h-3" aria-hidden="true" />
                  )}
                  <span>{copiedKey ? t.copiedKeyLabel : t.copyKeyBtn}</span>
                </button>
              </div>
              <code
                dir="ltr"
                className="block font-mono-tabular text-xs text-[var(--accent-1)] break-all select-all"
              >
                {revealedKey}
              </code>
            </div>
          )}

          <div className="divide-y divide-white/10">
            {apiKeys.map((k) => (
              <div
                key={k.id}
                className="py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-medium text-[var(--text)]">{k.name}</span>
                  <span className="mx-2 text-[var(--text)]/30" aria-hidden="true">·</span>
                  <span className={k.revoked_at ? 'text-[#FF80AB]' : 'text-[#4ADE80]'}>
                    {k.revoked_at ? t.revokedLabel : t.activeLabel}
                  </span>
                </div>
                {!k.revoked_at && (
                  <button
                    type="button"
                    onClick={() => handleRevokeKey(k.id)}
                    aria-label={t.revokeKeyBtn}
                    className="inline-flex items-center gap-1 text-[var(--text)]/70 hover:text-[#FF80AB] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.revokeKeyBtn}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[var(--text)]">
              {t.auditTitle}
            </h2>
            {auditLogs.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => exportAudit('csv')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/15 bg-[var(--bg)] text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent-1)] hover:text-[var(--accent-1)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  <span>{t.exportCsvBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportAudit('json')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/15 bg-[var(--bg)] text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent-1)] hover:text-[var(--accent-1)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  <span>{t.exportJsonBtn}</span>
                </button>
              </div>
            )}
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-[var(--text)]/60 py-4">{t.noAudit}</p>
          ) : (
            <div className="max-h-[300px] overflow-y-auto divide-y divide-white/10 text-xs">
              {auditLogs.map((row, idx) => (
                <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="font-mono-tabular text-[var(--accent-1)]">{row.action}</span>
                  <span className="font-mono-tabular text-[var(--text)]/55 shrink-0">
                    {new Date(row.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      )}
    </div>
  );
};

