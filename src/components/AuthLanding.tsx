import React, { useState } from 'react';
import {
  AlertCircle,
  Cloud,
  Globe,
  LogIn,
  Palette,
  UserPlus,
} from 'lucide-react';
import { Locale, PlanId, ThemeId, TranslationBundle } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import { useFirebaseAuth } from './FirebaseProvider';
import { Spectacle3D } from './Spectacle3D';
import { PricingSection } from './PricingSection';

export interface AuthUser {
  id: string;
  email: string;
  role: string;
}

interface AuthLandingProps {
  locale: Locale;
  onToggleLocale: (next: Locale) => void;
  theme: ThemeId;
  onChangeTheme: (next: ThemeId) => void;
  t: TranslationBundle;
  onAuthenticated: (token: string, user: AuthUser, plan: PlanId) => void;
}

const THEME_OPTIONS: ThemeId[] = ['dark-breeze', 'gold-port', 'neon-shade'];

export const AuthLanding: React.FC<AuthLandingProps> = ({
  locale,
  onToggleLocale,
  theme,
  onChangeTheme,
  t,
  onAuthenticated,
}) => {
  const { signInWithGoogle } = useFirebaseAuth();
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [selectedPlan, setSelectedPlan] = useState<PlanId>('core-essential');
  const [org, setOrg] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleSubmitting(true);
    try {
      const fbUser = await signInWithGoogle();
      const idToken = await fbUser.getIdToken();
      const res = await apiRequest<{
        token: string;
        user: AuthUser;
        organization?: { id: string; name: string; plan?: PlanId } | null;
      }>('/auth/firebase', null, {
        method: 'POST',
        body: JSON.stringify({
          idToken,
          organization: org.trim() || undefined,
          plan: selectedPlan,
        }),
      });
      onAuthenticated(res.token, res.user, res.organization?.plan || selectedPlan);
    } catch (err) {
      const msg = (err as Error).message || 'Google sign-in failed';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'register') {
        const res = await apiRequest<{
          token: string;
          user: AuthUser;
          organization: { id: string; name: string };
        }>('/auth/register', null, {
          method: 'POST',
          body: JSON.stringify({
            organization: org,
            email,
            password,
            plan: selectedPlan,
          }),
        });
        onAuthenticated(res.token, res.user, selectedPlan);
      } else {
        const res = await apiRequest<{
          token: string;
          user: AuthUser;
          organization?: { plan?: PlanId } | null;
        }>('/auth/login', null, {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        onAuthenticated(res.token, res.user, res.organization?.plan || 'free');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col">
      {/* Top Bar Contract: Brand wordmark — Navigation Links — Controls */}
      <header className="border-b border-white/10 px-6 lg:px-10 py-4 flex items-center justify-between gap-6">
        <span className="font-display text-xl font-bold tracking-[0.12em] text-[var(--accent-1)] whitespace-nowrap shrink-0">
          {t.brand}
        </span>

        <nav className="hidden md:flex items-center gap-6 text-sm text-[var(--accent-3)]">
          <a
            href="#capabilities-section"
            className="hover:text-[var(--accent-1)] transition-colors whitespace-nowrap shrink-0"
          >
            {t.portal.navFeatures}
          </a>
          <a
            href="#architecture-section"
            className="hover:text-[var(--accent-1)] transition-colors whitespace-nowrap shrink-0"
          >
            {t.portal.navArchitecture}
          </a>
          <a
            href="#pricing-section"
            className="hover:text-[var(--accent-1)] transition-colors whitespace-nowrap shrink-0"
          >
            {t.pricing.viewPricingBtn}
          </a>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-1.5 bg-[var(--surface)] border border-white/10 rounded-lg px-2.5 py-1">
            <Palette className="w-3.5 h-3.5 text-[var(--accent-1)] shrink-0" aria-hidden="true" />
            <select
              aria-label={t.themes.label}
              value={theme}
              onChange={(e) => onChangeTheme(e.target.value as ThemeId)}
              className="bg-transparent text-xs text-[var(--text)] focus:outline-none cursor-pointer"
            >
              {THEME_OPTIONS.map((th) => (
                <option key={th} value={th} className="bg-[#1A1A1D] text-[#E0E0E0]">
                  {t.themes[th]}
                </option>
              ))}
            </select>
          </div>

          <div
            className="flex items-center gap-1 bg-[var(--surface)] border border-white/10 rounded-lg p-1 shrink-0"
            role="group"
            aria-label={t.langToggleLabel}
          >
            <Globe className="w-3.5 h-3.5 text-[var(--accent-1)] mx-1.5 shrink-0" aria-hidden="true" />
            <button
              type="button"
              onClick={() => onToggleLocale('en')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                locale === 'he'
                  ? 'bg-[var(--accent-2)] text-white'
                  : 'text-[var(--text)]/75 hover:text-white'
              }`}
            >
              {t.langHebrew}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-6 lg:px-10 py-10 lg:py-14">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-10 items-start">
          {/* Left/Start Column: Proposition + Auth Panel */}
          <div className="xl:col-span-5 flex flex-col gap-7">
            <div>
              <p className="text-xs font-medium text-[var(--accent-3)] mb-2">
                {t.auth.eyebrow}
              </p>
              <h1
                className="font-display font-bold text-[var(--accent-1)] leading-[1.15] text-balance mb-4"
                style={{ fontSize: 'clamp(2rem, 3.2vw, 2.85rem)' }}
              >
                {t.auth.heroTitle}
              </h1>
              <p className="text-[15px] leading-relaxed text-[var(--text)]/80">
                {t.auth.heroLead}
              </p>
            </div>

            <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-6 space-y-4">
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={googleSubmitting || submitting}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 min-h-[44px] rounded-lg bg-[var(--accent-1)] text-[#141417] font-semibold text-sm hover:bg-[var(--accent-3)] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {googleSubmitting ? t.auth.googleSigningInBtn : t.auth.googleSignInBtn}
                </span>
              </button>

              <p className="text-[11px] leading-relaxed text-[var(--accent-3)]/90">
                {t.auth.googleSyncHint}
              </p>

              <div className="flex items-center gap-3 text-[11px] text-[var(--text)]/45">
                <div className="h-px flex-1 bg-white/10" />
                <span>{t.auth.orDivider}</span>
                <div className="h-px flex-1 bg-white/10" />
              </div>

              <div className="flex items-center gap-1.5 bg-[var(--bg)] p-1 rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'register'
                      ? 'bg-[var(--accent-2)] text-white'
                      : 'text-[var(--text)]/75 hover:text-white'
                  }`}
                >
                  {t.auth.createOrgTitle}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'login'
                      ? 'bg-[var(--accent-2)] text-white'
                      : 'text-[var(--text)]/75 hover:text-white'
                  }`}
                >
                  {t.auth.signInTitle}
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <>
                    <div className="flex items-center justify-between text-xs text-[var(--accent-3)] pb-1 border-b border-white/10">
                      <span>{t.pricing.currentPlanLabel}</span>
                      <a
                        href="#pricing-section"
                        className="font-mono-tabular text-[var(--accent-1)] hover:underline"
                      >
                        {selectedPlan}
                      </a>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--accent-3)] mb-1.5">
                        {t.auth.orgPlaceholder}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={org}
                        onChange={(e) => setOrg(e.target.value)}
                        placeholder={t.auth.orgPlaceholder}
                        className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg bg-[var(--bg)] border border-white/15 text-[var(--text)] placeholder:text-[var(--text)]/40 focus:outline-none focus:border-[var(--accent-1)]"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-medium text-[var(--accent-3)] mb-1.5">
                    {mode === 'register'
                      ? t.auth.emailPlaceholder
                      : t.auth.signInEmailPlaceholder}
                  </label>
                  <input
                    type="email"
                    required
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={
                      mode === 'register'
                        ? t.auth.emailPlaceholder
                        : t.auth.signInEmailPlaceholder
                    }
                    className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg bg-[var(--bg)] border border-white/15 text-[var(--text)] placeholder:text-[var(--text)]/40 focus:outline-none focus:border-[var(--accent-1)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--accent-3)] mb-1.5">
                    {mode === 'register'
                      ? t.auth.passwordPlaceholder
                      : t.auth.signInPasswordPlaceholder}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={mode === 'register' ? 12 : 1}
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'register'
                        ? t.auth.passwordPlaceholder
                        : t.auth.signInPasswordPlaceholder
                    }
                    className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg bg-[var(--bg)] border border-white/15 text-[var(--text)] placeholder:text-[var(--text)]/40 focus:outline-none focus:border-[var(--accent-1)]"
                  />
                </div>

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-[var(--accent-2)] bg-[var(--accent-2)]/20 p-3 text-xs text-[#FF80AB]"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-lg bg-[var(--accent-2)] text-white font-medium text-sm hover:bg-[var(--accent-1)] hover:text-[#141417] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {mode === 'register' ? (
                    <UserPlus className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <LogIn className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>
                    {submitting
                      ? mode === 'register'
                        ? t.auth.creatingBtn
                        : t.auth.signingInBtn
                      : mode === 'register'
                      ? t.auth.createAccountBtn
                      : t.auth.signInBtn}
                  </span>
                </button>
              </form>
            </div>
          </div>

          {/* Right/End Column: Interactive 3D Spectacle */}
          <div className="xl:col-span-7">
            <Spectacle3D copy={t.spectacle} />
          </div>
        </div>

        {/* 01. Why ARTEX AI Matters */}
        <section
          aria-label={t.portal.whyHeading}
          className="mt-16 pt-12 border-t border-white/10 space-y-6"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-[var(--text)]">
                {t.portal.whyHeading}
              </h2>
              <p className="text-sm text-[var(--accent-3)] mt-1 max-w-2xl">
                {t.portal.whySubtitle}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {t.portal.whyItems.map((item, idx) => (
              <div
                key={idx}
                className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-2"
              >
                <div className="font-mono-tabular text-xs text-[var(--accent-1)]">
                  {String(idx + 1).padStart(2, '0')}
                </div>
                <h3 className="font-display text-base font-semibold text-[var(--text)]">
                  {item.title}
                </h3>
                <p className="text-xs sm:text-sm text-[var(--text)]/75 leading-relaxed">
                  {item.impact}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 02. Capabilities Matrix */}
        <section
          id="capabilities-section"
          aria-label={t.portal.featuresHeading}
          className="mt-16 pt-12 border-t border-white/10 space-y-6"
        >
          <div>
            <h2 className="font-display text-2xl font-bold text-[var(--text)]">
              {t.portal.featuresHeading}
            </h2>
            <p className="text-sm text-[var(--accent-3)] mt-1 max-w-2xl">
              {t.portal.featuresSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {t.portal.featureCategories.map((cat) => (
              <div
                key={cat.num}
                className="bg-[var(--surface)] border border-white/10 rounded-xl p-6 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <h3 className="font-display text-base font-semibold text-[var(--text)]">
                    {cat.category}
                  </h3>
                  <span className="font-mono-tabular text-xs text-[var(--accent-1)]">
                    {cat.num}
                  </span>
                </div>
                <dl className="space-y-3">
                  {cat.items.map((entry, i) => (
                    <div key={i} className="space-y-0.5">
                      <dt className="text-sm font-medium text-[var(--text)]">
                        {entry.name}
                      </dt>
                      <dd className="text-xs text-[var(--text)]/70 leading-relaxed">
                        {entry.desc}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </section>

        {/* 03. Verified System Architecture */}
        <section
          id="architecture-section"
          aria-label={t.portal.architectureHeading}
          className="mt-16 pt-12 border-t border-white/10 space-y-6"
        >
          <div>
            <h2 className="font-display text-2xl font-bold text-[var(--text)]">
              {t.portal.architectureHeading}
            </h2>
            <p className="text-sm text-[var(--accent-3)] mt-1 max-w-2xl">
              {t.portal.architectureSubtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {t.portal.architectureCards.map((card, idx) => (
              <article
                key={idx}
                className="bg-[var(--surface)] border border-white/10 rounded-xl p-6 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                    <span className="text-xs font-medium text-[var(--accent-3)]">
                      {card.domain}
                    </span>
                    <span className="font-mono-tabular text-xs font-semibold text-[var(--accent-1)]">
                      {card.scope}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text)]/75 leading-relaxed">
                    {card.summary}
                  </p>
                </div>
                <p className="text-xs sm:text-sm font-medium text-[var(--text)] border-t border-white/10 pt-3 leading-relaxed">
                  {card.guarantee}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* Plans & Pricing Section */}
        <section
          id="pricing-section"
          aria-label={t.pricing.title}
          className="mt-16 pt-14 border-t border-white/10"
        >
          <PricingSection
            t={t.pricing}
            selectedPlan={selectedPlan}
            onSelectPlan={(plan) => {
              setSelectedPlan(plan);
              setMode('register');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </section>
      </main>
    </div>
  );
};
