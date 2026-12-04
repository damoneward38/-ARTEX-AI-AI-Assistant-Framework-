import React, { useEffect, useState } from 'react';
import { AlertCircle, Bot, Plus, RefreshCw } from 'lucide-react';
import { TranslationBundle } from '../../i18n/translations';
import { apiRequest } from '../../lib/api';
import { PLUGINS } from '../../shared/plugins';
import type { PluginId } from '../../shared/plugins';

export interface AgentRecord {
  id: string;
  name: string;
  role: string;
  provider: 'gemini' | 'openai' | 'anthropic' | 'ollama';
  model: string;
  plugin_ids?: PluginId[];
  enabled: number;
  created_at: string;
}

interface AgentsViewProps {
  token: string;
  t: TranslationBundle['agents'];
  onAgentsChanged?: (agents: AgentRecord[]) => void;
}

export const AgentsView: React.FC<AgentsViewProps> = ({
  token,
  t,
  onAgentsChanged,
}) => {
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [provider, setProvider] = useState<'gemini' | 'openai' | 'anthropic' | 'ollama'>('gemini');
  const [model, setModel] = useState('gemini-4-hydrogen');
  const [selectedPlugins, setSelectedPlugins] = useState<PluginId[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allPlugins = Object.values(PLUGINS);

  const loadAgents = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await apiRequest<AgentRecord[]>('/agents', token);
      const safeList = Array.isArray(list) ? list : [];
      setAgents(safeList);
      onAgentsChanged?.(safeList);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAgents();
  }, [token]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/agents', token, {
        method: 'POST',
        body: JSON.stringify({
          name,
          role,
          provider,
          model: model.trim() || 'gemini-4-hydrogen',
          pluginIds: selectedPlugins,
        }),
      });
      setName('');
      setRole('');
      setSelectedPlugins([]);
      await loadAgents();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickSeed = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/agents', token, {
        method: 'POST',
        body: JSON.stringify({
          name: 'Full-Stack Security Orchestrator',
          role: 'Analyze codebases, API surfaces, dependencies, and binary artifacts using connected TypeScript plugin gates and structured findings.',
          provider: 'gemini',
          model: 'gemini-4-hydrogen',
          pluginIds: ['codeaudit', 'api-recon', 'api-security', 'third-party-code-review'],
        }),
      });
      await loadAgents();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleEnabled = async (agent: AgentRecord) => {
    setError(null);
    try {
      await apiRequest(`/agents/${agent.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: agent.enabled === 0 }),
      });
      await loadAgents();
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
        <button
          type="button"
          onClick={loadAgents}
          className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg border border-white/15 bg-[#232327] text-xs font-medium text-[#E0E0E0] hover:border-[#00B8D4] hover:text-[#00B8D4] transition-colors whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{t.refreshBtn}</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-[#8A003C] bg-[#8A003C]/20 p-3 text-xs text-[#FF80AB]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleCreate}
          className="lg:col-span-5 bg-[#232327] border border-white/10 rounded-xl p-6 space-y-4"
        >
          <div>
            <label className="block text-xs text-[#B39DDB] mb-1.5">
              {t.nameLabel}
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.namePlaceholder}
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg bg-[#1A1A1D] border border-white/15 text-sm text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4]"
            />
          </div>

          <div>
            <label className="block text-xs text-[#B39DDB] mb-1.5">
              {t.roleLabel}
            </label>
            <textarea
              rows={3}
              required
              minLength={5}
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder={t.rolePlaceholder}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#1A1A1D] border border-white/15 text-sm text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4] resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#B39DDB] mb-1.5">
                {t.providerLabel}
              </label>
              <select
                value={provider}
                onChange={(e) => {
                  const next = e.target.value as
                    | 'gemini'
                    | 'openai'
                    | 'anthropic'
                    | 'ollama';
                  setProvider(next);
                  const defaults = {
                    gemini: 'gemini-4-hydrogen',
                    openai: 'gpt-4o-mini',
                    anthropic: 'claude-3-5-haiku-latest',
                    ollama: 'qwen2.5:0.5b',
                  };
                  setModel(defaults[next]);
                }}
                className="w-full px-3 py-2 min-h-[42px] rounded-lg bg-[#1A1A1D] border border-white/15 text-sm text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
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
                required
                dir="ltr"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={t.modelPlaceholder}
                className="w-full px-3 py-2 min-h-[42px] rounded-lg bg-[#1A1A1D] border border-white/15 text-sm text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
              />
            </div>
          </div>

          <div>
            <div className="text-xs text-[#B39DDB] mb-1.5">{t.pluginsLabel}</div>
            <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pe-1">
              {allPlugins.map((pl) => {
                const checked = selectedPlugins.includes(pl.id);
                return (
                  <label
                    key={pl.id}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#E0E0E0]'
                        : 'border-white/10 bg-[#1A1A1D] text-[#E0E0E0]/75 hover:border-white/25'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedPlugins((prev) =>
                          checked ? prev.filter((id) => id !== pl.id) : [...prev, pl.id]
                        )
                      }
                      className="accent-[#00B8D4]"
                    />
                    <span className="truncate font-mono-tabular">{pl.id}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-[#8A003C] text-white text-sm font-medium hover:bg-[#00B8D4] hover:text-[#1A1A1D] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{submitting ? t.creatingBtn : t.createBtn}</span>
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          {loading ? (
            <div className="space-y-3">
              <div className="h-24 rounded-xl bg-[#232327] border border-white/10 animate-pulse" />
              <div className="h-24 rounded-xl bg-[#232327] border border-white/10 animate-pulse" />
            </div>
          ) : agents.length === 0 ? (
            <div className="bg-[#232327] border border-white/10 rounded-xl p-8 text-center space-y-4">
              <Bot className="w-8 h-8 text-[#00B8D4] mx-auto" aria-hidden="true" />
              <p className="text-sm text-[#E0E0E0]/80 max-w-md mx-auto">
                {t.emptyState}
              </p>
              <button
                type="button"
                onClick={handleQuickSeed}
                disabled={submitting}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#00B8D4] text-[#1A1A1D] text-xs font-semibold hover:bg-[#B39DDB] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>{t.quickSeedBtn}</span>
              </button>
            </div>
          ) : (
            agents.map((agent) => {
              const isEnabled = agent.enabled === 1;
              return (
                <article
                  key={agent.id}
                  className="bg-[#232327] border border-white/10 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#B39DDB]">
                      <span className="font-mono-tabular text-[#00B8D4]">
                        {agent.provider} / {agent.model}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={isEnabled ? 'text-[#4ADE80]' : 'text-[#F59E0B]'}>
                        {isEnabled ? t.enabledLabel : t.disabledLabel}
                      </span>
                    </div>
                    <h2 className="font-display text-lg font-semibold text-[#E0E0E0]">
                      {agent.name}
                    </h2>
                    <p className="text-sm text-[#E0E0E0]/75 leading-relaxed">
                      {agent.role}
                    </p>
                    {agent.plugin_ids && agent.plugin_ids.length > 0 && (
                      <div className="text-xs font-mono-tabular text-[#00B8D4]/90 pt-1">
                        {agent.plugin_ids.join(' · ')}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleEnabled(agent)}
                    className="px-3.5 py-2 min-h-[38px] rounded-lg border border-white/15 bg-[#1A1A1D] text-xs font-medium text-[#E0E0E0] hover:border-[#00B8D4] hover:text-[#00B8D4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isEnabled ? t.toggleDisable : t.toggleEnable}
                  </button>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
