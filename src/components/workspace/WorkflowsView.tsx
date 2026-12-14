import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, GitBranch, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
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
import { AgentRecord } from './AgentsView';

interface WorkflowStepDraft {
  agentId: string;
  title: string;
  description: string;
}

interface WorkflowRecord {
  id: string;
  name: string;
  definition: string;
  enabled: number;
  created_at: string;
}

interface WorkflowRunResponse {
  runId: string;
  status: string;
  outputs: Array<{ id: string; title: string; status: string; result: string }>;
}

interface WorkflowsViewProps {
  token: string;
  userId?: string;
  t: TranslationBundle['workflows'];
  deleteLabel: string;
}

interface WorkflowFormDraft {
  name: string;
  steps: WorkflowStepDraft[];
}

export const WorkflowsView: React.FC<WorkflowsViewProps> = ({
  token,
  userId,
  t,
  deleteLabel,
}) => {
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [name, setName] = useState(() =>
    loadUserDraft<WorkflowFormDraft>(userId, 'workflow_form', {
      name: '',
      steps: [{ agentId: '', title: '', description: '' }],
    }).name
  );
  const [steps, setSteps] = useState<WorkflowStepDraft[]>(() => {
    const saved = loadUserDraft<WorkflowFormDraft>(userId, 'workflow_form', {
      name: '',
      steps: [{ agentId: '', title: '', description: '' }],
    }).steps;
    return Array.isArray(saved) && saved.length > 0
      ? saved
      : [{ agentId: '', title: '', description: '' }];
  });
  const [runningId, setRunningId] = useState<string | null>(null);
  const [runOutput, setRunOutput] = useState<WorkflowRunResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    saveUserDraft<WorkflowFormDraft>(userId, 'workflow_form', { name, steps });
  }, [userId, name, steps]);

  const loadData = async () => {
    setError(null);
    try {
      const [wfList, agentList] = await Promise.all([
        apiRequest<WorkflowRecord[]>('/workflows', token),
        apiRequest<AgentRecord[]>('/agents', token),
      ]);
      setWorkflows(Array.isArray(wfList) ? wfList : []);
      const enabled = (Array.isArray(agentList) ? agentList : []).filter(
        (a) => a.enabled === 1
      );
      setAgents(enabled);
      if (enabled.length > 0) {
        setSteps((prev) =>
          prev.map((step) =>
            step.agentId && enabled.some((a) => a.id === step.agentId)
              ? step
              : { ...step, agentId: enabled[0].id }
          )
        );
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    loadData();
  }, [token]);

  useEffect(() => {
    const unsubUpdated = subscribeWorkspaceUpdated((scope) => {
      if (scope === 'workflows' || scope === 'agents' || scope === 'all') {
        void loadData();
      }
    });

    const unsubAction = subscribeWorkspaceAction((action) => {
      if (action.type === 'fill_form' && action.target === 'workflow') {
        const f = action.fields || {};
        setNotice(null);
        if (typeof f.name === 'string') setName(f.name);
        if (typeof f.title === 'string' || typeof f.description === 'string') {
          setSteps((prev) => [
            {
              agentId: prev[0]?.agentId || agents[0]?.id || '',
              title: typeof f.title === 'string' ? f.title : prev[0]?.title || '',
              description:
                typeof f.description === 'string'
                  ? f.description
                  : prev[0]?.description || '',
            },
            ...prev.slice(1),
          ]);
        }
      }
    });

    return () => {
      unsubUpdated();
      unsubAction();
    };
  }, [token, agents]);

  const handleAddStep = () => {
    setSteps((prev) => [
      ...prev,
      { agentId: agents[0]?.id || '', title: '', description: '' },
    ]);
  };

  const handleRemoveStep = (idx: number) => {
    if (steps.length <= 1) return;
    setSteps((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/workflows', token, {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          steps: steps.map((s) => ({
            type: 'agent_task',
            agentId: s.agentId,
            title: s.title.trim(),
            description: s.description.trim(),
          })),
        }),
      });
      setName('');
      setSteps([{ agentId: agents[0]?.id || '', title: '', description: '' }]);
      setNotice(t.savedNotice);
      await loadData();
      notifyWorkspaceUpdated('workflows');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRun = async (id: string) => {
    setRunningId(id);
    setError(null);
    try {
      const res = await apiRequest<WorkflowRunResponse>(`/workflows/${id}/run`, token, {
        method: 'POST',
      });
      setRunOutput(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunningId(null);
    }
  };

  const handleDeleteWorkflow = async (id: string) => {
    setRunningId(id);
    setError(null);
    try {
      await apiRequest(`/workflows/${id}`, token, { method: 'DELETE' });
      markLocalMirrorDeleted(userId, 'workflows', id);
      await loadData();
      notifyWorkspaceUpdated('workflows');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunningId(null);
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
          onClick={loadData}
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
          onSubmit={handleCreate}
          className="lg:col-span-6 bg-[#232327] border border-white/10 rounded-xl p-6 space-y-5"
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

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#B39DDB]">{t.stepsLabel}</span>
              <button
                type="button"
                onClick={handleAddStep}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00B8D4] hover:text-[#B39DDB] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.addStepBtn}</span>
              </button>
            </div>

            {steps.map((step, index) => (
              <div
                key={index}
                className="bg-[#1A1A1D] border border-white/10 rounded-lg p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-xs text-[#00B8D4]">
                    {String(index + 1).padStart(2, '0')}.
                  </span>
                  {steps.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveStep(index)}
                      aria-label={t.removeStepBtn}
                      className="text-xs text-[#E0E0E0]/60 hover:text-[#FF80AB] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <select
                  required
                  value={step.agentId}
                  onChange={(e) =>
                    setSteps((prev) =>
                      prev.map((s, i) =>
                        i === index ? { ...s, agentId: e.target.value } : s
                      )
                    )
                  }
                  className="w-full px-3 py-2 min-h-[38px] rounded-lg bg-[#232327] border border-white/15 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
                >
                  {agents.length === 0 ? (
                    <option value="">--</option>
                  ) : (
                    agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.model})
                      </option>
                    ))
                  )}
                </select>

                <input
                  type="text"
                  required
                  minLength={2}
                  value={step.title}
                  onChange={(e) =>
                    setSteps((prev) =>
                      prev.map((s, i) =>
                        i === index ? { ...s, title: e.target.value } : s
                      )
                    )
                  }
                  placeholder={t.stepTitlePlaceholder}
                  className="w-full px-3 py-2 min-h-[38px] rounded-lg bg-[#232327] border border-white/15 text-xs text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4]"
                />

                <textarea
                  rows={2}
                  required
                  minLength={3}
                  value={step.description}
                  onChange={(e) =>
                    setSteps((prev) =>
                      prev.map((s, i) =>
                        i === index ? { ...s, description: e.target.value } : s
                      )
                    )
                  }
                  placeholder={t.stepDescPlaceholder}
                  className="w-full px-3 py-2 rounded-lg bg-[#232327] border border-white/15 text-xs text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4] resize-y"
                />
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={submitting || agents.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg bg-[#8A003C] text-white text-sm font-medium hover:bg-[#00B8D4] hover:text-[#1A1A1D] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <GitBranch className="w-4 h-4" aria-hidden="true" />
            <span>{t.createBtn}</span>
          </button>
        </form>

        <div className="lg:col-span-6 space-y-4">
          {workflows.length === 0 ? (
            <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-8 text-center text-sm text-[var(--text)]/65">
              {t.emptyState}
            </div>
          ) : (
            workflows.map((wf) => {
              let parsed: Array<{ title: string }> = [];
              try {
                const raw = JSON.parse(wf.definition);
                if (Array.isArray(raw)) parsed = raw;
              } catch {
                parsed = [];
              }
              return (
                <article
                  key={wf.id}
                  className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[var(--accent-3)]">
                      <span className="font-mono-tabular text-[var(--accent-1)]">
                        {parsed.length} {t.stepsCount}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-[var(--text)]/55">
                        {new Date(wf.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <h2 className="font-display text-lg font-semibold text-[var(--text)] mt-1 truncate">
                      {wf.name}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={runningId === wf.id}
                      onClick={() => handleRun(wf.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] rounded-lg bg-[var(--accent-1)] text-[#141417] text-xs font-semibold hover:bg-[var(--accent-3)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{runningId === wf.id ? t.runningBtn : t.runBtn}</span>
                    </button>

                    <button
                      type="button"
                      disabled={runningId === wf.id}
                      onClick={() => handleDeleteWorkflow(wf.id)}
                      aria-label={deleteLabel}
                      title={deleteLabel}
                      className="inline-flex items-center justify-center p-2 min-h-[38px] rounded-lg border border-white/10 bg-[var(--bg)] text-[var(--text)]/70 hover:border-[#FF80AB] hover:text-[#FF80AB] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })
          )}

          {runOutput && (
            <section className="bg-[#232327] border border-[#00B8D4]/40 rounded-xl p-5 space-y-3">
              <h2 className="font-display text-base font-semibold text-[#00B8D4]">
                {t.lastRunTitle}
              </h2>
              <div className="space-y-3">
                {runOutput.outputs.map((stepOut) => (
                  <div
                    key={stepOut.id}
                    className="bg-[#1A1A1D] border border-white/10 rounded-lg p-3.5 space-y-1"
                  >
                    <div className="text-xs font-semibold text-[#B39DDB]">
                      {stepOut.title}
                    </div>
                    <div className="text-xs text-[#E0E0E0] whitespace-pre-wrap break-words leading-relaxed">
                      {stepOut.result}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
