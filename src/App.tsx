import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Locale, PlanId, ThemeId, TRANSLATIONS, WorkspaceTab } from './i18n/translations';
import { AuthLanding, AuthUser } from './components/AuthLanding';
import { WorkspaceSidebar } from './components/WorkspaceSidebar';
import { Spectacle3D } from './components/Spectacle3D';
import { PricingSection } from './components/PricingSection';
import { LiveWorkView } from './components/workspace/LiveWorkView';
import { ChatView } from './components/workspace/ChatView';
import { AgentsView } from './components/workspace/AgentsView';
import { TasksView } from './components/workspace/TasksView';
import { CouncilView } from './components/workspace/CouncilView';
import { MemoryView } from './components/workspace/MemoryView';
import { WorkflowsView } from './components/workspace/WorkflowsView';
import { BusinessHubView } from './components/workspace/BusinessHubView';
import { AdminView } from './components/workspace/AdminView';
import {
  FirebaseProvider,
  useFirebaseAuth,
  WorkspaceErrorBoundary,
} from './components/FirebaseProvider';
import { apiRequest } from './lib/api';
import {
  hydrateAndSyncWorkspace,
  loadLocalBackupMirror,
  recordCloudBackupSnapshot,
  resetCloudSyncCache,
  restoreServerWorkspace,
} from './lib/cloudSync';
import { useVoiceControls } from './lib/useVoiceControls';
import {
  loadUserDraft,
  notifyWorkspaceUpdated,
  saveUserDraft,
  subscribeWorkspaceAction,
  subscribeWorkspaceUpdated,
} from './lib/workspaceBridge';

const VALID_TABS = new Set<WorkspaceTab>([
  'work',
  'chat',
  'agents',
  'tasks',
  'council',
  'memory',
  'workflows',
  'business',
  'pricing',
  'admin',
  'spectacle',
]);

function AppContent() {
  // Primary language: English ('en'); Alternate second language: Hebrew ('he', ספקצ'ר)
  const [locale, setLocale] = useState<Locale>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('artex_locale_v1');
      if (saved === 'en' || saved === 'he') return saved;
    }
    return 'en';
  });
  const [theme, setTheme] = useState<ThemeId>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('artex_theme_v1');
      if (saved === 'dark-breeze' || saved === 'gold-port' || saved === 'neon-shade') {
        return saved;
      }
    }
    return 'dark-breeze';
  });
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [restoringSession, setRestoringSession] = useState(true);
  const [currentPlan, setCurrentPlan] = useState<PlanId>('core-essential');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('work');
  const [voiceTargetTab, setVoiceTargetTab] = useState<'work' | 'chat'>('work');

  const {
    authReady,
    firebaseUser,
    setSyncStatus,
    signInWithGoogle,
    signOutFirebase,
  } = useFirebaseAuth();

  const voice = useVoiceControls({ token: token || '', locale });
  const t = TRANSLATIONS[locale];

  const syncInFlightRef = useRef(false);
  const queuedForcePullRef = useRef(false);
  const localMirrorAttemptedRef = useRef<Set<string>>(new Set());
  const debounceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = t.dir;
    try {
      window.localStorage.setItem('artex_locale_v1', locale);
    } catch {
      // Ignore storage failures
    }
  }, [locale, t.dir]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('artex_theme_v1', theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  const runWorkspaceSync = useCallback(
    async (
      activeToken: string,
      activeUserId: string,
      options: { forceCloudPull?: boolean; saveSnapshot?: boolean } = {}
    ) => {
      if (syncInFlightRef.current) {
        if (options.forceCloudPull) queuedForcePullRef.current = true;
        return;
      }
      syncInFlightRef.current = true;
      setSyncStatus((prev) => ({ ...prev, state: 'syncing', error: null }));

      try {
        let result = await hydrateAndSyncWorkspace({
          token: activeToken,
          userId: activeUserId,
          forceCloudPull: options.forceCloudPull,
        });

        const totalItems =
          result.counts.agents +
          result.counts.memories +
          result.counts.workflows +
          result.counts.tasks +
          result.counts.conversations +
          result.counts.documents;

        // If container SQLite came up empty and Cloud Sync is not linked yet, recover from browser mirror if present
        if (
          !result.cloudActive &&
          totalItems === 0 &&
          !localMirrorAttemptedRef.current.has(activeUserId)
        ) {
          localMirrorAttemptedRef.current.add(activeUserId);
          const mirror = loadLocalBackupMirror(activeUserId);
          if (
            mirror &&
            mirror.agents.length +
              mirror.memories.length +
              mirror.workflows.length +
              mirror.tasks.length +
              mirror.conversations.length +
              mirror.documents.length >
              0
          ) {
            const restored = await restoreServerWorkspace(activeToken, mirror);
            const recoveredCount =
              restored.restored.agents +
              restored.restored.memories +
              restored.restored.workflows +
              restored.restored.tasks +
              restored.restored.conversations +
              restored.restored.messages +
              restored.restored.documents;
            if (recoveredCount > 0) {
              result = await hydrateAndSyncWorkspace({
                token: activeToken,
                userId: activeUserId,
              });
              result.restoredCount = recoveredCount;
            }
          }
        }

        if (options.saveSnapshot && result.cloudActive) {
          await recordCloudBackupSnapshot('manual-sync');
        }

        setSyncStatus({
          state: result.cloudActive ? 'synced' : 'disconnected',
          lastSyncedAt: result.syncedAt,
          error: null,
          counts: result.counts,
        });

        if (result.restoredCount > 0) {
          notifyWorkspaceUpdated('all');
        }
      } catch (err) {
        const msg = (err as Error).message || 'Cloud sync failed';
        setSyncStatus((prev) => ({ ...prev, state: 'error', error: msg }));
      } finally {
        syncInFlightRef.current = false;
        if (queuedForcePullRef.current) {
          queuedForcePullRef.current = false;
          void runWorkspaceSync(activeToken, activeUserId, { forceCloudPull: true });
        }
      }
    },
    [setSyncStatus]
  );

  const applyAuthenticatedState = (
    nextToken: string,
    nextUser: AuthUser,
    selectedPlan: PlanId,
    restoreTab = false
  ) => {
    setToken(nextToken);
    setUser(nextUser);
    setCurrentPlan(selectedPlan);

    if (restoreTab) {
      const savedTab = loadUserDraft<string>(nextUser.id, 'activeTab', 'work');
      if (VALID_TABS.has(savedTab as WorkspaceTab)) {
        setActiveTab(savedTab as WorkspaceTab);
      } else {
        setActiveTab('work');
      }
    } else {
      const savedTab = loadUserDraft<string>(nextUser.id, 'activeTab', 'work');
      setActiveTab(
        VALID_TABS.has(savedTab as WorkspaceTab) ? (savedTab as WorkspaceTab) : 'work'
      );
    }

    apiRequest<{ organization: { plan: PlanId } }>('/admin/overview', nextToken)
      .then((data) => {
        if (data?.organization?.plan) {
          setCurrentPlan(data.organization.plan);
        }
      })
      .catch(() => {
        // Non-owner members may not access admin overview; keep fallback state
      });
  };

  useEffect(() => {
    let active = true;
    apiRequest<{
      token: string;
      user: AuthUser;
      organization: { id: string; name: string; plan: PlanId } | null;
    }>('/auth/me', null)
      .then((data) => {
        if (!active || !data?.token || !data?.user) return;
        const plan = (data.organization?.plan || 'core-essential') as PlanId;
        applyAuthenticatedState(data.token, data.user, plan, true);
      })
      .catch(() => {
        // Not signed in or session cookie expired; fall through cleanly to login
      })
      .finally(() => {
        if (active) setRestoringSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Auto-hydrate from Firestore once both SQLite session and Firebase Auth state are ready
  useEffect(() => {
    if (!authReady || !token || !user?.id) return;
    void runWorkspaceSync(token, user.id, { forceCloudPull: true });
  }, [authReady, firebaseUser?.uid, token, user?.id, runWorkspaceSync]);

  useEffect(() => {
    const handleAuthExpired = () => {
      setToken(null);
      setUser(null);
    };
    window.addEventListener('artix:auth-expired', handleAuthExpired);
    return () => window.removeEventListener('artix:auth-expired', handleAuthExpired);
  }, []);

  useEffect(() => {
    if (user?.id) {
      saveUserDraft(user.id, 'activeTab', activeTab);
    }
  }, [user?.id, activeTab]);

  useEffect(() => {
    const unsubAction = subscribeWorkspaceAction((action) => {
      if (action.type === 'navigate' && VALID_TABS.has(action.tab)) {
        setActiveTab(action.tab);
      } else if (action.type === 'open_conversation') {
        setActiveTab(action.target === 'work' ? 'work' : 'chat');
      }
    });

    const unsubUpdated = subscribeWorkspaceUpdated((scope) => {
      if ((scope === 'plan' || scope === 'all') && token) {
        apiRequest<{ organization: { plan: PlanId } }>('/admin/overview', token)
          .then((data) => {
            if (data?.organization?.plan) {
              setCurrentPlan(data.organization.plan);
            }
          })
          .catch(() => {});
      }

      if (token && user?.id) {
        if (debounceTimerRef.current !== null) {
          window.clearTimeout(debounceTimerRef.current);
        }
        debounceTimerRef.current = window.setTimeout(() => {
          debounceTimerRef.current = null;
          void runWorkspaceSync(token, user.id);
        }, 1800);
      }
    });

    return () => {
      unsubAction();
      unsubUpdated();
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [token, user?.id, runWorkspaceSync]);

  useEffect(() => {
    if (activeTab === 'work' || activeTab === 'chat') {
      setVoiceTargetTab(activeTab);
    }
  }, [activeTab]);

  useEffect(() => {
    if (!token) {
      voice.stopContinuous();
      voice.stopRecording({ skipTranscribe: true });
      voice.stopSpeaking();
    }
  }, [token, voice.stopContinuous, voice.stopRecording, voice.stopSpeaking]);

  const handleAuthenticated = (
    nextToken: string,
    nextUser: AuthUser,
    selectedPlan: PlanId
  ) => {
    applyAuthenticatedState(nextToken, nextUser, selectedPlan, true);
  };

  const handleTriggerManualSync = () => {
    if (!token || !user?.id) return;
    void runWorkspaceSync(token, user.id, { forceCloudPull: true, saveSnapshot: true });
  };

  const handleConnectGoogle = async () => {
    if (!token || !user?.id) return;
    try {
      await signInWithGoogle();
      resetCloudSyncCache();
      await runWorkspaceSync(token, user.id, { forceCloudPull: true });
    } catch (err) {
      const msg = (err as Error).message || 'Google sign-in failed';
      if (!msg.includes('popup-closed-by-user')) {
        setSyncStatus((prev) => ({ ...prev, state: 'error', error: msg }));
      }
    }
  };

  const handleSignOut = () => {
    voice.stopContinuous();
    voice.stopRecording({ skipTranscribe: true });
    voice.stopSpeaking();
    apiRequest('/auth/logout', token, { method: 'POST' }).catch(() => {});
    signOutFirebase().catch(() => {});
    resetCloudSyncCache();
    setToken(null);
    setUser(null);
    setActiveTab('work');
  };

  if (restoringSession) {
    return (
      <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex items-center justify-center">
        <div className="text-sm font-display tracking-widest text-[var(--accent-1)] animate-pulse">
          {t.brand}
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return (
      <AuthLanding
        locale={locale}
        onToggleLocale={setLocale}
        theme={theme}
        onChangeTheme={setTheme}
        t={t}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] lg:grid lg:grid-cols-[250px_1fr]">
      <WorkspaceSidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        locale={locale}
        onToggleLocale={setLocale}
        theme={theme}
        onChangeTheme={setTheme}
        t={t}
        user={user}
        onSignOut={handleSignOut}
        onTriggerSync={handleTriggerManualSync}
        onConnectGoogle={() => void handleConnectGoogle()}
      />

      <main
        className={activeTab === 'work' ? 'min-w-0' : 'hidden'}
        aria-hidden={activeTab !== 'work'}
      >
        <LiveWorkView
          token={token}
          userId={user.id}
          locale={locale}
          t={t.work}
          voiceT={t.voice}
          templates={t.templates}
          deleteLabel={t.common.deleteBtn}
          voice={voice}
          isVoiceTarget={voiceTargetTab === 'work'}
          isActive={activeTab === 'work'}
        />
      </main>

      <main
        className={activeTab !== 'work' ? 'min-w-0 px-5 sm:px-8 lg:px-10 py-8' : 'hidden'}
        aria-hidden={activeTab === 'work'}
      >
        <div className="max-w-[1160px] mx-auto">
          <div className={activeTab === 'chat' ? '' : 'hidden'}>
            <ChatView
              token={token}
              userId={user.id}
              locale={locale}
              t={t.chat}
              voiceT={t.voice}
              templates={t.templates}
              deleteLabel={t.common.deleteBtn}
              voice={voice}
              isVoiceTarget={voiceTargetTab === 'chat'}
              isActive={activeTab === 'chat'}
            />
          </div>

          <div className={activeTab === 'agents' ? '' : 'hidden'}>
            <AgentsView token={token} userId={user.id} t={t.agents} />
          </div>

          <div className={activeTab === 'tasks' ? '' : 'hidden'}>
            <TasksView
              token={token}
              userId={user.id}
              t={t.tasks}
              deleteLabel={t.common.deleteBtn}
            />
          </div>

          <div className={activeTab === 'council' ? '' : 'hidden'}>
            <CouncilView token={token} userId={user.id} t={t.council} />
          </div>

          <div className={activeTab === 'memory' ? '' : 'hidden'}>
            <MemoryView token={token} userId={user.id} t={t.memory} />
          </div>

          <div className={activeTab === 'workflows' ? '' : 'hidden'}>
            <WorkflowsView
              token={token}
              userId={user.id}
              t={t.workflows}
              deleteLabel={t.common.deleteBtn}
            />
          </div>

          <div className={activeTab === 'business' ? '' : 'hidden'}>
            <BusinessHubView
              token={token}
              userId={user.id}
              locale={locale}
              onNavigateTab={setActiveTab}
            />
          </div>

          <div className={activeTab === 'pricing' ? '' : 'hidden'}>
            <PricingSection
              t={t.pricing}
              selectedPlan={currentPlan}
              onSelectPlan={setCurrentPlan}
              token={token}
              onPlanSaved={setCurrentPlan}
            />
          </div>

          <div className={activeTab === 'admin' ? '' : 'hidden'}>
            <AdminView
              token={token}
              userId={user.id}
              t={t.admin}
              onConnectGoogle={() => void handleConnectGoogle()}
            />
          </div>

          <div className={activeTab === 'spectacle' ? '' : 'hidden'}>
            <div className="space-y-6">
              <div className="border-b border-white/10 pb-5">
                <h1 className="font-display text-2xl font-bold text-[#E0E0E0]">
                  {t.nav.spectacle}
                </h1>
                <p className="text-sm text-[#B39DDB] mt-1">{t.brandSubtitle}</p>
              </div>
              <Spectacle3D copy={t.spectacle} />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <WorkspaceErrorBoundary>
      <FirebaseProvider>
        <AppContent />
      </FirebaseProvider>
    </WorkspaceErrorBoundary>
  );
}

