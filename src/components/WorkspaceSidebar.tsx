import React from 'react';
import {
  Activity,
  Bot,
  Box,
  Briefcase,
  CheckSquare,
  Cloud,
  CloudOff,
  CreditCard,
  Database,
  GitBranch,
  Globe,
  Lock,
  LogOut,
  MessageSquare,
  Palette,
  RefreshCw,
  Shield,
  Users,
} from 'lucide-react';
import { Locale, ThemeId, TranslationBundle, WorkspaceTab } from '../i18n/translations';
import type { WorkspaceCountsSnapshot, WorkspaceFeatureKey } from '../shared/entitlements';
import { AuthUser } from './AuthLanding';
import { useFirebaseAuth } from './FirebaseProvider';

interface WorkspaceSidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  locale: Locale;
  onToggleLocale: (next: Locale) => void;
  theme: ThemeId;
  onChangeTheme: (next: ThemeId) => void;
  t: TranslationBundle;
  user: AuthUser;
  counts?: WorkspaceCountsSnapshot | null;
  onSignOut: () => void;
  onTriggerSync?: () => void;
  onConnectGoogle?: () => void;
}

const TAB_ICONS: Record<WorkspaceTab, React.FC<{ className?: string }>> = {
  work: Activity,
  chat: MessageSquare,
  agents: Bot,
  tasks: CheckSquare,
  council: Users,
  memory: Database,
  workflows: GitBranch,
  business: Briefcase,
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
  'business',
  'pricing',
  'admin',
  'spectacle',
];

const TAB_REQUIRED_FEATURE: Partial<Record<WorkspaceTab, WorkspaceFeatureKey>> = {
  council: 'council',
  workflows: 'workflows',
  business: 'business-hub',
};

const THEME_OPTIONS: ThemeId[] = ['dark-breeze', 'gold-port', 'neon-shade'];

function formatTabCounter(tab: WorkspaceTab, counts?: WorkspaceCountsSnapshot | null): string {
  if (!counts) return '—';
  if (tab === 'pricing') {
    return `${counts.unlockedPluginCount}/${counts.totalPluginCount}`;
  }
  const value = counts[tab];
  return typeof value === 'number' ? value.toLocaleString() : '0';
}

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  activeTab,
  onSelectTab,
  locale,
  onToggleLocale,
  theme,
  onChangeTheme,
  t,
  user,
  counts,
  onSignOut,
  onTriggerSync,
  onConnectGoogle,
}) => {
  const { firebaseUser, syncStatus } = useFirebaseAuth();
  const totalCloudItems = syncStatus.counts
    ? syncStatus.counts.agents +
      syncStatus.counts.memories +
      syncStatus.counts.workflows +
      syncStatus.counts.tasks +
      syncStatus.counts.conversations +
      syncStatus.counts.documents +
      (syncStatus.counts.businessRecords || 0)
    : 0;

  return (
    <>
      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-[var(--bg)]/95 backdrop-blur-sm border-b border-white/10 px-4 py-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-display text-base font-bold tracking-wider text-[var(--accent-1)] whitespace-nowrap shrink-0">
              {t.brand}
            </span>
            {counts && (
              <span className="font-mono-tabular text-[11px] text-[#00B8D4] whitespace-nowrap truncate">
                {counts.activePlanPriceLabel} · {counts.unlockedPluginCount}/{counts.totalPluginCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={firebaseUser ? onTriggerSync : onConnectGoogle}
              title={firebaseUser ? t.admin.syncedLabel : t.admin.connectGoogleBtn}
              aria-label={firebaseUser ? t.admin.syncedLabel : t.admin.connectGoogleBtn}
              className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap cursor-pointer ${
                syncStatus.state === 'error'
                  ? 'border-[#8A003C] bg-[#8A003C]/20 text-[#FF80AB]'
                  : firebaseUser
                  ? 'border-[#4ADE80]/30 bg-[#4ADE80]/10 text-[#4ADE80]'
                  : 'border-white/15 bg-[var(--surface)] text-[var(--accent-1)]'
              }`}
            >
              {syncStatus.state === 'syncing' ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : firebaseUser ? (
                <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <CloudOff className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>

            <select
              aria-label={t.themes.label}
              value={theme}
              onChange={(e) => onChangeTheme(e.target.value as ThemeId)}
              className="px-2 py-1.5 text-xs rounded-md border border-white/15 bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:border-[var(--accent-1)]"
            >
              {THEME_OPTIONS.map((th) => (
                <option key={th} value={th}>
                  {t.themes[th]}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => onToggleLocale(locale === 'en' ? 'he' : 'en')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-white/15 bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent-1)] whitespace-nowrap cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[var(--accent-1)]" aria-hidden="true" />
              <span>{locale === 'en' ? t.langHebrew : t.langEnglish}</span>
            </button>

            <button
              type="button"
              onClick={onSignOut}
              aria-label={t.signOut}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-white/15 bg-[var(--surface)] text-[var(--accent-3)] hover:text-white whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <nav aria-label="Workspace navigation" className="flex items-center gap-3 overflow-x-auto pb-0.5">
          {TAB_ORDER.map((tab) => {
            const active = activeTab === tab;
            const reqFeature = TAB_REQUIRED_FEATURE[tab];
            const locked =
              Boolean(reqFeature && counts && !counts.unlockedFeatures.includes(reqFeature));
            return (
              <button
                key={tab}
                type="button"
                onClick={() => onSelectTab(tab)}
                className={`inline-flex items-center gap-1.5 text-xs font-medium py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-[var(--accent-1)] border-[var(--accent-1)]'
                    : 'text-[var(--accent-3)] border-transparent hover:text-white'
                }`}
              >
                <span>{t.nav[tab]}</span>
                {locked && <Lock className="w-3 h-3 text-[#FF80AB]" aria-hidden="true" />}
                <span className="font-mono-tabular text-[11px] opacity-80">
                  {formatTabCounter(tab, counts)}
                </span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Desktop Sidebar */}
      <aside
        aria-label="Workspace navigation"
        className="hidden lg:flex flex-col justify-between sticky top-0 h-screen w-[250px] border-e border-white/10 px-4 py-6 select-none overflow-y-auto"
        style={{
          background: 'var(--sidebar-grad)',
        }}
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-col items-center">
            <span className="font-display text-2xl font-bold tracking-[0.14em] text-[var(--accent-1)] -rotate-6 transition-transform duration-200 hover:rotate-0 whitespace-nowrap">
              {t.brand}
            </span>
          </div>

          <nav className="flex flex-col gap-1">
            {TAB_ORDER.map((tab) => {
              const Icon = TAB_ICONS[tab];
              const active = activeTab === tab;
              const reqFeature = TAB_REQUIRED_FEATURE[tab];
              const locked =
                Boolean(reqFeature && counts && !counts.unlockedFeatures.includes(reqFeature));
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onSelectTab(tab)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 min-h-[38px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-1)]/15 text-[var(--accent-1)] border border-[var(--accent-1)]/35'
                      : 'text-[var(--accent-3)] border border-transparent hover:text-[var(--text)] hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t.nav[tab]}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0 font-mono-tabular text-xs">
                    {locked && (
                      <Lock className="w-3 h-3 text-[#FF80AB]" aria-label="Paid tier required" />
                    )}
                    <span className={active ? 'text-[var(--accent-1)]' : 'text-[var(--text)]/70'}>
                      {formatTabCounter(tab, counts)}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-2.5 border-t border-white/10 pt-3.5">
          {counts && (
            <button
              type="button"
              onClick={() => onSelectTab('pricing')}
              className="text-start rounded-lg bg-[var(--bg)] border border-white/10 hover:border-[var(--accent-1)]/50 p-2.5 space-y-1 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[var(--text)]/65">Plan Tier</span>
                <span className="font-mono-tabular font-semibold text-[#00B8D4]">
                  {counts.activePlanPriceLabel}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[var(--text)]/65">Plugins Unlocked</span>
                <span className="font-mono-tabular text-[var(--text)]">
                  {counts.unlockedPluginCount} / {counts.totalPluginCount}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[var(--text)]/65">Paid Ledger</span>
                <span className="font-mono-tabular text-[#4ADE80]">
                  ${counts.paidRevenueTotal.toLocaleString()}
                </span>
              </div>
            </button>
          )}

          <div className="text-xs text-[var(--text)]/75 truncate" title={user.email}>
            {user.email}
          </div>

          {firebaseUser ? (
            <div className="flex items-center justify-between gap-2 bg-[var(--bg)] border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <Cloud
                  className={`w-3.5 h-3.5 shrink-0 ${
                    syncStatus.state === 'error' ? 'text-[#FF80AB]' : 'text-[#4ADE80]'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate text-[var(--text)]/85">
                  {syncStatus.state === 'syncing'
                    ? t.admin.syncingLabel
                    : syncStatus.counts
                    ? `${t.admin.syncedLabel} (${totalCloudItems})`
                    : t.admin.syncedLabel}
                </span>
              </div>
              {onTriggerSync && (
                <button
                  type="button"
                  onClick={onTriggerSync}
                  disabled={syncStatus.state === 'syncing'}
                  title={t.admin.syncNowBtn}
                  aria-label={t.admin.syncNowBtn}
                  className="text-[var(--accent-1)] hover:text-white disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${syncStatus.state === 'syncing' ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          ) : (
            onConnectGoogle && (
              <button
                type="button"
                onClick={onConnectGoogle}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--accent-1)]/40 bg-[var(--accent-1)]/10 text-[11px] font-medium text-[var(--accent-1)] hover:bg-[var(--accent-1)] hover:text-[#141417] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Cloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{t.admin.connectGoogleBtn}</span>
              </button>
            )
          )}

          <div className="flex items-center gap-2 bg-[var(--bg)] border border-white/10 rounded-lg px-2.5 py-1.5">
            <Palette className="w-3.5 h-3.5 text-[var(--accent-1)] shrink-0" aria-hidden="true" />
            <select
              aria-label={t.themes.label}
              value={theme}
              onChange={(e) => onChangeTheme(e.target.value as ThemeId)}
              className="flex-1 bg-transparent text-xs text-[var(--text)] focus:outline-none cursor-pointer"
            >
              {THEME_OPTIONS.map((th) => (
                <option key={th} value={th} className="bg-[#1A1A1D] text-[#E0E0E0]">
                  {t.themes[th]}
                </option>
              ))}
            </select>
          </div>

          <div
            className="flex items-center gap-1 bg-[var(--bg)] border border-white/10 rounded-lg p-1"
            role="group"
            aria-label={t.langToggleLabel}
          >
            <button
              type="button"
              onClick={() => onToggleLocale('en')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                locale === 'en'
                  ? 'bg-[var(--accent-2)] text-white'
                  : 'text-[var(--text)]/75 hover:text-white'
              }`}
            >
              {t.langEnglish}
            </button>
            <button
              type="button"
              onClick={() => onToggleLocale('he')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                locale === 'he'
                  ? 'bg-[var(--accent-2)] text-white'
                  : 'text-[var(--text)]/75 hover:text-white'
              }`}
            >
              {t.langHebrew}
            </button>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center justify-center gap-2 px-3 py-2 min-h-[38px] rounded-lg border border-white/15 bg-[var(--bg)] text-xs font-medium text-[var(--text)] hover:border-[var(--accent-2)] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.signOut}</span>
          </button>
        </div>
      </aside>
    </>
  );
};

