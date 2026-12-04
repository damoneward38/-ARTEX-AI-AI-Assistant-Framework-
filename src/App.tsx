import React, { useEffect, useState } from 'react';
import { Locale, PlanId, TRANSLATIONS, WorkspaceTab } from './i18n/translations';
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
import { AdminView } from './components/workspace/AdminView';
import { apiRequest } from './lib/api';

export default function App() {
  // Primary language: English ('en'); Alternate second language: Hebrew ('he', ספקצ'ר)
  const [locale, setLocale] = useState<Locale>('en');
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [currentPlan, setCurrentPlan] = useState<PlanId>('core-essential');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('work');

  const t = TRANSLATIONS[locale];

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = t.dir;
  }, [locale, t.dir]);

  const handleAuthenticated = (
    nextToken: string,
    nextUser: AuthUser,
    selectedPlan: PlanId
  ) => {
    setToken(nextToken);
    setUser(nextUser);
    setCurrentPlan(selectedPlan);
    setActiveTab('work');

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

  const handleSignOut = () => {
    setToken(null);
    setUser(null);
    setActiveTab('work');
  };

  if (!token || !user) {
    return (
      <AuthLanding
        locale={locale}
        onToggleLocale={setLocale}
        t={t}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#1A1A1D] text-[#E0E0E0] lg:grid lg:grid-cols-[250px_1fr]">
      <WorkspaceSidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        locale={locale}
        onToggleLocale={setLocale}
        t={t}
        user={user}
        onSignOut={handleSignOut}
      />

      {activeTab === 'work' ? (
        <main className="min-w-0">
          <LiveWorkView token={token} locale={locale} t={t.work} voiceT={t.voice} />
        </main>
      ) : (
        <main className="min-w-0 px-5 sm:px-8 lg:px-10 py-8">
          <div className="max-w-[1160px] mx-auto">
            {activeTab === 'chat' && (
              <ChatView token={token} locale={locale} t={t.chat} voiceT={t.voice} />
            )}
            {activeTab === 'agents' && <AgentsView token={token} t={t.agents} />}
            {activeTab === 'tasks' && <TasksView token={token} t={t.tasks} />}
            {activeTab === 'council' && <CouncilView token={token} t={t.council} />}
            {activeTab === 'memory' && <MemoryView token={token} t={t.memory} />}
            {activeTab === 'workflows' && <WorkflowsView token={token} t={t.workflows} />}
            {activeTab === 'pricing' && (
              <PricingSection
                t={t.pricing}
                selectedPlan={currentPlan}
                onSelectPlan={setCurrentPlan}
                token={token}
                onPlanSaved={setCurrentPlan}
              />
            )}
            {activeTab === 'admin' && <AdminView token={token} t={t.admin} />}
            {activeTab === 'spectacle' && (
              <div className="space-y-6">
                <div className="border-b border-white/10 pb-5">
                  <h1 className="font-display text-2xl font-bold text-[#E0E0E0]">
                    {t.nav.spectacle}
                  </h1>
                  <p className="text-sm text-[#B39DDB] mt-1">{t.brandSubtitle}</p>
                </div>
                <Spectacle3D copy={t.spectacle} />
              </div>
            )}
          </div>
        </main>
      )}
    </div>
  );
}
