import type { WorkspaceAction } from '../shared/plugins';

export type WorkspaceRefreshScope =
  | 'all'
  | 'agents'
  | 'tasks'
  | 'memories'
  | 'workflows'
  | 'conversations'
  | 'business'
  | 'admin'
  | 'plan';

const DRAFT_PREFIX = 'artex_draft_v1';

export function loadUserDraft<T>(
  userId: string | null | undefined,
  key: string,
  fallback: T
): T {
  if (!userId || typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(`${DRAFT_PREFIX}:${userId}:${key}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveUserDraft<T>(
  userId: string | null | undefined,
  key: string,
  value: T
): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${DRAFT_PREFIX}:${userId}:${key}`,
      JSON.stringify(value)
    );
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function dispatchWorkspaceActions(actions?: WorkspaceAction[] | null): void {
  if (!Array.isArray(actions) || typeof window === 'undefined') return;
  for (const action of actions) {
    if (!action || typeof action !== 'object') continue;
    window.dispatchEvent(
      new CustomEvent<WorkspaceAction>('artix:workspace-action', {
        detail: action,
      })
    );
    if (action.type === 'refresh_data') {
      notifyWorkspaceUpdated(action.scope);
    }
  }
}

export function subscribeWorkspaceAction(
  handler: (action: WorkspaceAction) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (event: Event) => {
    const custom = event as CustomEvent<WorkspaceAction>;
    if (custom.detail) {
      handler(custom.detail);
    }
  };
  window.addEventListener('artix:workspace-action', listener);
  return () => window.removeEventListener('artix:workspace-action', listener);
}

export function notifyWorkspaceUpdated(scope: WorkspaceRefreshScope = 'all'): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ scope: WorkspaceRefreshScope }>('artix:workspace-updated', {
      detail: { scope },
    })
  );
}

export function subscribeWorkspaceUpdated(
  handler: (scope: WorkspaceRefreshScope) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (event: Event) => {
    const custom = event as CustomEvent<{ scope?: WorkspaceRefreshScope }>;
    handler(custom.detail?.scope || 'all');
  };
  window.addEventListener('artix:workspace-updated', listener);
  return () => window.removeEventListener('artix:workspace-updated', listener);
}
