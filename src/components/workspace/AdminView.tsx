import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, CreditCard, KeyRound, RefreshCw, Trash2 } from 'lucide-react';
import { TranslationBundle } from '../../i18n/translations';
import { apiRequest } from '../../lib/api';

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
  t: TranslationBundle['admin'];
}

export const AdminView: React.FC<AdminViewProps> = ({ token, t }) => {
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [usage, setUsage] = useState<UsageRow[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKeyRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditRow[]>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    setError(null);
    try {
      const [ov, mod, usg, keys, aud] = await Promise.all([
        apiRequest<OverviewResponse>('/admin/overview', token),
        apiRequest<{ providers: ProviderStatus[] }>('/models', token),
        apiRequest<UsageRow[]>('/analytics/usage', token),
        apiRequest<ApiKeyRow[]>('/api-keys', token),
        apiRequest<AuditRow[]>('/audit', token),
      ]);
      setOverview(ov);
      setProviders(Array.isArray(mod?.providers) ? mod.providers : []);
      setUsage(Array.isArray(usg) ? usg : []);
      setApiKeys(Array.isArray(keys) ? keys : []);
      setAuditLogs(Array.isArray(aud) ? aud.slice(0, 25) : []);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    loadAll();
  }, [token]);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#E0E0E0]">{t.title}</h1>
          <p className="text-sm text-[#B39DDB] mt-1">{t.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCheckout}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#8A003C] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#1A1A1D] transition-colors whitespace-nowrap cursor-pointer"
          >
            <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.billingBtn}</span>
          </button>

          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg border border-white/15 bg-[#232327] text-xs font-medium text-[#E0E0E0] hover:border-[#00B8D4] hover:text-[#00B8D4] transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.refreshBtn}</span>
          </button>
        </div>
      </div>

      {checkoutUrl && (
        <div className="rounded-lg border border-[#00B8D4]/40 bg-[#00B8D4]/10 p-4 flex items-center justify-between gap-4 text-xs">
          <span className="text-[#E0E0E0]">{t.billingBtn}</span>
          <a
            href={checkoutUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-md bg-[#00B8D4] text-[#1A1A1D] font-semibold"
          >
            Stripe Checkout
          </a>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-[#8A003C] bg-[#8A003C]/20 p-3 text-xs text-[#FF80AB]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Overview KPI Strip */}
      {overview && (
        <section aria-label={t.overviewTitle}>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
            <div className="bg-[#232327] border border-white/10 rounded-xl p-4">
              <div className="text-xs text-[#B39DDB]">{t.orgLabel}</div>
              <div className="font-display text-base font-semibold text-[#E0E0E0] mt-1 truncate">
                {overview.organization.name}
              </div>
            </div>
            <div className="bg-[#232327] border border-white/10 rounded-xl p-4">
              <div className="text-xs text-[#B39DDB]">{t.planLabel}</div>
              <div className="font-mono-tabular text-base font-semibold text-[#00B8D4] mt-1 uppercase">
                {overview.organization.plan}
              </div>
            </div>
            <div className="bg-[#232327] border border-white/10 rounded-xl p-4">
              <div className="text-xs text-[#B39DDB]">{t.usersLabel}</div>
              <div className="font-mono-tabular text-xl font-bold text-[#E0E0E0] mt-1">
                {overview.users}
              </div>
            </div>
            <div className="bg-[#232327] border border-white/10 rounded-xl p-4">
              <div className="text-xs text-[#B39DDB]">{t.agentsLabel}</div>
              <div className="font-mono-tabular text-xl font-bold text-[#E0E0E0] mt-1">
                {overview.agents}
              </div>
            </div>
            <div className="bg-[#232327] border border-white/10 rounded-xl p-4">
              <div className="text-xs text-[#B39DDB]">{t.workflowsLabel}</div>
              <div className="font-mono-tabular text-xl font-bold text-[#E0E0E0] mt-1">
                {overview.workflows}
              </div>
            </div>
            <div className="bg-[#232327] border border-white/10 rounded-xl p-4">
              <div className="text-xs text-[#B39DDB]">{t.memoriesLabel}</div>
              <div className="font-mono-tabular text-xl font-bold text-[#E0E0E0] mt-1">
                {overview.memories}
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Providers */}
        <section className="bg-[#232327] border border-white/10 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-[#E0E0E0]">
            {t.providersTitle}
          </h2>
          <div className="divide-y divide-white/10">
            {providers.map((p) => (
              <div
                key={p.provider}
                className="py-3 flex items-center justify-between gap-4 text-sm"
              >
                <div>
                  <span className="font-medium capitalize text-[#E0E0E0]">
                    {p.provider}
                  </span>
                  <span className="mx-2 text-[#E0E0E0]/30" aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-xs text-[#B39DDB]">
                    {p.defaultModel}
                  </span>
                </div>
                <span
                  className={`text-xs font-medium ${
                    p.configured ? 'text-[#4ADE80]' : 'text-[#E0E0E0]/50'
                  }`}
                >
                  {p.configured ? t.configuredLabel : t.notConfiguredLabel}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Usage Analytics */}
        <section className="bg-[#232327] border border-white/10 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-[#E0E0E0]">
            {t.usageTitle}
          </h2>
          {usage.length === 0 ? (
            <p className="text-xs text-[#E0E0E0]/60 py-4">{t.noUsage}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead>
                  <tr className="border-b border-white/10 text-[#B39DDB]">
                    <th className="py-2 text-start font-medium">Provider / Model</th>
                    <th className="py-2 text-end font-medium">Requests</th>
                    <th className="py-2 text-end font-medium">Input</th>
                    <th className="py-2 text-end font-medium">Output</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 font-mono-tabular">
                  {usage.map((u, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 text-[#E0E0E0]">
                        {u.provider} / {u.model}
                      </td>
                      <td className="py-2.5 text-end text-[#00B8D4]">{u.requests}</td>
                      <td className="py-2.5 text-end text-[#E0E0E0]/75">
                        {u.input_characters}
                      </td>
                      <td className="py-2.5 text-end text-[#E0E0E0]/75">
                        {u.output_characters}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* API Keys & Audit Events */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#232327] border border-white/10 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-[#E0E0E0]">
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
              className="flex-1 px-3 py-2 min-h-[40px] rounded-lg bg-[#1A1A1D] border border-white/15 text-xs text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-[#00B8D4] text-[#1A1A1D] text-xs font-semibold hover:bg-[#B39DDB] transition-colors whitespace-nowrap cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.createKeyBtn}</span>
            </button>
          </form>

          {revealedKey && (
            <div className="rounded-lg border border-[#00B8D4] bg-[#1A1A1D] p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-[#4ADE80]">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy now (shown once):</span>
              </div>
              <code
                dir="ltr"
                className="block font-mono-tabular text-xs text-[#00B8D4] break-all select-all"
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
                  <span className="font-medium text-[#E0E0E0]">{k.name}</span>
                  <span className="mx-2 text-[#E0E0E0]/30" aria-hidden="true">·</span>
                  <span className={k.revoked_at ? 'text-[#FF80AB]' : 'text-[#4ADE80]'}>
                    {k.revoked_at ? t.revokedLabel : t.activeLabel}
                  </span>
                </div>
                {!k.revoked_at && (
                  <button
                    type="button"
                    onClick={() => handleRevokeKey(k.id)}
                    aria-label={t.revokeKeyBtn}
                    className="inline-flex items-center gap-1 text-[#E0E0E0]/70 hover:text-[#FF80AB] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.revokeKeyBtn}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="bg-[#232327] border border-white/10 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-[#E0E0E0]">
            {t.auditTitle}
          </h2>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-[#E0E0E0]/60 py-4">{t.noAudit}</p>
          ) : (
            <div className="max-h-[300px] overflow-y-auto divide-y divide-white/10 text-xs">
              {auditLogs.map((row, idx) => (
                <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="font-mono-tabular text-[#00B8D4]">{row.action}</span>
                  <span className="font-mono-tabular text-[#E0E0E0]/55 shrink-0">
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
