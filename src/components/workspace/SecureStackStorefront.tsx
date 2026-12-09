import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingCart,
} from 'lucide-react';
import type { PlanId } from '../../i18n/translations';
import { apiRequest } from '../../lib/api';
import { notifyWorkspaceUpdated } from '../../lib/workspaceBridge';
import type { PluginCategory, PluginId } from '../../shared/plugins';
import type {
  OrgEntitlementSummary,
  PaywallCheckoutItemInput,
} from '../../shared/entitlements';
import { PriceWallGate } from './PriceWallGate';
import {
  buildWhiteLabelStorefrontHtml,
  DEFAULT_WHITE_LABEL_CONFIG,
  SECURE_STACK_BUNDLES,
  SECURE_STACK_PLUGINS,
  SecureStackBundleId,
  WHITE_LABEL_PALETTES,
  WhiteLabelStorefrontConfig,
} from '../../shared/secureStackCatalog';

export interface SecureStackStorefrontProps {
  mode: 'bundles' | 'whitelabel';
  token?: string | null;
  entitlements?: OrgEntitlementSummary | null;
  onUnlocked?: (next?: OrgEntitlementSummary) => void;
  onActivatePlan?: (planId: PlanId) => Promise<void> | void;
}

const WHITE_LABEL_STORAGE_KEY = 'artex_whitelabel_storefront_v1';

const BUNDLE_TO_PLAN_ID: Record<SecureStackBundleId, PlanId> = {
  starter: 'core-essential',
  growth: 'core-integrations',
  enterprise: 'core-enterprise',
};

const CATEGORY_OPTIONS: Array<{ id: 'all' | PluginCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'recon', label: 'Recon' },
  { id: 'security', label: 'Security' },
  { id: 'audit', label: 'Audit' },
  { id: 'governance', label: 'Governance' },
  { id: 'automation', label: 'Automation' },
  { id: 'reverse-engineering', label: 'Reverse Eng.' },
];

const PALETTE_SWATCH_CLASSES: Record<1 | 2 | 3, string> = {
  1: 'bg-[#2d78d6]',
  2: 'bg-[#ff9800]',
  3: 'bg-[#7e57c2]',
};

const PALETTE_PREVIEW_CLASSES: Record<
  1 | 2 | 3,
  {
    outerBg: string;
    surfaceBg: string;
    primaryBg: string;
    primaryText: string;
    primaryBorder: string;
    secondaryBg: string;
    accentText: string;
  }
> = {
  1: {
    outerBg: 'bg-[#f3f5f9]',
    surfaceBg: 'bg-white',
    primaryBg: 'bg-[#2d78d6] hover:bg-[#256bb1] text-white',
    primaryText: 'text-[#2d78d6]',
    primaryBorder: 'border-[#2d78d6]',
    secondaryBg: 'bg-[#f3f5f9]',
    accentText: 'text-[#38c172]',
  },
  2: {
    outerBg: 'bg-[#fff3e0]',
    surfaceBg: 'bg-white',
    primaryBg: 'bg-[#ff9800] hover:bg-[#e65100] text-white',
    primaryText: 'text-[#e65100]',
    primaryBorder: 'border-[#ff9800]',
    secondaryBg: 'bg-[#fff3e0]',
    accentText: 'text-[#f57c00]',
  },
  3: {
    outerBg: 'bg-[#f3e6ff]',
    surfaceBg: 'bg-white',
    primaryBg: 'bg-[#7e57c2] hover:bg-[#5e35b1] text-white',
    primaryText: 'text-[#7e57c2]',
    primaryBorder: 'border-[#7e57c2]',
    secondaryBg: 'bg-[#f3e6ff]',
    accentText: 'text-[#6a47c1]',
  },
};

function loadInitialWhiteLabelConfig(): WhiteLabelStorefrontConfig {
  if (typeof window === 'undefined') return DEFAULT_WHITE_LABEL_CONFIG;
  try {
    const raw = window.localStorage.getItem(WHITE_LABEL_STORAGE_KEY);
    if (!raw) return DEFAULT_WHITE_LABEL_CONFIG;
    const parsed = JSON.parse(raw) as Partial<WhiteLabelStorefrontConfig>;
    const paletteId =
      parsed.paletteId === 2 || parsed.paletteId === 3 ? parsed.paletteId : 1;
    return {
      companyName:
        typeof parsed.companyName === 'string' && parsed.companyName.trim()
          ? parsed.companyName
          : DEFAULT_WHITE_LABEL_CONFIG.companyName,
      checkoutUrl:
        typeof parsed.checkoutUrl === 'string'
          ? parsed.checkoutUrl
          : DEFAULT_WHITE_LABEL_CONFIG.checkoutUrl,
      iconUrl: typeof parsed.iconUrl === 'string' ? parsed.iconUrl : '',
      paletteId,
      showAddOnCart:
        typeof parsed.showAddOnCart === 'boolean'
          ? parsed.showAddOnCart
          : DEFAULT_WHITE_LABEL_CONFIG.showAddOnCart,
    };
  } catch {
    return DEFAULT_WHITE_LABEL_CONFIG;
  }
}

interface CreatedInvoiceResult {
  id: string;
  title: string;
  amount: number;
  status: 'draft' | 'sent' | 'paid' | 'void';
  paymentUrl?: string;
}

export const SecureStackStorefront: React.FC<SecureStackStorefrontProps> = ({
  mode,
  token,
  entitlements,
  onUnlocked,
  onActivatePlan,
}) => {
  // Bundles & 43-Plugin Matrix state
  const [selectedBundleId, setSelectedBundleId] = useState<SecureStackBundleId | null>('growth');
  const [selectedAddOns, setSelectedAddOns] = useState<PluginId[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | PluginCategory>('all');
  const [tierFilter, setTierFilter] = useState<'all' | SecureStackBundleId>('all');

  // Checkout state
  const [buyerName, setBuyerName] = useState('ARTEX Security Workspace');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [recordAsPaid, setRecordAsPaid] = useState(false);
  const [syncPlatformPlan, setSyncPlatformPlan] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [createdInvoice, setCreatedInvoice] = useState<CreatedInvoiceResult | null>(null);
  const [markingPaid, setMarkingPaid] = useState(false);

  // White-label customizer state
  const [wlConfig, setWlConfig] = useState<WhiteLabelStorefrontConfig>(
    loadInitialWhiteLabelConfig
  );
  const [copiedHtml, setCopiedHtml] = useState(false);

  // Hydrate initial bundle & add-ons from URL query parameters (?bundle=...&addons=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const hashParts = window.location.hash.split('?');
      const hashParams = new URLSearchParams(hashParts[1] || '');
      const bundleParam = searchParams.get('bundle') || hashParams.get('bundle');
      const addonsParam = searchParams.get('addons') || hashParams.get('addons');

      if (
        bundleParam === 'starter' ||
        bundleParam === 'growth' ||
        bundleParam === 'enterprise'
      ) {
        setSelectedBundleId(bundleParam);
      }
      if (addonsParam) {
        const validSet = new Set<string>(SECURE_STACK_PLUGINS.map((p) => p.id));
        const parsedAddons = addonsParam
          .split(',')
          .map((item) => item.trim())
          .filter((item): item is PluginId => validSet.has(item));
        if (parsedAddons.length > 0) {
          setSelectedAddOns(parsedAddons);
        }
      }
    } catch {
      // Ignore malformed query strings
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(WHITE_LABEL_STORAGE_KEY, JSON.stringify(wlConfig));
    } catch {
      // Ignore storage write errors
    }
  }, [wlConfig]);

  const selectedBundle = useMemo(
    () => SECURE_STACK_BUNDLES.find((b) => b.id === selectedBundleId) || null,
    [selectedBundleId]
  );

  const includedSet = useMemo(() => {
    return new Set<PluginId>(selectedBundle ? selectedBundle.pluginIds : []);
  }, [selectedBundle]);

  const effectiveAddOns = useMemo(
    () => selectedAddOns.filter((id) => !includedSet.has(id)),
    [selectedAddOns, includedSet]
  );

  const addOnDetails = useMemo(
    () =>
      effectiveAddOns
        .map((id) => SECURE_STACK_PLUGINS.find((p) => p.id === id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item)),
    [effectiveAddOns]
  );

  const addOnsTotal = useMemo(
    () => addOnDetails.reduce((sum, item) => sum + item.annualPrice, 0),
    [addOnDetails]
  );

  const grandTotalAnnual = (selectedBundle?.annualPrice || 0) + addOnsTotal;

  const fullAlaCarteSum = useMemo(
    () => SECURE_STACK_PLUGINS.reduce((sum, p) => sum + p.annualPrice, 0),
    []
  );

  const filteredPlugins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SECURE_STACK_PLUGINS.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (tierFilter !== 'all' && p.bundleTier !== tierFilter) return false;
      if (!q) return true;
      return (
        p.id.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.categoryLabel.toLowerCase().includes(q) ||
        p.valueHeadline.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, categoryFilter, tierFilter]);

  const toggleAddOn = (pluginId: PluginId) => {
    if (includedSet.has(pluginId)) return;
    setSelectedAddOns((prev) =>
      prev.includes(pluginId)
        ? prev.filter((id) => id !== pluginId)
        : [...prev, pluginId]
    );
  };

  const handleSelectBundle = (bundleId: SecureStackBundleId) => {
    setSelectedBundleId((prev) => (prev === bundleId ? null : bundleId));
    setCreatedInvoice(null);
    setCheckoutError(null);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);
    setCreatedInvoice(null);

    if (grandTotalAnnual <= 0) {
      setCheckoutError('Select a fixed-price bundle or at least one add-on plugin.');
      return;
    }

    if (!token) {
      setCheckoutError('Sign in to generate and record a live workspace invoice.');
      return;
    }

    const clientName = buyerName.trim() || 'ARTEX Security Workspace';
    const parts: string[] = [];
    if (selectedBundle) {
      parts.push(`Secure-Stack ${selectedBundle.name}`);
    }
    if (addOnDetails.length > 0) {
      parts.push(
        addOnDetails.length <= 3
          ? `Add-ons: ${addOnDetails.map((a) => a.id).join(', ')}`
          : `+ ${addOnDetails.length} Add-on Plugins`
      );
    }
    const invoiceTitle = parts.join(' · ') || 'Secure-Stack Custom Quote';
    const dueDate = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);

    setSubmitting(true);
    try {
      if (recordAsPaid) {
        const items: PaywallCheckoutItemInput[] = [];
        if (selectedBundle) {
          items.push({ type: 'bundle', id: selectedBundle.id });
        }
        for (const addon of addOnDetails) {
          items.push({ type: 'plugin', id: addon.id });
        }
        const paidRes = await apiRequest<{
          invoiceId: string;
          title?: string;
          amount: number;
          status: 'draft' | 'sent' | 'paid' | 'void';
          entitlements?: OrgEntitlementSummary;
        }>('/paywall/checkout', token, {
          method: 'POST',
          body: JSON.stringify({
            items,
            clientName,
            clientEmail: buyerEmail.trim(),
            confirmNativePayment: true,
          }),
        });
        if (selectedBundle && syncPlatformPlan && onActivatePlan) {
          await onActivatePlan(BUNDLE_TO_PLAN_ID[selectedBundle.id]);
        }
        setCreatedInvoice({
          id: paidRes.invoiceId,
          title: paidRes.title || invoiceTitle,
          amount: paidRes.amount,
          status: 'paid',
        });
        notifyWorkspaceUpdated('all');
        onUnlocked?.(paidRes.entitlements);
      } else {
        const created = await apiRequest<{
          id: string;
          title: string;
          amount: number;
          status: 'draft' | 'sent' | 'paid' | 'void';
        }>('/business/invoices', token, {
          method: 'POST',
          body: JSON.stringify({
            clientName,
            clientEmail: buyerEmail.trim(),
            title: invoiceTitle,
            amount: grandTotalAnnual,
            currency: 'USD',
            status: 'sent',
            dueDate,
          }),
        });

        let paymentUrl: string | undefined;
        try {
          const checkoutRes = await apiRequest<{ paymentUrl?: string }>(
            `/business/invoices/${encodeURIComponent(created.id)}/checkout`,
            token,
            { method: 'POST' }
          );
          if (checkoutRes.paymentUrl) {
            paymentUrl = checkoutRes.paymentUrl;
          }
        } catch {
          // Stripe key not configured — invoice remains recorded natively in Business Ops
        }

        setCreatedInvoice({
          id: created.id,
          title: created.title,
          amount: created.amount,
          status: created.status,
          paymentUrl,
        });
        notifyWorkspaceUpdated('business');
      }
    } catch (err) {
      setCheckoutError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkCreatedInvoicePaid = async () => {
    if (!token || !createdInvoice || createdInvoice.status === 'paid') return;
    setMarkingPaid(true);
    setCheckoutError(null);
    try {
      await apiRequest(`/business/invoices/${encodeURIComponent(createdInvoice.id)}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'paid' }),
      });
      if (selectedBundle && syncPlatformPlan && onActivatePlan) {
        await onActivatePlan(BUNDLE_TO_PLAN_ID[selectedBundle.id]);
      }
      setCreatedInvoice((prev) => (prev ? { ...prev, status: 'paid' } : null));
      notifyWorkspaceUpdated('business');
    } catch (err) {
      setCheckoutError((err as Error).message);
    } finally {
      setMarkingPaid(false);
    }
  };

  const generatedHtml = useMemo(
    () => buildWhiteLabelStorefrontHtml(wlConfig),
    [wlConfig]
  );

  const handleDownloadHtml = () => {
    const slug =
      wlConfig.companyName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || 'partner';
    const blob = new Blob([generatedHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `secure-stack-${slug}.html`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const handleCopyHtml = async () => {
    try {
      await navigator.clipboard.writeText(generatedHtml);
      setCopiedHtml(true);
      window.setTimeout(() => setCopiedHtml(false), 2000);
    } catch {
      setCopiedHtml(false);
    }
  };

  if (mode === 'whitelabel') {
    const activePalette =
      WHITE_LABEL_PALETTES.find((p) => p.id === wlConfig.paletteId) ||
      WHITE_LABEL_PALETTES[0];
    const previewStyle = PALETTE_PREVIEW_CLASSES[wlConfig.paletteId];

    return (
      <div className="space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h3 className="font-display text-xl font-bold text-[#E0E0E0]">
              White-Label Partner Storefront &amp; HTML Kit
            </h3>
            <p className="text-xs sm:text-sm text-[#B39DDB] mt-1">
              Customize your brand name, checkout target, and 3-palette scheme, then export a
              complete standalone HTML storefront containing all {SECURE_STACK_PLUGINS.length}{' '}
              plugins.
            </p>
          </div>
          <div className="font-mono-tabular text-xs text-[#00B8D4] shrink-0">
            Palette #{activePalette.id} · {activePalette.name}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Controls Column */}
          <div className="xl:col-span-5 bg-[#232327] border border-white/10 rounded-xl p-5 space-y-5">
            <div>
              <label className="block text-xs font-medium text-[#B39DDB] mb-1.5">
                Partner Brand / Company Name
              </label>
              <input
                type="text"
                value={wlConfig.companyName}
                onChange={(e) =>
                  setWlConfig((prev) => ({ ...prev, companyName: e.target.value }))
                }
                placeholder="e.g. Sentinel Cyber Partners"
                className="w-full rounded-lg bg-[#1A1A1D] border border-white/15 px-3 py-2 text-sm text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B39DDB] mb-1.5">
                Checkout Redirect URL
              </label>
              <input
                type="text"
                value={wlConfig.checkoutUrl}
                onChange={(e) =>
                  setWlConfig((prev) => ({ ...prev, checkoutUrl: e.target.value }))
                }
                placeholder="https://checkout.yourdomain.com/secure-stack"
                className="w-full rounded-lg bg-[#1A1A1D] border border-white/15 px-3 py-2 text-sm text-[#E0E0E0] font-mono-tabular focus:outline-none focus:border-[#00B8D4]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B39DDB] mb-1.5">
                Favicon / Brand Icon URL (Optional)
              </label>
              <input
                type="text"
                value={wlConfig.iconUrl}
                onChange={(e) =>
                  setWlConfig((prev) => ({ ...prev, iconUrl: e.target.value }))
                }
                placeholder="https://yourdomain.com/favicon.png"
                className="w-full rounded-lg bg-[#1A1A1D] border border-white/15 px-3 py-2 text-sm text-[#E0E0E0] font-mono-tabular focus:outline-none focus:border-[#00B8D4]"
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-[#B39DDB]">
                3-Color Storefront Palette
              </div>
              <div className="space-y-2">
                {WHITE_LABEL_PALETTES.map((palette) => {
                  const isActive = wlConfig.paletteId === palette.id;
                  return (
                    <button
                      key={palette.id}
                      type="button"
                      onClick={() =>
                        setWlConfig((prev) => ({ ...prev, paletteId: palette.id }))
                      }
                      className={`w-full text-start rounded-lg border px-3.5 py-2.5 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        isActive
                          ? 'bg-[#1A1A1D] border-[#00B8D4]'
                          : 'bg-[#1A1A1D]/60 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-4 h-4 rounded-sm shrink-0 ${PALETTE_SWATCH_CLASSES[palette.id]}`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#E0E0E0]">
                            {palette.id}. {palette.name}
                          </div>
                          <div className="text-[11px] text-[#E0E0E0]/65 truncate">
                            {palette.description}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-tabular text-[11px] text-[#00B8D4] shrink-0">
                        {palette.primary}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[#E0E0E0] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={wlConfig.showAddOnCart}
                onChange={(e) =>
                  setWlConfig((prev) => ({
                    ...prev,
                    showAddOnCart: e.target.checked,
                  }))
                }
                className="accent-[#00B8D4]"
              />
              <span>Include interactive 43-plugin add-on quote builder in export</span>
            </label>

            {token && entitlements && !entitlements.unlockedFeatures.includes('white-label-export') ? (
              <div className="pt-3 border-t border-white/10">
                <PriceWallGate
                  token={token}
                  feature="white-label-export"
                  title="Unlock White-Label HTML Exporter"
                  subtitle="Preview your partner storefront live above. Unlock White-Label ($499 setup or Enterprise) to download & copy the complete 43-plugin HTML bundle."
                  entitlements={entitlements}
                  onUnlocked={onUnlocked}
                />
              </div>
            ) : (
              <div className="pt-3 border-t border-white/10 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadHtml}
                  className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#00B8D4] text-[#1A1A1D] text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Download Standalone HTML</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyHtml}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#1A1A1D] border border-white/15 text-xs font-medium text-[#E0E0E0] hover:border-[#00B8D4] whitespace-nowrap cursor-pointer"
                >
                  {copiedHtml ? (
                    <Check className="w-4 h-4 text-[#00B8D4]" aria-hidden="true" />
                  ) : (
                    <Copy className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{copiedHtml ? 'Copied HTML' : 'Copy HTML'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setWlConfig(DEFAULT_WHITE_LABEL_CONFIG)}
                  aria-label="Reset white-label settings"
                  className="inline-flex items-center justify-center p-2.5 rounded-lg bg-[#1A1A1D] border border-white/15 text-[#E0E0E0]/75 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {/* Live Light-Mode Partner Storefront Preview */}
          <div className="xl:col-span-7 bg-[#232327] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 text-xs text-[#B39DDB]">
              <span>Live Storefront Preview ({generatedHtml.length.toLocaleString()} bytes standalone HTML)</span>
              <span className="font-mono-tabular text-[#00B8D4]">
                Routes to: {wlConfig.checkoutUrl || '#checkout'}
              </span>
            </div>

            <div className={`rounded-lg p-4 sm:p-5 border border-black/10 ${previewStyle.outerBg}`}>
              <div className={`rounded-lg border border-black/10 p-5 text-[#222222] space-y-5 ${previewStyle.surfaceBg}`}>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 pb-3">
                  <div className="font-bold text-sm text-[#222222]">
                    {wlConfig.companyName.trim() || 'Secure-Stack Partner'}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    {WHITE_LABEL_PALETTES.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setWlConfig((prev) => ({ ...prev, paletteId: p.id }))
                        }
                        className={`px-2 py-1 rounded border font-semibold cursor-pointer whitespace-nowrap ${
                          wlConfig.paletteId === p.id
                            ? previewStyle.primaryBg + ' border-transparent'
                            : 'bg-white text-[#222222] border-black/15'
                        }`}
                      >
                        {p.name.split(' ')[1]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="font-bold text-lg text-[#222222]">
                    Secure-Stack – All-In-One Security Platform
                  </h4>
                  <p className="text-xs text-[#526071] mt-1">
                    All {SECURE_STACK_PLUGINS.length} security, recon, compliance &amp; runtime
                    modules packaged under flat organization pricing with 30-day guarantee &amp; SSO.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {SECURE_STACK_BUNDLES.map((b) => (
                    <div
                      key={b.id}
                      className={`rounded-lg border p-3.5 flex flex-col justify-between gap-3 ${
                        b.id === 'growth' ? previewStyle.primaryBorder : 'border-black/15'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-[#222222]">{b.name}</div>
                        <div className="text-[11px] text-[#526071] mt-0.5">
                          {b.pluginCountLabel}
                        </div>
                        <div className={`font-mono-tabular text-lg font-bold mt-2 ${previewStyle.primaryText}`}>
                          ${b.annualPrice.toLocaleString()}/yr
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setWlConfig((prev) => ({ ...prev, showAddOnCart: true }))
                        }
                        className={`w-full py-1.5 px-2.5 rounded text-[11px] font-semibold cursor-pointer ${previewStyle.primaryBg}`}
                      >
                        Select {b.name.split(' ')[0]}
                      </button>
                    </div>
                  ))}
                </div>

                <div className={`rounded-lg p-3.5 border border-black/10 ${previewStyle.secondaryBg}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-[#222222]">
                        {wlConfig.showAddOnCart
                          ? `Interactive Quote Builder + All ${SECURE_STACK_PLUGINS.length}-Plugin Matrix Included`
                          : `Single-Click Annual Quote CTA + All ${SECURE_STACK_PLUGINS.length}-Plugin Matrix`}
                      </span>
                      <div className={`text-[11px] font-medium mt-0.5 ${previewStyle.accentText}`}>
                        Full HTML export embeds runtime palette switching and query-param cart handoff.
                      </div>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-[#526071]">
                      43 modules verified
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header & Flat-Org Summary */}
      <div className="bg-[#232327] border border-white/10 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#00B8D4] mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base font-bold text-[#E0E0E0]">
                Secure-Stack Annual Bundles · All {SECURE_STACK_PLUGINS.length} Plugins
              </h3>
              <span className="text-[#E0E0E0]/30" aria-hidden="true">·</span>
              <span className="font-mono-tabular text-xs text-[#00B8D4]">
                $749 – $2,999 / yr flat org license
              </span>
            </div>
            <p className="text-xs text-[#E0E0E0]/75 mt-1">
              Fixed-price annual bundles replace per-user guesswork. 30-day money-back guarantee,
              24/7 SLA, and SSO included (full à-la-carte value ${fullAlaCarteSum.toLocaleString()}/yr).
            </p>
          </div>
        </div>
        <div className="font-mono-tabular text-xs text-[#B39DDB] shrink-0">
          Current Selection: {grandTotalAnnual > 0 ? `$${grandTotalAnnual.toLocaleString()}/yr` : '$0'}
        </div>
      </div>

      {/* 3 Fixed-Price Annual Bundles */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {SECURE_STACK_BUNDLES.map((bundle) => {
          const isSelected = selectedBundleId === bundle.id;
          const bundleAlaCarteValue = bundle.pluginIds.reduce((sum, pid) => {
            const plugin = SECURE_STACK_PLUGINS.find((p) => p.id === pid);
            return sum + (plugin?.annualPrice || 0);
          }, 0);
          const savings = Math.max(0, bundleAlaCarteValue - bundle.annualPrice);

          return (
            <article
              key={bundle.id}
              className={`bg-[#232327] rounded-xl p-6 flex flex-col justify-between gap-5 border transition-colors ${
                isSelected ? 'border-[#00B8D4]' : 'border-white/10'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 text-xs text-[#B39DDB]">
                  <span>{bundle.pluginCountLabel}</span>
                  <span className="font-mono-tabular text-[#00B8D4]">
                    Value ${bundleAlaCarteValue.toLocaleString()}/yr
                  </span>
                </div>

                <div>
                  <h4 className="font-display text-xl font-bold text-[#E0E0E0]">
                    {bundle.name}
                  </h4>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="font-mono-tabular text-3xl font-bold text-[#00B8D4]">
                      ${bundle.annualPrice.toLocaleString()}
                    </span>
                    <span className="text-xs text-[#E0E0E0]/70">/ year flat</span>
                    {savings > 0 && (
                      <span className="font-mono-tabular text-xs text-[#B39DDB]">
                        (save ${savings.toLocaleString()})
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-xs text-[#E0E0E0]/80">{bundle.audience}</p>

                <ul className="space-y-2 border-t border-white/10 pt-4 text-xs text-[#E0E0E0]/85">
                  {bundle.highlights.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-[#00B8D4] font-mono-tabular" aria-hidden="true">
                        —
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => handleSelectBundle(bundle.id)}
                className={`w-full py-2.5 px-4 min-h-[42px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  isSelected
                    ? 'bg-[#00B8D4] text-[#1A1A1D]'
                    : 'bg-[#8A003C] text-white hover:bg-[#00B8D4] hover:text-[#1A1A1D]'
                }`}
              >
                {isSelected ? 'Selected Bundle (Click to Clear)' : `Select ${bundle.name}`}
              </button>
            </article>
          );
        })}
      </div>

      {/* Main Layout: 43-Plugin Matrix + Order & Checkout Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* All 43 Plugins Breakdown */}
        <section className="xl:col-span-8 bg-[#232327] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h4 className="font-display text-base font-bold text-[#E0E0E0]">
                All {SECURE_STACK_PLUGINS.length} Security Plugins – Value &amp; Add-On Breakdown
              </h4>
              <p className="text-xs text-[#B39DDB] mt-0.5">
                Showing {filteredPlugins.length} of {SECURE_STACK_PLUGINS.length} modules · Select
                any module outside your bundle as an annual add-on
              </p>
            </div>

            <div className="relative w-full md:w-64">
              <Search
                className="w-3.5 h-3.5 text-[#E0E0E0]/50 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter plugins or capabilities..."
                className="w-full rounded-lg bg-[#1A1A1D] border border-white/15 pl-8 pr-3 py-1.5 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
              />
            </div>
          </div>

          {/* Category + Tier Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-white/10">
            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_OPTIONS.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    categoryFilter === cat.id
                      ? 'bg-[#00B8D4] text-[#1A1A1D]'
                      : 'bg-[#1A1A1D] text-[#E0E0E0]/75 hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by bundle tier"
              value={tierFilter}
              onChange={(e) =>
                setTierFilter(e.target.value as 'all' | SecureStackBundleId)
              }
              className="rounded-md bg-[#1A1A1D] border border-white/15 px-2.5 py-1 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
            >
              <option value="all">All Bundle Tiers</option>
              <option value="starter">Starter (10)</option>
              <option value="growth">Growth (+15)</option>
              <option value="enterprise">Enterprise (+18)</option>
            </select>
          </div>

          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-xs text-start">
              <thead className="sticky top-0 bg-[#232327] z-10 border-b border-white/10 text-[#B39DDB]">
                <tr>
                  <th className="py-2.5 pe-3 text-start font-medium">Plugin</th>
                  <th className="py-2.5 pe-3 text-start font-medium">Category</th>
                  <th className="py-2.5 pe-3 text-start font-medium">Security Value</th>
                  <th className="py-2.5 pe-3 text-start font-medium">Tier</th>
                  <th className="py-2.5 pe-3 text-end font-medium">À-la-Carte</th>
                  <th className="py-2.5 text-end font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {filteredPlugins.map((plugin) => {
                  const isIncluded = includedSet.has(plugin.id);
                  const isAddOnSelected = effectiveAddOns.includes(plugin.id);
                  return (
                    <tr
                      key={plugin.id}
                      className={
                        isIncluded
                          ? 'bg-[#00B8D4]/[0.04]'
                          : isAddOnSelected
                            ? 'bg-[#8A003C]/15'
                            : 'hover:bg-white/[0.02]'
                      }
                    >
                      <td className="py-2.5 pe-3 align-top whitespace-nowrap">
                        <div className="font-mono-tabular font-semibold text-[#E0E0E0]">
                          {plugin.id}
                        </div>
                        <div className="text-[11px] text-[#E0E0E0]/60">{plugin.name}</div>
                      </td>
                      <td className="py-2.5 pe-3 align-top text-[#B39DDB] whitespace-nowrap">
                        {plugin.categoryLabel}
                      </td>
                      <td className="py-2.5 pe-3 align-top text-[#E0E0E0]/80 min-w-[220px]">
                        {plugin.valueHeadline}
                      </td>
                      <td className="py-2.5 pe-3 align-top capitalize text-[#E0E0E0]/75 whitespace-nowrap">
                        {plugin.bundleTier}
                      </td>
                      <td className="py-2.5 pe-3 align-top text-end font-mono-tabular text-[#00B8D4] whitespace-nowrap">
                        ${plugin.annualPrice}/yr
                      </td>
                      <td className="py-2.5 align-top text-end whitespace-nowrap">
                        {isIncluded ? (
                          <span className="font-mono-tabular text-[11px] text-[#00B8D4]">
                            Included
                          </span>
                        ) : (
                          <label className="inline-flex items-center justify-end gap-1.5 cursor-pointer text-[#E0E0E0]">
                            <input
                              type="checkbox"
                              checked={isAddOnSelected}
                              onChange={() => toggleAddOn(plugin.id)}
                              className="accent-[#00B8D4]"
                            />
                            <span className="text-[11px]">
                              {isAddOnSelected ? 'Added' : 'Add'}
                            </span>
                          </label>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredPlugins.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-xs text-[#E0E0E0]/60">
                      No plugins match the current search or filter criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Order & Live Invoice Checkout Panel */}
        <aside className="xl:col-span-4 bg-[#232327] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-[#00B8D4]" aria-hidden="true" />
              <h4 className="font-display text-sm font-bold text-[#E0E0E0]">
                Order &amp; Invoice Checkout
              </h4>
            </div>
            {(selectedBundle || effectiveAddOns.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedBundleId(null);
                  setSelectedAddOns([]);
                  setCreatedInvoice(null);
                }}
                className="text-[11px] text-[#B39DDB] hover:text-white cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#E0E0E0]/75">Base Bundle</span>
              <span className="font-mono-tabular font-semibold text-[#E0E0E0]">
                {selectedBundle
                  ? `${selectedBundle.name} ($${selectedBundle.annualPrice.toLocaleString()})`
                  : 'None (À la carte)'}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[#E0E0E0]/75">
                Discrete Add-ons ({addOnDetails.length})
              </span>
              <span className="font-mono-tabular font-semibold text-[#00B8D4]">
                ${addOnsTotal.toLocaleString()}
              </span>
            </div>

            {addOnDetails.length > 0 && (
              <div className="pt-1 space-y-1 max-h-32 overflow-y-auto border-t border-white/10">
                {addOnDetails.map((addon) => (
                  <div
                    key={addon.id}
                    className="flex items-center justify-between text-[11px] text-[#E0E0E0]/80"
                  >
                    <span className="font-mono-tabular truncate">{addon.id}</span>
                    <button
                      type="button"
                      onClick={() => toggleAddOn(addon.id)}
                      className="font-mono-tabular text-[#B39DDB] hover:text-white cursor-pointer shrink-0"
                    >
                      ${addon.annualPrice} ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2.5 border-t border-white/10 flex items-baseline justify-between">
              <span className="font-semibold text-[#E0E0E0]">Annual Total</span>
              <span className="font-mono-tabular text-2xl font-bold text-[#00B8D4]">
                ${grandTotalAnnual.toLocaleString()}
              </span>
            </div>
          </div>

          <form onSubmit={handleCreateOrder} className="space-y-3 pt-2 border-t border-white/10">
            <div>
              <label className="block text-[11px] text-[#B39DDB] mb-1">
                Organization / Client Name
              </label>
              <input
                type="text"
                required
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                className="w-full rounded-lg bg-[#1A1A1D] border border-white/15 px-3 py-2 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[#B39DDB] mb-1">
                Billing Email (Optional)
              </label>
              <input
                type="email"
                value={buyerEmail}
                onChange={(e) => setBuyerEmail(e.target.value)}
                placeholder="finance@company.com"
                className="w-full rounded-lg bg-[#1A1A1D] border border-white/15 px-3 py-2 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-[#E0E0E0]/85 cursor-pointer">
              <input
                type="checkbox"
                checked={recordAsPaid}
                onChange={(e) => setRecordAsPaid(e.target.checked)}
                className="accent-[#00B8D4]"
              />
              <span>Record invoice as settled &amp; paid immediately</span>
            </label>

            {selectedBundle && onActivatePlan && (
              <label className="flex items-center gap-2 text-xs text-[#E0E0E0]/85 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncPlatformPlan}
                  onChange={(e) => setSyncPlatformPlan(e.target.checked)}
                  className="accent-[#00B8D4]"
                />
                <span>Activate matching ARTEX tier when settled</span>
              </label>
            )}

            <button
              type="submit"
              disabled={submitting || grandTotalAnnual <= 0}
              className="w-full py-2.5 px-4 min-h-[42px] rounded-lg bg-[#8A003C] text-white hover:bg-[#00B8D4] hover:text-[#1A1A1D] disabled:opacity-50 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              {submitting
                ? 'Creating Invoice...'
                : recordAsPaid
                  ? `Record Paid Order ($${grandTotalAnnual.toLocaleString()})`
                  : `Create Invoice & Checkout ($${grandTotalAnnual.toLocaleString()})`}
            </button>
          </form>

          {checkoutError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-[#8A003C] bg-[#8A003C]/20 p-3 text-xs text-[#FF80AB]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{checkoutError}</span>
            </div>
          )}

          {createdInvoice && (
            <div
              role="status"
              className="rounded-lg border border-[#00B8D4]/40 bg-[#00B8D4]/10 p-3.5 space-y-2.5 text-xs text-[#E0E0E0]"
            >
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#00B8D4] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="font-semibold">
                    Invoice Recorded ({createdInvoice.status.toUpperCase()})
                  </div>
                  <div className="text-[11px] text-[#E0E0E0]/80 mt-0.5">
                    {createdInvoice.title} · ${createdInvoice.amount.toLocaleString()}
                  </div>
                  <div className="font-mono-tabular text-[11px] text-[#00B8D4] mt-0.5">
                    ID: {createdInvoice.id}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {createdInvoice.paymentUrl && (
                  <a
                    href={createdInvoice.paymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#00B8D4] text-[#1A1A1D] font-semibold whitespace-nowrap"
                  >
                    <span>Pay via Stripe</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}

                {createdInvoice.status !== 'paid' && (
                  <button
                    type="button"
                    disabled={markingPaid}
                    onClick={handleMarkCreatedInvoicePaid}
                    className="px-3 py-1.5 rounded-md bg-[#1A1A1D] border border-white/15 text-[#E0E0E0] hover:border-[#00B8D4] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {markingPaid ? 'Updating...' : 'Mark Paid Natively'}
                  </button>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
