import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Lock,
  Search,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { notifyWorkspaceUpdated } from '../../lib/workspaceBridge';
import type { PluginId } from '../../shared/plugins';
import {
  OrgEntitlementSummary,
  PaywallCheckoutItemInput,
  PLAN_PRICING_SKUS,
  SLA_ADDON_SKUS,
  STANDALONE_FEATURE_SKUS,
  WorkspaceFeatureKey,
} from '../../shared/entitlements';
import {
  SECURE_STACK_BUNDLES,
  SECURE_STACK_PLUGINS,
} from '../../shared/secureStackCatalog';

interface CheckoutResponse {
  invoiceId: string;
  title?: string;
  amount: number;
  status: string;
  paymentUrl?: string;
  unlocked: boolean;
  entitlements?: OrgEntitlementSummary;
}

export interface PriceWallGateProps {
  token?: string | null;
  feature: WorkspaceFeatureKey;
  pluginId?: PluginId;
  title?: string;
  subtitle?: string;
  entitlements?: OrgEntitlementSummary | null;
  onUnlocked?: (next?: OrgEntitlementSummary) => void;
  onOpenFullStore?: () => void;
}

export const PriceWallGate: React.FC<PriceWallGateProps> = ({
  token,
  feature,
  pluginId,
  title,
  subtitle,
  onUnlocked,
  onOpenFullStore,
}) => {
  const featureSku = STANDALONE_FEATURE_SKUS.find((s) => s.id === feature);
  const pluginSku = pluginId
    ? SECURE_STACK_PLUGINS.find((p) => p.id === pluginId)
    : undefined;

  const recommendedPlan =
    feature === 'white-label-export'
      ? PLAN_PRICING_SKUS.find((p) => p.id === 'white-label')!
      : feature === 'business-hub' || feature === 'live-work-plugins'
        ? PLAN_PRICING_SKUS.find((p) => p.id === 'core-essential')!
        : PLAN_PRICING_SKUS.find((p) => p.id === 'core-integrations')!;

  const singleOption: PaywallCheckoutItemInput & { label: string; priceLabel: string } =
    pluginSku
      ? {
          type: 'plugin',
          id: pluginSku.id,
          label: `Single Plugin: ${pluginSku.id}`,
          priceLabel: `$${pluginSku.annualPrice}/yr`,
        }
      : {
          type: 'feature',
          id: feature,
          label: featureSku?.title || feature,
          priceLabel: `$${featureSku?.price ?? 49}${featureSku?.billingLabel || '/mo'}`,
        };

  const [selectedChoice, setSelectedChoice] = useState<'single' | 'plan' | 'enterprise'>('single');
  const [clientName, setClientName] = useState('ARTEX Security Workspace');
  const [clientEmail, setClientEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stripeUrl, setStripeUrl] = useState<string | null>(null);
  const [paidMessage, setPaidMessage] = useState<string | null>(null);

  const enterpriseBundle = SECURE_STACK_BUNDLES.find((b) => b.id === 'enterprise')!;

  const activeItem: PaywallCheckoutItemInput =
    selectedChoice === 'single'
      ? { type: singleOption.type, id: singleOption.id }
      : selectedChoice === 'plan'
        ? { type: 'plan', id: recommendedPlan.id }
        : { type: 'bundle', id: 'enterprise' };

  const activeAmountLabel =
    selectedChoice === 'single'
      ? singleOption.priceLabel
      : selectedChoice === 'plan'
        ? `$${recommendedPlan.price}${recommendedPlan.billingLabel}`
        : `$${enterpriseBundle.annualPrice.toLocaleString()}/yr`;

  const handlePayUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStripeUrl(null);
    setPaidMessage(null);

    if (!token) {
      setError('Sign in to complete checkout and unlock access.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<CheckoutResponse>('/paywall/checkout', token, {
        method: 'POST',
        body: JSON.stringify({
          items: [activeItem],
          clientName: clientName.trim(),
          clientEmail: clientEmail.trim(),
          confirmNativePayment: true,
        }),
      });

      if (res.paymentUrl && !res.unlocked) {
        setStripeUrl(res.paymentUrl);
        return;
      }

      setPaidMessage(
        `Unlocked (${res.title || activeAmountLabel}) · Invoice ${res.invoiceId} settled.`
      );
      notifyWorkspaceUpdated('all');
      onUnlocked?.(res.entitlements);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#232327] border border-[#8A003C]/70 rounded-xl p-6 max-w-2xl mx-auto space-y-5">
      <div className="flex items-start gap-3 border-b border-white/10 pb-4">
        <div className="p-2.5 rounded-lg bg-[#8A003C]/25 border border-[#8A003C]/60 text-[#FF80AB] shrink-0">
          <Lock className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="space-y-1 min-w-0">
          <div className="font-mono-tabular text-[11px] font-semibold text-[#FF80AB]">
            PRICE WALL · PAID LICENSE REQUIRED
          </div>
          <h2 className="font-display text-lg font-bold text-[#E0E0E0]">
            {title || singleOption.label}
          </h2>
          <p className="text-xs text-[#E0E0E0]/75 leading-relaxed">
            {subtitle ||
              pluginSku?.valueHeadline ||
              featureSku?.description ||
              'Unlock this module individually or select an all-in-one tier below to enter.'}
          </p>
        </div>
      </div>

      {/* Purchase Options */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <button
          type="button"
          onClick={() => setSelectedChoice('single')}
          className={`text-start rounded-lg border p-3 transition-colors cursor-pointer ${
            selectedChoice === 'single'
              ? 'border-[#00B8D4] bg-[#00B8D4]/10'
              : 'border-white/10 bg-[#1A1A1D] hover:border-white/25'
          }`}
        >
          <div className="text-[11px] text-[#B39DDB]">Single Unlock</div>
          <div className="font-semibold text-[#E0E0E0] mt-0.5 truncate">
            {pluginSku ? pluginSku.id : featureSku?.title.split(' ')[0]}
          </div>
          <div className="font-mono-tabular text-base font-bold text-[#00B8D4] mt-1">
            {singleOption.priceLabel}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedChoice('plan')}
          className={`text-start rounded-lg border p-3 transition-colors cursor-pointer ${
            selectedChoice === 'plan'
              ? 'border-[#00B8D4] bg-[#00B8D4]/10'
              : 'border-white/10 bg-[#1A1A1D] hover:border-white/25'
          }`}
        >
          <div className="text-[11px] text-[#B39DDB]">Monthly Tier</div>
          <div className="font-semibold text-[#E0E0E0] mt-0.5 truncate">
            {recommendedPlan.name}
          </div>
          <div className="font-mono-tabular text-base font-bold text-[#00B8D4] mt-1">
            ${recommendedPlan.price}
            {recommendedPlan.billingLabel}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSelectedChoice('enterprise')}
          className={`text-start rounded-lg border p-3 transition-colors cursor-pointer ${
            selectedChoice === 'enterprise'
              ? 'border-[#00B8D4] bg-[#00B8D4]/10'
              : 'border-white/10 bg-[#1A1A1D] hover:border-white/25'
          }`}
        >
          <div className="text-[11px] text-[#B39DDB]">All 43 Plugins Bundle</div>
          <div className="font-semibold text-[#E0E0E0] mt-0.5 truncate">
            Enterprise Annual
          </div>
          <div className="font-mono-tabular text-base font-bold text-[#00B8D4] mt-1">
            ${enterpriseBundle.annualPrice.toLocaleString()}/yr
          </div>
        </button>
      </div>

      {/* Payment Box Form */}
      <form onSubmit={handlePayUnlock} className="space-y-3 bg-[#1A1A1D] border border-white/10 rounded-lg p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] text-[#B39DDB] mb-1">
              Account / Billing Name
            </label>
            <input
              type="text"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              className="w-full rounded-md bg-[#232327] border border-white/15 px-3 py-2 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#B39DDB] mb-1">
              Receipt Email (Optional)
            </label>
            <input
              type="email"
              value={clientEmail}
              onChange={(e) => setClientEmail(e.target.value)}
              placeholder="billing@company.com"
              className="w-full rounded-md bg-[#232327] border border-white/15 px-3 py-2 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#2d78d6] hover:bg-[#256bb1] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <CreditCard className="w-4 h-4" aria-hidden="true" />
            <span>
              {submitting ? 'Processing Payment...' : `Pay & Unlock Now (${activeAmountLabel})`}
            </span>
          </button>

          {onOpenFullStore && (
            <button
              type="button"
              onClick={onOpenFullStore}
              className="px-3.5 py-2.5 rounded-lg border border-white/15 text-xs font-medium text-[#00B8D4] hover:border-[#00B8D4] cursor-pointer whitespace-nowrap"
            >
              View All SKUs &amp; Bundles
            </button>
          )}
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-[#8A003C] bg-[#8A003C]/20 p-3 text-xs text-[#FF80AB]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {stripeUrl && (
        <a
          href={stripeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#00B8D4] text-[#1A1A1D] text-xs font-semibold"
        >
          <span>Complete Stripe Payment</span>
          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
      )}

      {paidMessage && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-[#4ADE80]/40 bg-[#4ADE80]/10 p-3 text-xs text-[#4ADE80]"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{paidMessage}</span>
        </div>
      )}
    </div>
  );
};

export interface AllItemsPaywallCatalogProps {
  token?: string | null;
  entitlements: OrgEntitlementSummary | null;
  onUnlocked?: (next?: OrgEntitlementSummary) => void;
}

export const AllItemsPaywallCatalog: React.FC<AllItemsPaywallCatalogProps> = ({
  token,
  entitlements,
  onUnlocked,
}) => {
  const [cartItems, setCartItems] = useState<PaywallCheckoutItemInput[]>([]);
  const [search, setSearch] = useState('');
  const [clientName, setClientName] = useState('ARTEX Security Workspace');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const unlockedFeatures = new Set(entitlements?.unlockedFeatures || []);
  const unlockedPlugins = new Set(entitlements?.unlockedPlugins || []);
  const unlockedBundles = new Set(entitlements?.unlockedBundles || []);
  const activePlan = entitlements?.plan || 'free';

  const hasItem = (type: PaywallCheckoutItemInput['type'], id: string) =>
    cartItems.some((c) => c.type === type && c.id === id);

  const toggleCartItem = (item: PaywallCheckoutItemInput) => {
    setNotice(null);
    setError(null);
    setCartItems((prev) =>
      prev.some((c) => c.type === item.type && c.id === item.id)
        ? prev.filter((c) => !(c.type === item.type && c.id === item.id))
        : [...prev, item]
    );
  };

  const cartSummary = useMemo(() => {
    let total = 0;
    const labels: string[] = [];
    for (const item of cartItems) {
      if (item.type === 'plan') {
        const p = PLAN_PRICING_SKUS.find((s) => s.id === item.id);
        if (p) {
          total += p.price;
          labels.push(`${p.name} ($${p.price})`);
        }
      } else if (item.type === 'bundle') {
        const b = SECURE_STACK_BUNDLES.find((s) => s.id === item.id);
        if (b) {
          total += b.annualPrice;
          labels.push(`${b.name} ($${b.annualPrice})`);
        }
      } else if (item.type === 'feature') {
        const f = STANDALONE_FEATURE_SKUS.find((s) => s.id === item.id);
        if (f) {
          total += f.price;
          labels.push(`${f.title} ($${f.price})`);
        }
      } else if (item.type === 'addon') {
        const a = SLA_ADDON_SKUS.find((s) => s.id === item.id);
        if (a) {
          total += a.price;
          labels.push(`${a.name} ($${a.price})`);
        }
      } else if (item.type === 'plugin') {
        const pl = SECURE_STACK_PLUGINS.find((s) => s.id === item.id);
        if (pl) {
          total += pl.annualPrice;
          labels.push(`${pl.id} ($${pl.annualPrice})`);
        }
      }
    }
    return { total, labels };
  }, [cartItems]);

  const filteredPlugins = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return SECURE_STACK_PLUGINS;
    return SECURE_STACK_PLUGINS.filter(
      (p) =>
        p.id.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.categoryLabel.toLowerCase().includes(q)
    );
  }, [search]);

  const handleCheckoutCart = async (itemsToBuy: PaywallCheckoutItemInput[]) => {
    setError(null);
    setNotice(null);
    if (itemsToBuy.length === 0) return;
    if (!token) {
      setError('Sign in first to unlock paid SKUs and record your license.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<CheckoutResponse>('/paywall/checkout', token, {
        method: 'POST',
        body: JSON.stringify({
          items: itemsToBuy,
          clientName: clientName.trim(),
          confirmNativePayment: true,
        }),
      });
      setCartItems([]);
      setNotice(
        `Unlocked ${itemsToBuy.length} SKU(s) · $${res.amount.toLocaleString()} settled (Invoice ${res.invoiceId}).`
      );
      notifyWorkspaceUpdated('all');
      onUnlocked?.(res.entitlements);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header + Floating Checkout Summary */}
      <div className="bg-[#232327] border border-white/10 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#00B8D4]" aria-hidden="true" />
            <h3 className="font-display text-lg font-bold text-[#E0E0E0]">
              Price Wall Catalog — Every Tier, Bundle, Feature &amp; Single Plugin
            </h3>
          </div>
          <p className="text-xs text-[#B39DDB]">
            Active Plan: <span className="font-mono-tabular text-[#00B8D4]">{activePlan}</span> ·
            Unlocked Plugins:{' '}
            <span className="font-mono-tabular text-[#4ADE80]">
              {unlockedPlugins.size}/{SECURE_STACK_PLUGINS.length}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            aria-label="Billing Name"
            placeholder="Billing / Org Name"
            className="rounded-lg bg-[#1A1A1D] border border-white/15 px-3 py-2 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
          />
          <button
            type="button"
            disabled={submitting || cartItems.length === 0}
            onClick={() => void handleCheckoutCart(cartItems)}
            className="px-4 py-2 rounded-lg bg-[#2d78d6] hover:bg-[#256bb1] disabled:opacity-45 text-white text-xs font-semibold whitespace-nowrap cursor-pointer font-mono-tabular"
          >
            {submitting
              ? 'Unlocking...'
              : `Pay & Unlock Cart (${cartItems.length} · $${cartSummary.total.toLocaleString()})`}
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-[#4ADE80]/40 bg-[#4ADE80]/10 p-3.5 text-xs text-[#4ADE80]"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-[#8A003C] bg-[#8A003C]/20 p-3.5 text-xs text-[#FF80AB]"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* 1. Monthly Plans + SLA Add-ons */}
      <section className="space-y-3">
        <h4 className="text-xs font-semibold text-[#B39DDB]">Monthly Tiers &amp; SLA Add-ons</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {PLAN_PRICING_SKUS.map((plan) => {
            const owned = activePlan === plan.id;
            const inCart = hasItem('plan', plan.id);
            return (
              <div
                key={plan.id}
                className={`bg-[#232327] border rounded-xl p-4 flex flex-col justify-between gap-3 ${
                  owned ? 'border-[#4ADE80]/60' : 'border-white/10'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#E0E0E0]">{plan.name}</span>
                    <span className="font-mono-tabular text-[#00B8D4] font-semibold">
                      ${plan.price}
                      {plan.billingLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#E0E0E0]/70 mt-1">{plan.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={owned || submitting}
                    onClick={() => void handleCheckoutCart([{ type: 'plan', id: plan.id }])}
                    className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      owned
                        ? 'bg-[#4ADE80]/15 text-[#4ADE80] cursor-default'
                        : 'bg-[#8A003C] hover:bg-[#00B8D4] hover:text-[#1A1A1D] text-white'
                    }`}
                  >
                    {owned ? 'Unlocked' : `Unlock $${plan.price}`}
                  </button>
                  {!owned && (
                    <button
                      type="button"
                      onClick={() => toggleCartItem({ type: 'plan', id: plan.id })}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                        inCart
                          ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                          : 'border-white/15 text-[#E0E0E0]/75'
                      }`}
                    >
                      {inCart ? 'In Cart' : '+ Cart'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {SLA_ADDON_SKUS.map((addon) => {
            const inCart = hasItem('addon', addon.id);
            return (
              <div
                key={addon.id}
                className="bg-[#232327] border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#E0E0E0]">{addon.name}</span>
                    <span className="font-mono-tabular text-[#00B8D4] font-semibold">
                      +${addon.price}
                      {addon.billingLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#E0E0E0]/70 mt-1">{addon.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleCheckoutCart([{ type: 'addon', id: addon.id }])}
                    className="flex-1 py-1.5 px-3 rounded-lg bg-[#8A003C] hover:bg-[#00B8D4] hover:text-[#1A1A1D] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Add SLA +${addon.price}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleCartItem({ type: 'addon', id: addon.id })}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                      inCart
                        ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                        : 'border-white/15 text-[#E0E0E0]/75'
                    }`}
                  >
                    {inCart ? 'In Cart' : '+ Cart'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Standalone Workspace Feature Gates */}
      <section className="space-y-3">
        <h4 className="text-xs font-semibold text-[#B39DDB]">
          Individual Workspace Module Price Walls (À-la-Carte)
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {STANDALONE_FEATURE_SKUS.map((feat) => {
            const owned = unlockedFeatures.has(feat.id);
            const inCart = hasItem('feature', feat.id);
            return (
              <div
                key={feat.id}
                className={`bg-[#232327] border rounded-xl p-4 flex flex-col justify-between gap-3 ${
                  owned ? 'border-[#4ADE80]/60' : 'border-white/10'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#E0E0E0]">{feat.title}</span>
                    <span className="font-mono-tabular text-[#00B8D4] font-semibold shrink-0">
                      ${feat.price}
                      {feat.billingLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#E0E0E0]/70 mt-1">{feat.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={owned || submitting}
                    onClick={() => void handleCheckoutCart([{ type: 'feature', id: feat.id }])}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      owned
                        ? 'bg-[#4ADE80]/15 text-[#4ADE80] cursor-default'
                        : 'bg-[#8A003C] hover:bg-[#00B8D4] hover:text-[#1A1A1D] text-white'
                    }`}
                  >
                    {owned ? (
                      <>
                        <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Unlocked</span>
                      </>
                    ) : (
                      <span>Buy ${feat.price}</span>
                    )}
                  </button>
                  {!owned && (
                    <button
                      type="button"
                      onClick={() => toggleCartItem({ type: 'feature', id: feat.id })}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                        inCart
                          ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                          : 'border-white/15 text-[#E0E0E0]/75'
                      }`}
                    >
                      {inCart ? 'In Cart' : '+ Cart'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Annual Bundles */}
      <section className="space-y-3">
        <h4 className="text-xs font-semibold text-[#B39DDB]">Annual Fixed-Price Plugin Bundles</h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {SECURE_STACK_BUNDLES.map((bundle) => {
            const owned = unlockedBundles.has(bundle.id);
            const inCart = hasItem('bundle', bundle.id);
            return (
              <div
                key={bundle.id}
                className={`bg-[#232327] border rounded-xl p-4 flex flex-col justify-between gap-3 ${
                  owned ? 'border-[#4ADE80]/60' : 'border-white/10'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#E0E0E0]">{bundle.name}</span>
                    <span className="font-mono-tabular text-[#00B8D4] font-bold">
                      ${bundle.annualPrice.toLocaleString()}/yr
                    </span>
                  </div>
                  <div className="text-[11px] text-[#B39DDB] mt-0.5">{bundle.pluginCountLabel}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={owned || submitting}
                    onClick={() => void handleCheckoutCart([{ type: 'bundle', id: bundle.id }])}
                    className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      owned
                        ? 'bg-[#4ADE80]/15 text-[#4ADE80] cursor-default'
                        : 'bg-[#8A003C] hover:bg-[#00B8D4] hover:text-[#1A1A1D] text-white'
                    }`}
                  >
                    {owned ? 'Bundle Active' : `Buy $${bundle.annualPrice.toLocaleString()}`}
                  </button>
                  {!owned && (
                    <button
                      type="button"
                      onClick={() => toggleCartItem({ type: 'bundle', id: bundle.id })}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                        inCart
                          ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                          : 'border-white/15 text-[#E0E0E0]/75'
                      }`}
                    >
                      {inCart ? 'In Cart' : '+ Cart'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. All 43 Single Security Plugins */}
      <section className="bg-[#232327] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="font-display text-sm font-bold text-[#E0E0E0]">
              Single Security Plugin Price Wall ({SECURE_STACK_PLUGINS.length} Individual SKUs)
            </h4>
            <p className="text-xs text-[#B39DDB] mt-0.5">
              Unlock any single plugin à-la-carte ($30 Core · $45 Mid-Grade · $70 Premium / yr)
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search
              className="w-3.5 h-3.5 text-[#E0E0E0]/50 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search single plugin..."
              className="w-full rounded-lg bg-[#1A1A1D] border border-white/15 pl-8 pr-3 py-1.5 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 max-h-[460px] overflow-y-auto pr-1">
          {filteredPlugins.map((pl) => {
            const owned = unlockedPlugins.has(pl.id);
            const inCart = hasItem('plugin', pl.id);
            return (
              <div
                key={pl.id}
                className={`rounded-lg border p-3 flex flex-col justify-between gap-2 ${
                  owned
                    ? 'bg-[#4ADE80]/[0.05] border-[#4ADE80]/40'
                    : 'bg-[#1A1A1D] border-white/10'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-tabular font-semibold text-[#E0E0E0] truncate">
                      {pl.id}
                    </span>
                    <span className="font-mono-tabular text-[#00B8D4] shrink-0">
                      ${pl.annualPrice}/yr
                    </span>
                  </div>
                  <p className="text-[11px] text-[#E0E0E0]/65 line-clamp-1 mt-0.5">
                    {pl.valueHeadline}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={owned || submitting}
                    onClick={() => void handleCheckoutCart([{ type: 'plugin', id: pl.id }])}
                    className={`flex-1 py-1 px-2.5 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                      owned
                        ? 'bg-[#4ADE80]/15 text-[#4ADE80] cursor-default'
                        : 'bg-[#8A003C] hover:bg-[#00B8D4] hover:text-[#1A1A1D] text-white'
                    }`}
                  >
                    {owned ? 'Unlocked' : `Buy $${pl.annualPrice}`}
                  </button>
                  {!owned && (
                    <button
                      type="button"
                      onClick={() => toggleCartItem({ type: 'plugin', id: pl.id })}
                      className={`px-2 py-1 rounded border text-[11px] cursor-pointer ${
                        inCart
                          ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                          : 'border-white/15 text-[#E0E0E0]/75'
                      }`}
                    >
                      {inCart ? 'Added' : '+ Cart'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
