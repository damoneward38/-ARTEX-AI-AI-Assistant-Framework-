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
import { notifyWorkspaceUpdated, subscribeWorkspaceUpdated } from '../../lib/workspaceBridge';
import { useFirebaseAuth } from '../FirebaseProvider';

interface OverviewResponse {
  organization: { id: string; name: string; plan: string; created_at: string };
  users: number;
  agents: number;
  tasks: Array<{ status: string; count: number }>;
  workflows: number;
  memories: number;
}

interface ProviderStatus {
  provider: string;
  configured: boolean;
  defaultModel: string;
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
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    setError(null);
    try {
      const [ov, mod, usg, keys, aud, bv] = await Promise.all([
        apiRequest<OverviewResponse>('/admin/overview', token),
        apiRequest<{ providers: ProviderStatus[] }>('/models', token),
        apiRequest<UsageRow[]>('/analytics/usage', token),
        apiRequest<ApiKeyRow[]>('/api-keys', token),
        apiRequest<AuditRow[]>('/audit', token),
        apiRequest<{ brandVoice: string }>('/admin/brand-voice', token).catch(() => ({
          brandVoice: '',
        })),
      ]);
      setOverview(ov);
      setProviders(Array.isArray(mod?.providers) ? mod.providers : []);
      setUsage(Array.isArray(usg) ? usg : []);
      setApiKeys(Array.isArray(keys) ? keys : []);
      setAuditLogs(Array.isArray(aud) ? aud.slice(0, 50) : []);
      setBrandVoice(typeof bv?.brandVoice === 'string' ? bv.brandVoice : '');
    } catch (err) {
      setError((err as Error).message);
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
        res.restored.documents;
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
    try {
      const res = await apiRequest<{ url: string }>('/billing/checkout', token, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (res.url && res.url.startsWith('https://')) {
        setCheckoutUrl(res.url);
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
          <h2 className="font-display text-base font-semibold text-[var(--text)]">
            {t.providersTitle}
          </h2>
          <div className="divide-y divide-white/10">
            {providers.map((p) => (
              <div
                key={p.provider}
                className="py-3 flex items-center justify-between gap-4 text-sm"
              >
                <div>
                  <span className="font-medium capitalize text-[var(--text)]">
                    {p.provider}
                  </span>
                  <span className="mx-2 text-[var(--text)]/30" aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-xs text-[var(--accent-3)]">
                    {p.defaultModel}
                  </span>
                </div>
                <span
                  className={`text-xs font-medium ${
                    p.configured ? 'text-[#4ADE80]' : 'text-[var(--text)]/50'
                  }`}
                >
                  {p.configured ? t.configuredLabel : t.notConfiguredLabel}
                </span>
              </div>
            ))}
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
    </div>
  );
};

