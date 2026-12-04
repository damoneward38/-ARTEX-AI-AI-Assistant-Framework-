import React, { useState } from 'react';
import { AlertCircle, Globe, LogIn, UserPlus } from 'lucide-react';
import { Locale, PlanId, TranslationBundle } from '../i18n/translations';
import { apiRequest } from '../lib/api';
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
  t: TranslationBundle;
  onAuthenticated: (token: string, user: AuthUser, plan: PlanId) => void;
}

export const AuthLanding: React.FC<AuthLandingProps> = ({
  locale,
  onToggleLocale,
  t,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [selectedPlan, setSelectedPlan] = useState<PlanId>('core-essential');
  const [org, setOrg] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
        const res = await apiRequest<{ token: string; user: AuthUser }>(
          '/auth/login',
          null,
          {
            method: 'POST',
            body: JSON.stringify({ email, password }),
          }
        );
        onAuthenticated(res.token, res.user, 'free');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#1A1A1D] text-[#E0E0E0] flex flex-col">
      {/* Top Bar Contract: Brand wordmark — Status — Language Toggle */}
      <header className="border-b border-white/10 px-6 lg:px-10 py-4 flex items-center justify-between gap-8">
        <span className="font-display text-xl font-bold tracking-[0.12em] text-[#00B8D4] whitespace-nowrap shrink-0">
          {t.brand}
        </span>

        <nav className="hidden md:flex items-center gap-6 text-sm text-[#B39DDB]">
          <a
            href="#pricing-section"
            className="hover:text-[#00B8D4] transition-colors whitespace-nowrap shrink-0"
          >
            {t.pricing.viewPricingBtn}
          </a>
        </nav>

        <div
          className="flex items-center gap-1 bg-[#232327] border border-white/10 rounded-lg p-1 shrink-0"
          role="group"
          aria-label={t.langToggleLabel}
        >
          <Globe className="w-3.5 h-3.5 text-[#00B8D4] mx-1.5 shrink-0" aria-hidden="true" />
          <button
            type="button"
            onClick={() => onToggleLocale('en')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              locale === 'he'
                ? 'bg-[#8A003C] text-white'
                : 'text-[#E0E0E0]/75 hover:text-white'
            }`}
          >
            {t.langHebrew}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-6 lg:px-10 py-10 lg:py-14">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-10 items-start">
          {/* Left/Start Column: Proposition + Auth Panel */}
          <div className="xl:col-span-5 flex flex-col gap-7">
            <div>
              <p className="text-xs font-medium text-[#B39DDB] mb-2">
                {t.auth.eyebrow}
              </p>
              <h1
                className="font-display font-bold text-[#00B8D4] leading-[1.15] text-balance mb-4"
                style={{ fontSize: 'clamp(2rem, 3.2vw, 2.85rem)' }}
              >
                {t.auth.heroTitle}
              </h1>
              <p className="text-[15px] leading-relaxed text-[#E0E0E0]/80">
                {t.auth.heroLead}
              </p>
            </div>

            <div className="bg-[#232327] border border-white/10 rounded-xl p-6">
              <div className="flex items-center gap-1.5 bg-[#1A1A1D] p-1 rounded-lg border border-white/10 mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'register'
                      ? 'bg-[#8A003C] text-white'
                      : 'text-[#E0E0E0]/75 hover:text-white'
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
                      ? 'bg-[#8A003C] text-white'
                      : 'text-[#E0E0E0]/75 hover:text-white'
                  }`}
                >
                  {t.auth.signInTitle}
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <>
                    <div className="flex items-center justify-between text-xs text-[#B39DDB] pb-1 border-b border-white/10">
                      <span>{t.pricing.currentPlanLabel}</span>
                      <a
                        href="#pricing-section"
                        className="font-mono-tabular text-[#00B8D4] hover:underline"
                      >
                        {selectedPlan}
                      </a>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#B39DDB] mb-1.5">
                        {t.auth.orgPlaceholder}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={org}
                        onChange={(e) => setOrg(e.target.value)}
                        placeholder={t.auth.orgPlaceholder}
                        className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg bg-[#1A1A1D] border border-white/15 text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4]"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#B39DDB] mb-1.5">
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
                    className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg bg-[#1A1A1D] border border-white/15 text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#B39DDB] mb-1.5">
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
                    className="w-full px-3.5 py-2.5 min-h-[42px] rounded-lg bg-[#1A1A1D] border border-white/15 text-[#E0E0E0] placeholder:text-[#E0E0E0]/40 focus:outline-none focus:border-[#00B8D4]"
                  />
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

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-lg bg-[#8A003C] text-white font-medium text-sm hover:bg-[#00B8D4] hover:text-[#1A1A1D] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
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
