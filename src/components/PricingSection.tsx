import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, ExternalLink, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { PlanId, TranslationBundle } from '../i18n/translations';
import { apiRequest } from '../lib/api';
import { notifyWorkspaceUpdated } from '../lib/workspaceBridge';
import type { OrgEntitlementSummary } from '../shared/entitlements';
import { BuyBlogGuide } from './BuyBlogGuide';
import { AllItemsPaywallCatalog } from './workspace/PriceWallGate';
import { SecureStackStorefront } from './workspace/SecureStackStorefront';

interface PricingSectionProps {
  t: TranslationBundle['pricing'];
  selectedPlan: PlanId;
  onSelectPlan?: (plan: PlanId) => void;
  token?: string | null;
  entitlements?: OrgEntitlementSummary | null;
  onEntitlementsChange?: (next?: OrgEntitlementSummary) => void;
  onPlanSaved?: (plan: PlanId) => void;
}

export const PricingSection: React.FC<PricingSectionProps> = ({
  t,
  selectedPlan,
  onSelectPlan,
  token,
  entitlements,
  onEntitlementsChange,
  onPlanSaved,
}) => {
  const [activeSection, setActiveSection] = useState<
    'plans' | 'guide' | 'paywall' | 'bundles' | 'whitelabel'
  >(() => {
    if (typeof window !== 'undefined') {
      const qs = window.location.search + window.location.hash;
      if (qs.includes('bundle=') || qs.includes('addons=')) return 'bundles';
      if (qs.includes('paywall=')) return 'paywall';
    }
    return 'plans';
  });
  const [slaTier, setSlaTier] = useState<'none' | 'standard' | 'dedicated'>('none');
  const [apiRequestsK, setApiRequestsK] = useState<number>(10);
  const [apiRate, setApiRate] = useState<12 | 24>(12);
  const [savingId, setSavingId] = useState<PlanId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleActivatePlanFromBundle = async (planId: PlanId) => {
    if (!token) {
      onSelectPlan?.(planId);
      return;
    }
    try {
      await apiRequest('/admin/plan', token, {
        method: 'PATCH',
        body: JSON.stringify({ plan: planId, slaAddon: true }),
      });
      onSelectPlan?.(planId);
      onPlanSaved?.(planId);
      notifyWorkspaceUpdated('plan');
      onEntitlementsChange?.();
    } catch {
      // Non-owner members still keep the recorded Business Ops invoice
    }
  };

  const slaAddonPrice = slaTier === 'standard' ? 50 : slaTier === 'dedicated' ? 120 : 0;
  const estimatedApiSpend = apiRequestsK * apiRate;

  const handleChoosePlan = async (planId: PlanId) => {
    setNotice(null);
    setCheckoutUrl(null);
    setError(null);

    if (!token) {
      onSelectPlan?.(planId);
      return;
    }

    setSavingId(planId);
    try {
      const res = await apiRequest<{
        url?: string;
        activatedNatively?: boolean;
        plan?: PlanId;
        amount?: number;
        invoiceId?: string;
      }>('/billing/checkout', token, {
        method: 'POST',
        body: JSON.stringify({
          plan: planId,
          slaAddon: slaTier !== 'none',
          slaAmount: slaAddonPrice,
        }),
      });

      if (res.url && res.url.startsWith('https://')) {
        setCheckoutUrl(res.url);
        setNotice(`Checkout session ready for ${planId.toUpperCase()} ($${res.amount ?? 0}).`);
      } else {
        const appliedPlan = res.plan || planId;
        onSelectPlan?.(appliedPlan);
        onPlanSaved?.(appliedPlan);
        setNotice(
          `${t.planUpdatedNotice} (${appliedPlan.toUpperCase()}${
            typeof res.amount === 'number' && res.amount > 0 ? ` · $${res.amount}/mo recorded` : ''
          })`
        );
        notifyWorkspaceUpdated('all');
        onEntitlementsChange?.();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-10">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#E0E0E0] text-balance">
            {t.title}
          </h2>
          <p className="text-sm text-[#B39DDB] mt-1.5 max-w-2xl leading-relaxed">
            {t.subtitle}
          </p>
        </div>
        <div className="font-mono-tabular text-xs text-[#00B8D4] shrink-0">
          {entitlements
            ? `${entitlements.activePlanPriceLabel} · ${entitlements.unlockedPluginCount}/${entitlements.totalPluginCount} plugins`
            : t.coreRange}
        </div>
      </div>

      {/* Pricing View Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 bg-[#232327] border border-white/10 p-1.5 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setActiveSection('plans')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            activeSection === 'plans'
              ? 'bg-[#00B8D4] text-[#1A1A1D]'
              : 'text-[#E0E0E0]/75 hover:text-white'
          }`}
        >
          Platform Monthly Plans
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('guide')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            activeSection === 'guide'
              ? 'bg-[#00B8D4] text-[#1A1A1D]'
              : 'text-[#E0E0E0]/75 hover:text-white'
          }`}
        >
          Buy Guide &amp; ROI
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('paywall')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            activeSection === 'paywall'
              ? 'bg-[#00B8D4] text-[#1A1A1D]'
              : 'text-[#E0E0E0]/75 hover:text-white'
          }`}
        >
          Price Wall &amp; Single SKUs
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('bundles')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            activeSection === 'bundles'
              ? 'bg-[#00B8D4] text-[#1A1A1D]'
              : 'text-[#E0E0E0]/75 hover:text-white'
          }`}
        >
          Secure-Stack 43-Plugin Bundles
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('whitelabel')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            activeSection === 'whitelabel'
              ? 'bg-[#00B8D4] text-[#1A1A1D]'
              : 'text-[#E0E0E0]/75 hover:text-white'
          }`}
        >
          White-Label Partner Kit
        </button>
      </div>

      {activeSection === 'guide' && (
        <BuyBlogGuide
          selectedPlan={selectedPlan}
          onSelectPlan={(planId) => void handleChoosePlan(planId)}
          onOpenBundles={() => setActiveSection('bundles')}
          onOpenPaywallCatalog={() => setActiveSection('paywall')}
        />
      )}

      {activeSection === 'paywall' && (
        <AllItemsPaywallCatalog
          token={token}
          entitlements={entitlements || null}
          onUnlocked={(next) => {
            onEntitlementsChange?.(next);
          }}
        />
      )}

      {activeSection === 'bundles' && (
        <SecureStackStorefront
          mode="bundles"
          token={token}
          entitlements={entitlements}
          onUnlocked={(next) => onEntitlementsChange?.(next)}
          onActivatePlan={handleActivatePlanFromBundle}
        />
      )}

      {activeSection === 'whitelabel' && (
        <SecureStackStorefront
          mode="whitelabel"
          token={token}
          entitlements={entitlements}
          onUnlocked={(next) => onEntitlementsChange?.(next)}
          onActivatePlan={handleActivatePlanFromBundle}
        />
      )}

      {activeSection === 'plans' && (
        <>

      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#00B8D4]/40 bg-[#00B8D4]/10 p-3.5 text-xs text-[#E0E0E0]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#00B8D4] shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
          {checkoutUrl && (
            <a
              href={checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#00B8D4] text-[#141417] font-semibold whitespace-nowrap shrink-0"
            >
              <span>Complete Checkout</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-[#8A003C] bg-[#8A003C]/20 p-3.5 text-xs text-[#FF80AB]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Enterprise SLA Toggle Bar */}
      <div className="bg-[#232327] border border-white/10 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#00B8D4] mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-sm font-semibold text-[#E0E0E0]">
                {t.slaAddonLabel}
              </span>
              <span className="text-[#E0E0E0]/30" aria-hidden="true">·</span>
              <span className="font-mono-tabular text-xs text-[#00B8D4]">
                {t.slaPriceRange}
              </span>
            </div>
            <p className="text-xs text-[#E0E0E0]/75 mt-1">{t.slaAddonDesc}</p>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-[#1A1A1D] border border-white/10 p-1 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setSlaTier('none')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              slaTier === 'none'
                ? 'bg-[#2A2A2E] text-white'
                : 'text-[#E0E0E0]/70 hover:text-white'
            }`}
          >
            Standard
          </button>
          <button
            type="button"
            onClick={() => setSlaTier('standard')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer font-mono-tabular ${
              slaTier === 'standard'
                ? 'bg-[#00B8D4] text-[#1A1A1D]'
                : 'text-[#E0E0E0]/70 hover:text-white'
            }`}
          >
            +$50 SLA
          </button>
          <button
            type="button"
            onClick={() => setSlaTier('dedicated')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer font-mono-tabular ${
              slaTier === 'dedicated'
                ? 'bg-[#8A003C] text-white'
                : 'text-[#E0E0E0]/70 hover:text-white'
            }`}
          >
            +$120 SLA
          </button>
        </div>
      </div>

      {/* Core SaaS Tier Cards */}
      <section aria-label={t.coreHeading} className="space-y-4">
        <h3 className="text-xs font-medium text-[#B39DDB]">{t.coreHeading}</h3>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {t.coreTiers.map((tier) => {
            const isSelected = selectedPlan === tier.id;
            const effectiveMonthly = tier.monthlyPrice + slaAddonPrice;

            return (
              <article
                key={tier.id}
                className={`bg-[#232327] rounded-xl p-6 flex flex-col justify-between gap-6 border transition-colors ${
                  isSelected ? 'border-[#00B8D4]' : 'border-white/10'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#B39DDB]">
                    <span>{tier.audience}</span>
                    <span className="font-mono-tabular text-[#00B8D4]">
                      {tier.usersLimit}
                    </span>
                  </div>

                  <div>
                    <h4 className="font-display text-xl font-bold text-[#E0E0E0]">
                      {tier.name}
                    </h4>
                    <div className="mt-2 flex items-baseline gap-1.5">
                      <span className="font-mono-tabular text-3xl font-bold text-[#00B8D4]">
                        ${effectiveMonthly}
                      </span>
                      <span className="text-xs text-[#E0E0E0]/70">{tier.priceUnit}</span>
                    </div>
                  </div>

                  <p className="text-sm text-[#E0E0E0]/80 leading-relaxed">
                    {tier.summary}
                  </p>

                  <ul className="space-y-2 border-t border-white/10 pt-4 text-xs text-[#E0E0E0]/85">
                    {tier.limits.map((limit, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-[#00B8D4] font-mono-tabular" aria-hidden="true">
                          —
                        </span>
                        <span>{limit}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={savingId === tier.id}
                  onClick={() => handleChoosePlan(tier.id)}
                  className={`w-full py-2.5 px-4 min-h-[42px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? 'bg-[#00B8D4] text-[#1A1A1D]'
                      : 'bg-[#8A003C] text-white hover:bg-[#00B8D4] hover:text-[#1A1A1D]'
                  }`}
                >
                  {savingId === tier.id
                    ? t.savingPlanBtn
                    : isSelected
                    ? t.selectedPlanLabel
                    : t.selectPlanBtn}
                </button>
              </article>
            );
          })}
        </div>
      </section>

      {/* Specialized Tiers: API-Only + White-Label + Consulting */}
      <section aria-label={t.specializedHeading} className="space-y-4">
        <h3 className="text-xs font-medium text-[#B39DDB]">{t.specializedHeading}</h3>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* API-Only with Live Volume Estimator */}
          <article
            className={`bg-[#232327] rounded-xl p-6 flex flex-col justify-between gap-6 border ${
              selectedPlan === t.apiPlan.id ? 'border-[#00B8D4]' : 'border-white/10'
            }`}
          >
            <div className="space-y-4">
              <div className="text-xs text-[#B39DDB]">{t.apiPlan.audience}</div>
              <div>
                <h4 className="font-display text-xl font-bold text-[#E0E0E0]">
                  {t.apiPlan.name}
                </h4>
                <div className="mt-2 font-mono-tabular text-xl font-bold text-[#00B8D4]">
                  {t.apiPlan.priceLabel}
                </div>
              </div>
              <p className="text-sm text-[#E0E0E0]/80 leading-relaxed">
                {t.apiPlan.summary}
              </p>

              {/* Volume Estimator */}
              <div className="bg-[#1A1A1D] border border-white/10 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between text-xs text-[#B39DDB]">
                  <span className="inline-flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#00B8D4]" aria-hidden="true" />
                    <span>{t.apiPlan.estimatorLabel}</span>
                  </span>
                  <span className="font-mono-tabular text-[#E0E0E0]">
                    {(apiRequestsK * 1000).toLocaleString()} req
                  </span>
                </div>

                <input
                  type="range"
                  min={1}
                  max={50}
                  value={apiRequestsK}
                  onChange={(e) => setApiRequestsK(Number(e.target.value))}
                  aria-label={t.apiPlan.requestsLabel}
                  className="w-full accent-[#00B8D4] cursor-pointer"
                />

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#E0E0E0]/75">{t.apiPlan.rateLabel}</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setApiRate(12)}
                      className={`px-2 py-1 rounded font-mono-tabular cursor-pointer ${
                        apiRate === 12
                          ? 'bg-[#00B8D4] text-[#1A1A1D] font-semibold'
                          : 'bg-[#232327] text-[#E0E0E0]/75'
                      }`}
                    >
                      $12
                    </button>
                    <button
                      type="button"
                      onClick={() => setApiRate(24)}
                      className={`px-2 py-1 rounded font-mono-tabular cursor-pointer ${
                        apiRate === 24
                          ? 'bg-[#8A003C] text-white font-semibold'
                          : 'bg-[#232327] text-[#E0E0E0]/75'
                      }`}
                    >
                      $24
                    </button>
                  </div>
                </div>

                <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs">
                  <span className="text-[#B39DDB]">{t.apiPlan.estimatedTotalLabel}</span>
                  <span className="font-mono-tabular text-base font-bold text-[#00B8D4]">
                    ${estimatedApiSpend}/mo
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={savingId === t.apiPlan.id}
              onClick={() => handleChoosePlan(t.apiPlan.id)}
              className={`w-full py-2.5 px-4 min-h-[42px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                selectedPlan === t.apiPlan.id
                  ? 'bg-[#00B8D4] text-[#1A1A1D]'
                  : 'bg-[#8A003C] text-white hover:bg-[#00B8D4] hover:text-[#1A1A1D]'
              }`}
            >
              {savingId === t.apiPlan.id
                ? t.savingPlanBtn
                : selectedPlan === t.apiPlan.id
                ? t.selectedPlanLabel
                : t.selectPlanBtn}
            </button>
          </article>

          {/* White-Label */}
          <article
            className={`bg-[#232327] rounded-xl p-6 flex flex-col justify-between gap-6 border ${
              selectedPlan === t.whiteLabelPlan.id ? 'border-[#00B8D4]' : 'border-white/10'
            }`}
          >
            <div className="space-y-4">
              <div className="text-xs text-[#B39DDB]">{t.whiteLabelPlan.audience}</div>
              <div>
                <h4 className="font-display text-xl font-bold text-[#E0E0E0]">
                  {t.whiteLabelPlan.name}
                </h4>
                <div className="mt-2 font-mono-tabular text-xl font-bold text-[#00B8D4]">
                  {t.whiteLabelPlan.priceLabel}
                </div>
              </div>
              <p className="text-sm text-[#E0E0E0]/80 leading-relaxed">
                {t.whiteLabelPlan.summary}
              </p>
              <ul className="space-y-2 border-t border-white/10 pt-4 text-xs text-[#E0E0E0]/85">
                {t.whiteLabelPlan.limits.map((limit, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-[#00B8D4] font-mono-tabular" aria-hidden="true">
                      —
                    </span>
                    <span>{limit}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setActiveSection('whitelabel')}
                className="w-full py-2 px-4 rounded-lg border border-white/15 bg-[#1A1A1D] text-xs font-semibold text-[#00B8D4] hover:border-[#00B8D4] transition-colors whitespace-nowrap cursor-pointer"
              >
                Configure Partner Storefront &amp; Export HTML
              </button>
              <button
                type="button"
                disabled={savingId === t.whiteLabelPlan.id}
                onClick={() => handleChoosePlan(t.whiteLabelPlan.id)}
                className={`w-full py-2.5 px-4 min-h-[42px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  selectedPlan === t.whiteLabelPlan.id
                    ? 'bg-[#00B8D4] text-[#1A1A1D]'
                    : 'bg-[#8A003C] text-white hover:bg-[#00B8D4] hover:text-[#1A1A1D]'
                }`}
              >
                {savingId === t.whiteLabelPlan.id
                  ? t.savingPlanBtn
                  : selectedPlan === t.whiteLabelPlan.id
                  ? t.selectedPlanLabel
                  : t.selectPlanBtn}
              </button>
            </div>
          </article>

          {/* Implementation & Consulting */}
          <article className="bg-[#232327] border border-white/10 rounded-xl p-6 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="text-xs text-[#B39DDB]">{t.consultingCard.audience}</div>
              <div>
                <h4 className="font-display text-xl font-bold text-[#E0E0E0]">
                  {t.consultingCard.name}
                </h4>
                <div className="mt-2 font-mono-tabular text-xl font-bold text-[#B39DDB]">
                  {t.consultingCard.priceLabel}
                </div>
              </div>
              <p className="text-sm text-[#E0E0E0]/80 leading-relaxed">
                {t.consultingCard.summary}
              </p>
              <ul className="space-y-2 border-t border-white/10 pt-4 text-xs text-[#E0E0E0]/85">
                {t.consultingCard.deliverables.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-[#B39DDB] font-mono-tabular" aria-hidden="true">
                      —
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-3 border-t border-white/10 text-xs text-[#E0E0E0]/70">
              {t.slaPriceRange}
            </div>
          </article>
        </div>
      </section>

      {/* Benchmarks & Unit Economics */}
      <section className="bg-[#232327] border border-white/10 rounded-xl p-6 space-y-5">
        <div>
          <h3 className="font-display text-lg font-semibold text-[#E0E0E0]">
            {t.benchmarksHeading}
          </h3>
          <p className="text-xs text-[#B39DDB] mt-1">{t.benchmarksSubtitle}</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm text-start">
            <thead>
              <tr className="border-b border-white/10 text-[#B39DDB]">
                <th className="py-2.5 pe-4 text-start font-medium">
                  {t.benchmarkHeaders[0]}
                </th>
                <th className="py-2.5 pe-4 text-start font-medium">
                  {t.benchmarkHeaders[1]}
                </th>
                <th className="py-2.5 text-end font-medium">
                  {t.benchmarkHeaders[2]}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {t.benchmarks.map((row, idx) => (
                <tr key={idx}>
                  <td className="py-3 pe-4 text-[#E0E0E0]">{row[0]}</td>
                  <td className="py-3 pe-4 text-[#E0E0E0]/75">{row[1]}</td>
                  <td className="py-3 text-end font-mono-tabular text-[#00B8D4] whitespace-nowrap">
                    {row[2]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs font-semibold text-[#00B8D4] shrink-0">
            {t.unitEconomicsLabel}
          </span>
          <p className="text-xs sm:text-sm text-[#E0E0E0]/85 leading-relaxed">
            {t.unitEconomicsSummary}
          </p>
        </div>
      </section>
        </>
      )}
    </div>
  );
};
