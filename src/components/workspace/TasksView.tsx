import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Play, RefreshCw, Trash2, XCircle } from 'lucide-react';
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

interface TaskRecord {
  id: string;
  agent_id: string | null;
  title: string;
  description: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  result: string | null;
  error: string | null;
  created_at: string;
}

interface TasksViewProps {
  token: string;
  userId?: string;
  t: TranslationBundle['tasks'];
  deleteLabel: string;
}

interface TaskFormDraft {
  title: string;
  description: string;
  agentId: string;
}

export const TasksView: React.FC<TasksViewProps> = ({ token, userId, t, deleteLabel }) => {
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [title, setTitle] = useState(() =>
    loadUserDraft<TaskFormDraft>(userId, 'task_form', {
      title: '',
      description: '',
      agentId: '',
    }).title
  );
  const [description, setDescription] = useState(() =>
    loadUserDraft<TaskFormDraft>(userId, 'task_form', {
      title: '',
      description: '',
      agentId: '',
    }).description
  );
  const [agentId, setAgentId] = useState(() =>
    loadUserDraft<TaskFormDraft>(userId, 'task_form', {
      title: '',
      description: '',
      agentId: '',
    }).agentId
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    saveUserDraft<TaskFormDraft>(userId, 'task_form', {
      title,
      description,
      agentId,
    });
  }, [userId, title, description, agentId]);

  const loadData = async () => {
    setError(null);
    try {
      const [taskList, agentList] = await Promise.all([
        apiRequest<TaskRecord[]>('/tasks', token),
        apiRequest<AgentRecord[]>('/agents', token),
      ]);
      setTasks(Array.isArray(taskList) ? taskList : []);
      const enabledAgents = (Array.isArray(agentList) ? agentList : []).filter(
        (a) => a.enabled === 1
      );
      setAgents(enabledAgents);
      setAgentId((prev) => {
        if (prev && enabledAgents.some((a) => a.id === prev)) return prev;
        return enabledAgents[0]?.id || '';
      });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    loadData();
  }, [token]);

  useEffect(() => {
    const unsubUpdated = subscribeWorkspaceUpdated((scope) => {
      if (scope === 'tasks' || scope === 'agents' || scope === 'all') {
        void loadData();
      }
    });

    const unsubAction = subscribeWorkspaceAction((action) => {
      if (action.type === 'fill_form' && action.target === 'task') {
        const f = action.fields || {};
        setNotice(null);
        if (typeof f.title === 'string') setTitle(f.title);
        if (typeof f.description === 'string') setDescription(f.description);
        if (typeof f.agentId === 'string') setAgentId(f.agentId);
      }
    });

    return () => {
      unsubUpdated();
      unsubAction();
    };
  }, [token]);

  const handleCreate = async (runImmediately: boolean) => {
    if (!title.trim() || !description.trim()) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const created = await apiRequest<TaskRecord>('/tasks', token, {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          agentId: agentId || undefined,
        }),
      });
      if (runImmediately && created.agent_id) {
        await apiRequest(`/tasks/${created.id}/run`, token, { method: 'POST' });
      }
      setTitle('');
      setDescription('');
      setNotice(t.savedNotice);
      await loadData();
      notifyWorkspaceUpdated('tasks');
    } catch (err) {
      setError((err as Error).message);
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunTask = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await apiRequest(`/tasks/${id}/run`, token, { method: 'POST' });
      await loadData();
      notifyWorkspaceUpdated('tasks');
    } catch (err) {
      setError((err as Error).message);
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const handleRefreshTask = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      const updated = await apiRequest<TaskRecord>(`/tasks/${id}`, token);
      setTasks((prev) => prev.map((item) => (item.id === id ? updated : item)));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTask = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await apiRequest(`/tasks/${id}`, token, { method: 'DELETE' });
      markLocalMirrorDeleted(userId, 'tasks', id);
      await loadData();
      notifyWorkspaceUpdated('tasks');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const renderStatus = (status: TaskRecord['status']) => {
    const label = t.statusLabels[status] || status;
    switch (status) {
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-[#4ADE80]">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{label}</span>
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-[#FF80AB]">
            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{label}</span>
          </span>
        );
      case 'running':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-[#00B8D4]">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            <span>{label}</span>
          </span>
        );
      case 'queued':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-[#F59E0B]">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{label}</span>
          </span>
        );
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
        <div className="lg:col-span-5 bg-[var(--surface)] border border-white/10 rounded-xl p-6 space-y-4">
          <div>
            <label className="block text-xs text-[var(--accent-3)] mb-1.5">
              {t.titleLabel}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.titlePlaceholder}
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg bg-[var(--bg)] border border-white/15 text-sm text-[var(--text)] placeholder:text-[var(--text)]/40 focus:outline-none focus:border-[var(--accent-1)]"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--accent-3)] mb-1.5">
              {t.descLabel}
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.descPlaceholder}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg)] border border-white/15 text-sm text-[var(--text)] placeholder:text-[var(--text)]/40 focus:outline-none focus:border-[var(--accent-1)] resize-y"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--accent-3)] mb-1.5">
              {t.agentLabel}
            </label>
            <select
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              className="w-full px-3 py-2 min-h-[42px] rounded-lg bg-[var(--bg)] border border-white/15 text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-1)]"
            >
              {agents.length === 0 ? (
                <option value="">{t.noAgentsOption}</option>
              ) : (
                agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.model})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={submitting || !title.trim() || !description.trim() || !agentId}
              onClick={() => handleCreate(true)}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[var(--accent-1)] hover:text-[#141417] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.createAndRunBtn}</span>
            </button>

            <button
              type="button"
              disabled={submitting || !title.trim() || !description.trim()}
              onClick={() => handleCreate(false)}
              className="px-4 py-2.5 min-h-[42px] rounded-lg border border-white/15 bg-[var(--bg)] text-xs font-medium text-[var(--text)] hover:border-[var(--accent-1)] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {t.createOnlyBtn}
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-3">
          {tasks.length === 0 ? (
            <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-8 text-center text-sm text-[var(--text)]/65">
              {t.emptyState}
            </div>
          ) : (
            tasks.map((task) => (
              <article
                key={task.id}
                className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {renderStatus(task.status)}
                    <span className="text-[var(--text)]/30" aria-hidden="true">·</span>
                    <span className="font-mono-tabular text-xs text-[var(--text)]/55">
                      {new Date(task.created_at).toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {task.status === 'queued' && task.agent_id && (
                      <button
                        type="button"
                        disabled={busyId === task.id}
                        onClick={() => handleRunTask(task.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-1)] text-[#141417] text-xs font-semibold hover:bg-[var(--accent-3)] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Play className="w-3 h-3" aria-hidden="true" />
                        <span>{busyId === task.id ? t.runningBtn : t.runBtn}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busyId === task.id}
                      onClick={() => void handleRefreshTask(task.id)}
                      aria-label={t.refreshBtn}
                      title={t.refreshBtn}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/10 bg-[var(--bg)] text-xs text-[var(--text)]/70 hover:border-[#00B8D4] hover:text-[#00B8D4] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${busyId === task.id ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                    </button>

                    <button
                      type="button"
                      disabled={busyId === task.id}
                      onClick={() => handleDeleteTask(task.id)}
                      aria-label={deleteLabel}
                      title={deleteLabel}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/10 bg-[var(--bg)] text-xs text-[var(--text)]/70 hover:border-[#FF80AB] hover:text-[#FF80AB] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <h2 className="font-display text-lg font-semibold text-[#E0E0E0]">
                  {task.title}
                </h2>
                <p className="text-sm text-[#E0E0E0]/75 leading-relaxed">
                  {task.description}
                </p>

                {task.result && (
                  <div className="rounded-lg bg-[#1A1A1D] border border-white/10 p-4 space-y-1.5">
                    <div className="text-xs font-medium text-[#00B8D4]">
                      {t.resultLabel}
                    </div>
                    <div className="text-sm text-[#E0E0E0] whitespace-pre-wrap break-words leading-relaxed">
                      {task.result}
                    </div>
                  </div>
                )}

                {task.error && (
                  <div className="rounded-lg bg-[#8A003C]/20 border border-[#8A003C] p-3 text-xs text-[#FF80AB]">
                    <span className="font-semibold">{t.errorLabel}: </span>
                    {task.error}
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
