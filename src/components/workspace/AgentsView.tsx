import React, { useEffect, useState } from 'react';
import { AlertCircle, Bot, CheckCircle2, Pencil, Plus, RefreshCw, Save, Search, Trash2, X } from 'lucide-react';
import { TranslationBundle } from '../../i18n/translations';
import { apiRequest } from '../../lib/api';
import { markLocalMirrorDeleted } from '../../lib/cloudSync';
import {
  loadUserDraft,
  notifyWorkspaceUpdated,
  saveUserDraft,
  subscribeWorkspaceAction,
  subscribeWorkspaceUpdated,
} from '../../lib/workspaceBridge';
import { isValidPluginId, PLUGINS } from '../../shared/plugins';
import type { PluginCategory, PluginId } from '../../shared/plugins';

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
  userId?: string;
  t: TranslationBundle['agents'];
  onAgentsChanged?: (agents: AgentRecord[]) => void;
}

interface AgentFormDraft {
  name: string;
  role: string;
  provider: 'gemini' | 'openai' | 'anthropic' | 'ollama';
  model: string;
  selectedPlugins: PluginId[];
}

export const AgentsView: React.FC<AgentsViewProps> = ({
  token,
  userId,
  t,
  onAgentsChanged,
}) => {
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState(() => loadUserDraft<AgentFormDraft>(userId, 'agent_form', {
    name: '',
    role: '',
    provider: 'gemini',
    model: 'gemini-4-hydrogen',
    selectedPlugins: [],
  }).name);
  const [role, setRole] = useState(() => loadUserDraft<AgentFormDraft>(userId, 'agent_form', {
    name: '',
    role: '',
    provider: 'gemini',
    model: 'gemini-4-hydrogen',
    selectedPlugins: [],
  }).role);
  const [provider, setProvider] = useState<'gemini' | 'openai' | 'anthropic' | 'ollama'>(() =>
    loadUserDraft<AgentFormDraft>(userId, 'agent_form', {
      name: '',
      role: '',
      provider: 'gemini',
      model: 'gemini-4-hydrogen',
      selectedPlugins: [],
    }).provider
  );
  const [model, setModel] = useState(() =>
    loadUserDraft<AgentFormDraft>(userId, 'agent_form', {
      name: '',
      role: '',
      provider: 'gemini',
      model: 'gemini-4-hydrogen',
      selectedPlugins: [],
    }).model
  );
  const [selectedPlugins, setSelectedPlugins] = useState<PluginId[]>(() =>
    loadUserDraft<AgentFormDraft>(userId, 'agent_form', {
      name: '',
      role: '',
      provider: 'gemini',
      model: 'gemini-4-hydrogen',
      selectedPlugins: [],
    }).selectedPlugins
  );
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pluginSearch, setPluginSearch] = useState('');
  const [pluginCategory, setPluginCategory] = useState<'all' | PluginCategory>('all');

  const allPlugins = Object.values(PLUGINS);
  const filteredPlugins = allPlugins.filter((pl) => {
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

  useEffect(() => {
    saveUserDraft<AgentFormDraft>(userId, 'agent_form', {
      name,
      role,
      provider,
      model,
      selectedPlugins,
    });
  }, [userId, name, role, provider, model, selectedPlugins]);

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

  useEffect(() => {
    const unsubUpdated = subscribeWorkspaceUpdated((scope) => {
      if (scope === 'agents' || scope === 'all') {
        void loadAgents();
      }
    });

    const unsubAction = subscribeWorkspaceAction((action) => {
      if (action.type === 'fill_form' && action.target === 'agent') {
        const f = action.fields || {};
        setEditingId(null);
        setNotice(null);
        if (typeof f.name === 'string') setName(f.name);
        if (typeof f.role === 'string') setRole(f.role);
        if (
          f.provider === 'gemini' ||
          f.provider === 'openai' ||
          f.provider === 'anthropic' ||
          f.provider === 'ollama'
        ) {
          setProvider(f.provider);
        }
        if (typeof f.model === 'string' && f.model.trim()) setModel(f.model.trim());
        if (Array.isArray(f.pluginIds)) {
          setSelectedPlugins(
            f.pluginIds.filter((id): id is PluginId => typeof id === 'string' && isValidPluginId(id))
          );
        }
      }
    });

    return () => {
      unsubUpdated();
      unsubAction();
    };
  }, [token]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setRole('');
    setProvider('gemini');
    setModel('gemini-4-hydrogen');
    setSelectedPlugins([]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      if (editingId) {
        await apiRequest(`/agents/${editingId}`, token, {
          method: 'PATCH',
          body: JSON.stringify({
            name: name.trim(),
            role: role.trim(),
            provider,
            model: model.trim() || 'gemini-4-hydrogen',
            pluginIds: selectedPlugins,
          }),
        });
      } else {
        await apiRequest('/agents', token, {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            role: role.trim(),
            provider,
            model: model.trim() || 'gemini-4-hydrogen',
            pluginIds: selectedPlugins,
          }),
        });
      }
      resetForm();
      setNotice(t.savedNotice);
      await loadAgents();
      notifyWorkspaceUpdated('agents');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (agent: AgentRecord) => {
    setNotice(null);
    setError(null);
    setEditingId(agent.id);
    setName(agent.name);
    setRole(agent.role);
    setProvider(agent.provider);
    setModel(agent.model);
    setSelectedPlugins(Array.isArray(agent.plugin_ids) ? agent.plugin_ids : []);
  };

  const handleDelete = async (agent: AgentRecord) => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/agents/${agent.id}`, token, { method: 'DELETE' });
      markLocalMirrorDeleted(userId, 'agents', agent.id);
      if (editingId === agent.id) {
        resetForm();
      }
      await loadAgents();
      notifyWorkspaceUpdated('agents');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleQuickSeed = async () => {
    setSubmitting(true);
    setError(null);
    setNotice(null);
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
      setNotice(t.savedNotice);
      await loadAgents();
      notifyWorkspaceUpdated('agents');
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
      notifyWorkspaceUpdated('agents');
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

      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-[#00B8D4]/40 bg-[#00B8D4]/10 p-3 text-xs text-[#E0E0E0]"
        >
          <CheckCircle2 className="w-4 h-4 text-[#00B8D4] shrink-0" aria-hidden="true" />
          <span>{notice}</span>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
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
              minLength={2}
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

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs text-[#B39DDB]">
              <span>
                {t.pluginsLabel} ({selectedPlugins.length}/{allPlugins.length})
              </span>
              {selectedPlugins.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedPlugins([])}
                  className="text-[11px] text-[#00B8D4] hover:underline cursor-pointer"
                >
                  {t.clearPluginsBtn}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[140px]">
                <Search
                  className="w-3.5 h-3.5 text-[#E0E0E0]/45 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={pluginSearch}
                  onChange={(e) => setPluginSearch(e.target.value)}
                  placeholder={t.searchPluginsPlaceholder}
                  className="w-full ps-8 pe-2.5 py-1.5 rounded-lg bg-[#1A1A1D] border border-white/15 text-xs text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4]"
                />
              </div>

              <select
                aria-label={t.allCategoriesLabel}
                value={pluginCategory}
                onChange={(e) => setPluginCategory(e.target.value as 'all' | PluginCategory)}
                className="px-2.5 py-1.5 rounded-lg bg-[#1A1A1D] border border-white/15 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
              >
                <option value="all">{t.allCategoriesLabel}</option>
                <option value="recon">recon</option>
                <option value="security">security</option>
                <option value="audit">audit</option>
                <option value="reverse-engineering">reverse-engineering</option>
                <option value="automation">automation</option>
                <option value="governance">governance</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pe-1">
              {filteredPlugins.map((pl) => {
                const checked = selectedPlugins.includes(pl.id);
                return (
                  <label
                    key={pl.id}
                    title={`${pl.nameEn} — ${pl.summaryEn}`}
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

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-[#8A003C] text-white text-sm font-medium hover:bg-[#00B8D4] hover:text-[#1A1A1D] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {editingId ? (
                <Save className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Plus className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? t.creatingBtn
                  : editingId
                  ? t.saveChangesBtn
                  : t.createBtn}
              </span>
            </button>

            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[42px] rounded-lg border border-white/15 bg-[#1A1A1D] text-xs font-medium text-[#E0E0E0] hover:border-[#00B8D4] transition-colors cursor-pointer whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.cancelBtn}</span>
              </button>
            )}
          </div>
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
                  className={`bg-[#232327] border rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    editingId === agent.id ? 'border-[#00B8D4]' : 'border-white/10'
                  }`}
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

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStartEdit(agent)}
                      aria-label={t.editBtn}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-white/15 bg-[#1A1A1D] text-xs font-medium text-[#E0E0E0] hover:border-[#00B8D4] hover:text-[#00B8D4] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.editBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleEnabled(agent)}
                      className="px-3.5 py-2 min-h-[38px] rounded-lg border border-white/15 bg-[#1A1A1D] text-xs font-medium text-[#E0E0E0] hover:border-[#00B8D4] hover:text-[#00B8D4] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {isEnabled ? t.toggleDisable : t.toggleEnable}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(agent)}
                      aria-label={t.deleteBtn}
                      className="p-2 min-h-[38px] rounded-lg border border-white/15 bg-[#1A1A1D] text-[#E0E0E0]/70 hover:border-[#8A003C] hover:text-[#FF80AB] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
