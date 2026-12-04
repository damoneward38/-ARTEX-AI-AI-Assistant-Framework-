import React from 'react';
import {
  Activity,
  Bot,
  Box,
  CheckSquare,
  CreditCard,
  Database,
  GitBranch,
  Globe,
  LogOut,
  MessageSquare,
  Shield,
  Users,
} from 'lucide-react';
import { Locale, TranslationBundle, WorkspaceTab } from '../i18n/translations';
import { AuthUser } from './AuthLanding';

interface WorkspaceSidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  locale: Locale;
  onToggleLocale: (next: Locale) => void;
  t: TranslationBundle;
  user: AuthUser;
  onSignOut: () => void;
}

const TAB_ICONS: Record<WorkspaceTab, React.FC<{ className?: string }>> = {
  work: Activity,
  chat: MessageSquare,
  agents: Bot,
  tasks: CheckSquare,
  council: Users,
  memory: Database,
  workflows: GitBranch,
  pricing: CreditCard,
  admin: Shield,
  spectacle: Box,
};

const TAB_ORDER: WorkspaceTab[] = [
  'work',
  'chat',
  'agents',
  'tasks',
  'council',
  'memory',
  'workflows',
  'pricing',
  'admin',
  'spectacle',
];

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  activeTab,
  onSelectTab,
  locale,
  onToggleLocale,
  t,
  user,
  onSignOut,
}) => {
  return (
    <>
      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#1A1A1D]/95 backdrop-blur-sm border-b border-white/10 px-4 py-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <span className="font-display text-base font-bold tracking-wider text-[#00B8D4] whitespace-nowrap shrink-0">
            {t.brand}
          </span>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleLocale(locale === 'en' ? 'he' : 'en')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-white/15 bg-[#232327] text-[#E0E0E0] hover:border-[#00B8D4] whitespace-nowrap cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#00B8D4]" aria-hidden="true" />
              <span>{locale === 'en' ? t.langHebrew : t.langEnglish}</span>
            </button>

            <button
              type="button"
              onClick={onSignOut}
              aria-label={t.signOut}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-white/15 bg-[#232327] text-[#B39DDB] hover:text-white whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <nav aria-label="Workspace navigation" className="flex items-center gap-3 overflow-x-auto pb-0.5">
          {TAB_ORDER.map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => onSelectTab(tab)}
                className={`text-xs font-medium py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-[#00B8D4] border-[#00B8D4]'
                    : 'text-[#B39DDB] border-transparent hover:text-white'
                }`}
              >
                {t.nav[tab]}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Desktop Sidebar */}
      <aside
        aria-label="Workspace navigation"
        className="hidden lg:flex flex-col justify-between sticky top-0 h-screen w-[250px] border-e border-white/10 px-5 py-7 select-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(138, 0, 60, 0.42) 0%, rgba(26, 26, 29, 0.98) 46%, #1A1A1D 100%)',
        }}
      >
        <div className="flex flex-col gap-7">
          <div className="flex flex-col items-center">
            <span className="font-display text-2xl font-bold tracking-[0.14em] text-[#00B8D4] -rotate-6 transition-transform duration-200 hover:rotate-0 whitespace-nowrap">
              {t.brand}
            </span>
          </div>

          <nav className="flex flex-col gap-1.5">
            {TAB_ORDER.map((tab) => {
              const Icon = TAB_ICONS[tab];
              const active = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onSelectTab(tab)}
                  className={`flex items-center gap-3 px-3.5 py-2.5 min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#00B8D4]/15 text-[#00B8D4] border border-[#00B8D4]/30'
                      : 'text-[#B39DDB] border border-transparent hover:text-[#E0E0E0] hover:bg-white/[0.05]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{t.nav[tab]}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-3 border-t border-white/10 pt-4">
          <div className="text-xs text-[#E0E0E0]/75 truncate" title={user.email}>
            {user.email}
          </div>

          <div
            className="flex items-center gap-1 bg-[#1A1A1D] border border-white/10 rounded-lg p-1"
            role="group"
            aria-label={t.langToggleLabel}
          >
            <button
              type="button"
              onClick={() => onToggleLocale('en')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                locale === 'en'
                  ? 'bg-[#8A003C] text-white'
                  : 'text-[#E0E0E0]/75 hover:text-white'
              }`}
            >
              {t.langEnglish}
            </button>
            <button
              type="button"
              onClick={() => onToggleLocale('he')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                locale === 'he'
                  ? 'bg-[#8A003C] text-white'
                  : 'text-[#E0E0E0]/75 hover:text-white'
              }`}
            >
              {t.langHebrew}
            </button>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center justify-center gap-2 px-3 py-2 min-h-[38px] rounded-lg border border-white/15 bg-[#1A1A1D] text-xs font-medium text-[#E0E0E0] hover:border-[#8A003C] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.signOut}</span>
          </button>
        </div>
      </aside>
    </>
  );
};
