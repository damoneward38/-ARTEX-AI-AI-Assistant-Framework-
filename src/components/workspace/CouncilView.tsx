import React, { useEffect, useState } from 'react';
import { AlertCircle, Users } from 'lucide-react';
import { TranslationBundle } from '../../i18n/translations';
import { apiRequest } from '../../lib/api';
import {
  loadUserDraft,
  notifyWorkspaceUpdated,
  saveUserDraft,
  subscribeWorkspaceAction,
  subscribeWorkspaceUpdated,
} from '../../lib/workspaceBridge';
import { AgentRecord } from './AgentsView';

interface CouncilResponse {
  results: Array<{ agentId: string; agent: string; answer: string }>;
  synthesis: string;
  execution: string;
}

interface CouncilViewProps {
  token: string;
  userId?: string;
  t: TranslationBundle['council'];
}

interface CouncilDraft {
  prompt: string;
  selectedIds: string[];
}

export const CouncilView: React.FC<CouncilViewProps> = ({ token, userId, t }) => {
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    loadUserDraft<CouncilDraft>(userId, 'council_form', { prompt: '', selectedIds: [] })
      .selectedIds
  );
  const [prompt, setPrompt] = useState(() =>
    loadUserDraft<CouncilDraft>(userId, 'council_form', { prompt: '', selectedIds: [] }).prompt
  );
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<CouncilResponse | null>(() =>
    loadUserDraft<CouncilResponse | null>(userId, 'council_output', null)
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    saveUserDraft<CouncilDraft>(userId, 'council_form', { prompt, selectedIds });
  }, [userId, prompt, selectedIds]);

  useEffect(() => {
    saveUserDraft<CouncilResponse | null>(userId, 'council_output', output);
  }, [userId, output]);

  const loadAgents = () => {
    apiRequest<AgentRecord[]>('/agents', token)
      .then((list) => {
        const enabled = (Array.isArray(list) ? list : []).filter((a) => a.enabled === 1);
        setAgents(enabled);
      })
      .catch((err) => setError((err as Error).message));
  };

  useEffect(() => {
    loadAgents();
  }, [token]);

  useEffect(() => {
    const unsubUpdated = subscribeWorkspaceUpdated((scope) => {
      if (scope === 'agents' || scope === 'all') {
        loadAgents();
      }
    });

    const unsubAction = subscribeWorkspaceAction((action) => {
      if (action.type === 'fill_form' && action.target === 'council') {
        const f = action.fields || {};
        if (typeof f.prompt === 'string') setPrompt(f.prompt);
      }
    });

    return () => {
      unsubUpdated();
      unsubAction();
    };
  }, [token]);

  const toggleAgent = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length < 2 || !prompt.trim()) return;
    setRunning(true);
    setError(null);
    try {
      const res = await apiRequest<CouncilResponse>('/council/run', token, {
        method: 'POST',
        body: JSON.stringify({
          prompt: prompt.trim(),
          agentIds: selectedIds,
        }),
      });
      setOutput(res);
      notifyWorkspaceUpdated('all');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#E0E0E0]">{t.title}</h1>
          <p className="text-sm text-[#B39DDB] mt-1">{t.subtitle}</p>
        </div>
        <span className="text-xs font-mono-tabular text-[#00B8D4]">
          {t.executionBadge}
        </span>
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

      <form
        onSubmit={handleRun}
        className="bg-[#232327] border border-white/10 rounded-xl p-6 space-y-5"
      >
        <div>
          <label className="block text-xs text-[#B39DDB] mb-1.5">
            {t.promptLabel}
          </label>
          <textarea
            rows={4}
            required
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={t.promptPlaceholder}
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#1A1A1D] border border-white/15 text-sm text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4] resize-y"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-[#B39DDB]">{t.selectAgentsLabel}</span>
            <span className="font-mono-tabular text-xs text-[#00B8D4]">
              {selectedIds.length} {t.selectedCount}
            </span>
          </div>

          {agents.length < 2 ? (
            <p className="text-xs text-[#F59E0B] py-2">{t.needMoreAgents}</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {agents.map((agent) => {
                const checked = selectedIds.includes(agent.id);
                return (
                  <label
                    key={agent.id}
                    className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                      checked
                        ? 'bg-[#00B8D4]/15 border-[#00B8D4]/50 text-[#E0E0E0]'
                        : 'bg-[#1A1A1D] border-white/10 text-[#E0E0E0]/80 hover:border-white/25'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAgent(agent.id)}
                      className="mt-1 accent-[#00B8D4]"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{agent.name}</div>
                      <div className="font-mono-tabular text-[11px] text-[#B39DDB]">
                        {agent.provider} · {agent.model}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={running || selectedIds.length < 2 || !prompt.trim()}
          className="inline-flex items-center gap-2 px-6 py-2.5 min-h-[42px] rounded-lg bg-[#8A003C] text-white text-sm font-medium hover:bg-[#00B8D4] hover:text-[#1A1A1D] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Users className="w-4 h-4" aria-hidden="true" />
          <span>{running ? t.runningBtn : t.runBtn}</span>
        </button>
      </form>

      {output && (
        <div className="space-y-6">
          <section className="bg-[#232327] border border-[#00B8D4]/40 rounded-xl p-6 space-y-2">
            <h2 className="font-display text-lg font-semibold text-[#00B8D4]">
              {t.synthesisTitle}
            </h2>
            <div className="text-sm leading-relaxed text-[#E0E0E0] whitespace-pre-wrap break-words">
              {output.synthesis}
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="font-display text-base font-semibold text-[#B39DDB]">
              {t.individualTitle}
            </h2>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {output.results.map((item) => (
                <article
                  key={item.agentId}
                  className="bg-[#232327] border border-white/10 rounded-xl p-5 space-y-2"
                >
                  <h3 className="font-display text-base font-semibold text-[#E0E0E0]">
                    {item.agent}
                  </h3>
                  <div className="text-sm text-[#E0E0E0]/85 whitespace-pre-wrap break-words leading-relaxed">
                    {item.answer}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
