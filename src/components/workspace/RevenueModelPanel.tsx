import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Briefcase,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { notifyWorkspaceUpdated } from '../../lib/workspaceBridge';
import {
  compute12MonthProjection,
  DEFAULT_REVENUE_MODEL,
  PricingTierAssumptions,
  PricingValidationEntry,
  RevenueModelConfig,
} from '../../shared/revenueModel';
import {
  BusinessInvoice,
  BusinessReadinessReport,
  BusinessSubscription,
} from './BusinessOpsPanels';

interface BillingLoopEvent {
  id: string;
  source: string;
  eventType: string;
  customerName: string;
  customerEmail: string;
  amount: number;
  currency: string;
  ghlSyncStatus: string;
  ghlContactId: string;
  detail: string;
  createdAt: string;
}

interface RevenueModelPanelProps {
  token: string;
  readiness: BusinessReadinessReport | null;
  invoices: BusinessInvoice[];
  subscriptions: BusinessSubscription[];
  ghlConfigured: boolean;
  onRefreshOps: () => Promise<void>;
  onRefreshEngagements: () => Promise<void>;
  onNavigateSection: (section: 'revenue' | 'contracts' | 'comms' | 'engagements') => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export const RevenueModelPanel: React.FC<RevenueModelPanelProps> = ({
  token,
  readiness,
  invoices,
  subscriptions,
  ghlConfigured,
  onRefreshOps,
  onRefreshEngagements,
  onNavigateSection,
  onError,
  onNotice,
}) => {
  const [model, setModel] = useState<RevenueModelConfig>(DEFAULT_REVENUE_MODEL);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Automated Billing Loop state
  const [webhookUrl, setWebhookUrl] = useState('');
  const [billingEvents, setBillingEvents] = useState<BillingLoopEvent[]>([]);
  const [syncingLoop, setSyncingLoop] = useState(false);
  const [schedulingLoop, setSchedulingLoop] = useState(false);

  // Action #1: Pricing Validation Interview Logger
  const [surveyCompany, setSurveyCompany] = useState('');
  const [surveyRole, setSurveyRole] = useState('Agency Owner / CISO');
  const [surveyWtp, setSurveyWtp] = useState('99');
  const [surveyTier, setSurveyTier] = useState<PricingTierAssumptions['id']>('growth');
  const [surveyNotes, setSurveyNotes] = useState('');

  // Action #3: $5k Agency Pilot Generator
  const [pilotClientName, setPilotClientName] = useState('');
  const [pilotClientEmail, setPilotClientEmail] = useState('');
  const [pilotAmount, setPilotAmount] = useState('5000');
  const [pilotScope, setPilotScope] = useState(
    '90-Day Agency Pilot: Auto-Audit, Protected Findings Vault & Automated Stripe/GHL Billing Loop'
  );
  const [creatingPilot, setCreatingPilot] = useState(false);

  // Action #5: 3-Slide Investor Deck
  const [generatingDeck, setGeneratingDeck] = useState(false);
  const [deckPreview, setDeckPreview] = useState<{ filename: string; markdown: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [modelRes, eventsRes] = await Promise.all([
        apiRequest<{ model: RevenueModelConfig }>('/business/revenue-model', token),
        apiRequest<{ webhookUrl: string; events: BillingLoopEvent[] }>(
          '/business/billing-loop/events',
          token
        ),
      ]);
      if (modelRes?.model) setModel(modelRes.model);
      setWebhookUrl(eventsRes?.webhookUrl || '');
      setBillingEvents(Array.isArray(eventsRes?.events) ? eventsRes.events : []);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token, onError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const projection = useMemo(() => compute12MonthProjection(model), [model]);
  const liveMrr = useMemo(
    () =>
      subscriptions
        .filter((s) => s.status === 'active')
        .reduce((sum, s) => sum + (s.monthlyEquivalent || 0), 0),
    [subscriptions]
  );
  const livePaidInvoices = useMemo(
    () => invoices.filter((i) => i.status === 'paid').reduce((sum, i) => sum + i.amount, 0),
    [invoices]
  );

  const avgSurveyWtp = useMemo(() => {
    if (model.validationSurvey.length === 0) return 0;
    const sum = model.validationSurvey.reduce((acc, e) => acc + e.willingToPayPerMonth, 0);
    return Math.round(sum / model.validationSurvey.length);
  }, [model.validationSurvey]);

  const saveModel = async (nextModel: RevenueModelConfig, successMessage?: string) => {
    setSaving(true);
    try {
      const res = await apiRequest<{ model: RevenueModelConfig }>('/business/revenue-model', token, {
        method: 'PUT',
        body: JSON.stringify(nextModel),
      });
      setModel(res.model);
      notifyWorkspaceUpdated('business');
      onNotice(successMessage || 'Revenue model & GTM assumptions saved to SQLite.');
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const updateTier = (
    tierId: PricingTierAssumptions['id'],
    patch: Partial<PricingTierAssumptions>
  ) => {
    setModel((prev) => ({
      ...prev,
      tiers: prev.tiers.map((t) => (t.id === tierId ? { ...t, ...patch } : t)),
    }));
  };

  const updateCost = (key: keyof RevenueModelConfig['costs'], value: number) => {
    setModel((prev) => ({
      ...prev,
      costs: {
        ...prev.costs,
        [key]: Math.max(0, Number.isFinite(value) ? value : 0),
      },
    }));
  };

  const handleAddSurveyEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!surveyCompany.trim()) return;
    const entry: PricingValidationEntry = {
      id: `val_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      companyName: surveyCompany.trim(),
      contactRole: surveyRole.trim() || 'Owner',
      willingToPayPerMonth: Math.max(0, Number(surveyWtp) || 0),
      interestedTier: surveyTier,
      notes: surveyNotes.trim(),
      recordedAt: new Date().toISOString(),
    };
    const nextModel: RevenueModelConfig = {
      ...model,
      validationSurvey: [entry, ...model.validationSurvey].slice(0, 100),
    };
    setSurveyCompany('');
    setSurveyNotes('');
    await saveModel(nextModel, `Logged pricing validation interview for ${entry.companyName}.`);
  };

  const handleDeleteSurveyEntry = async (id: string) => {
    const nextModel: RevenueModelConfig = {
      ...model,
      validationSurvey: model.validationSurvey.filter((x) => x.id !== id),
    };
    await saveModel(nextModel, 'Removed validation interview entry.');
  };

  const handleSyncBillingLoop = async () => {
    setSyncingLoop(true);
    try {
      const res = await apiRequest<{ summary: string }>('/business/billing-loop/sync', token, {
        method: 'POST',
      });
      onNotice(res.summary);
      await Promise.all([loadData(), onRefreshOps()]);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSyncingLoop(false);
    }
  };

  const handleScheduleBillingLoop = async () => {
    setSchedulingLoop(true);
    try {
      await apiRequest('/business/scheduler/jobs', token, {
        method: 'POST',
        body: JSON.stringify({
          name: 'Hourly Stripe -> GHL Automated Billing Loop',
          actionType: 'stripe_billing_loop_sync',
          targetId: '',
          payloadJson: '{}',
          intervalMinutes: 60,
          enabled: true,
        }),
      });
      onNotice('Hourly Stripe -> GHL Automated Billing Loop job scheduled on server.');
      await onRefreshOps();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSchedulingLoop(false);
    }
  };

  const handleCreatePilotPackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pilotClientName.trim()) return;
    setCreatingPilot(true);
    try {
      const res = await apiRequest<{
        clientName: string;
        pilotAmount: number;
      }>('/business/pilot-package', token, {
        method: 'POST',
        body: JSON.stringify({
          clientName: pilotClientName.trim(),
          clientEmail: pilotClientEmail.trim(),
          pilotAmount: Math.max(500, Number(pilotAmount) || 5000),
          scopeSummary: pilotScope.trim(),
        }),
      });
      setPilotClientName('');
      setPilotClientEmail('');
      onNotice(
        `Created $${res.pilotAmount.toLocaleString()} Pilot Engagement + SOW Contract + Invoice for ${res.clientName}.`
      );
      await Promise.all([onRefreshOps(), onRefreshEngagements()]);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setCreatingPilot(false);
    }
  };

  const handleExportInvestorDeck = async () => {
    setGeneratingDeck(true);
    try {
      const deck = await apiRequest<{ filename: string; markdown: string }>(
        '/business/investor-deck',
        token,
        { method: 'POST' }
      );
      setDeckPreview(deck);
      const blob = new Blob([deck.markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = deck.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotice('Generated and downloaded 3-Slide Investor Brief.');
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setGeneratingDeck(false);
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard
      ?.writeText(text)
      .then(() => onNotice(`Copied ${label} to clipboard.`))
      .catch(() => {});
  };

  if (loading) {
    return (
      <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-8 flex items-center justify-center gap-2 text-xs text-[#B39DDB]">
        <Loader2 className="w-4 h-4 animate-spin text-[#00B8D4]" />
        <span>Loading SaaS Revenue Model &amp; GTM Workspace...</span>
      </div>
    );
  }

  const m3 = projection.rows[1];
  const m6 = projection.rows[2];
  const m12 = projection.rows[4];
  const baseFixedCost =
    model.costs.cloudHosting +
    model.costs.telecomSaas +
    model.costs.thirdPartyApis +
    model.costs.supportAndSales +
    model.costs.marketing +
    model.costs.complianceAudits;

  return (
    <div className="space-y-6">
      {/* Top Executive Comparison: Live Ledger vs Modeled Run-Rate */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-4">
          <div className="text-[#B39DDB]">Live Ledger Collected</div>
          <div className="font-mono-tabular text-lg font-bold text-[#4ADE80] mt-1">
            ${livePaidInvoices.toLocaleString()}
          </div>
          <div className="text-[11px] font-mono-tabular text-[#E0E0E0]/70 mt-0.5">
            Live MRR: ${liveMrr.toLocaleString()}/mo
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-4">
          <div className="text-[#B39DDB]">M3 Seed Target (35u)</div>
          <div className="font-mono-tabular text-lg font-bold text-[#00B8D4] mt-1">
            ${m3.mrr.toLocaleString()}/mo
          </div>
          <div className="text-[11px] font-mono-tabular text-[#E0E0E0]/70 mt-0.5">
            Gross: ${m3.grossRevenue.toLocaleString()}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-4">
          <div className="text-[#B39DDB]">M6 Beta Target (80u)</div>
          <div className="font-mono-tabular text-lg font-bold text-[#00B8D4] mt-1">
            ${m6.mrr.toLocaleString()}/mo
          </div>
          <div className="text-[11px] font-mono-tabular text-[#E0E0E0]/70 mt-0.5">
            Net: ${m6.netCashflow.toLocaleString()}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-4">
          <div className="text-[#B39DDB]">M12 Run-Rate (300u)</div>
          <div className="font-mono-tabular text-lg font-bold text-[#4ADE80] mt-1">
            ${m12.mrr.toLocaleString()}/mo
          </div>
          <div className="text-[11px] font-mono-tabular text-[#E0E0E0]/70 mt-0.5">
            ARR: ${(m12.mrr * 12).toLocaleString()}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[var(--surface)] p-4">
          <div className="text-[#B39DDB]">Break-Even &amp; Yr1 Net</div>
          <div className="font-mono-tabular text-lg font-bold text-[#FDE047] mt-1">
            {projection.breakEvenMonth !== null ? `Month ${projection.breakEvenMonth}` : 'Scale Dep.'}
          </div>
          <div className="text-[11px] font-mono-tabular text-[#E0E0E0]/70 mt-0.5">
            Yr1 Net: ${projection.year1Net.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Section 1 & 2: Pricing Tiers + Cost Structure Calculator */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Service-Line Revenue Levers */}
        <div className="xl:col-span-7 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#00B8D4]" />
                <span>1. Service-Line Pricing Tiers &amp; Usage Levers</span>
              </h2>
              <p className="text-[11px] text-[#B39DDB]">
                Calibrated against Sentry/Snyk ($20-$80), Prisma Cloud ($50-$200), and Gartner/PCI ($200-$500)
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setModel(DEFAULT_REVENUE_MODEL)}
                className="px-2.5 py-1.5 rounded border border-white/15 text-[11px] text-[#E0E0E0]/80 hover:border-white/30 cursor-pointer"
              >
                Reset Defaults
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveModel(model)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save Model</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {model.tiers.map((tier) => {
              const discountFactor = model.applyEarlyAdopterDiscount
                ? Math.max(0.25, 1 - model.earlyAdopterDiscountPct / 100)
                : 1;
              const effectivePrice = Math.round(tier.pricePerUser * discountFactor);
              const monthlyProto = Math.round(effectivePrice * tier.assumedSeats);
              return (
                <div
                  key={tier.id}
                  className="rounded-lg border border-white/10 bg-[var(--bg)] p-3.5 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#E0E0E0]">
                      {tier.name} ({tier.userRange})
                    </span>
                    <span className="font-mono-tabular text-[#4ADE80] font-semibold">
                      ${monthlyProto.toLocaleString()}/mo
                    </span>
                  </div>
                  <div className="text-[11px] text-[#B39DDB]">{tier.benchmarkNote}</div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-[10px] text-[#E0E0E0]/60 mb-0.5">
                        $/user/mo
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={tier.pricePerUser}
                        onChange={(e) =>
                          updateTier(tier.id, { pricePerUser: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 font-mono-tabular text-xs text-[#E0E0E0]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[#E0E0E0]/60 mb-0.5">
                        Assumed Seats
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={tier.assumedSeats}
                        onChange={(e) =>
                          updateTier(tier.id, {
                            assumedSeats: Math.max(1, Math.round(Number(e.target.value) || 1)),
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 font-mono-tabular text-xs text-[#E0E0E0]"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 text-xs">
            <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-2.5">
              <label className="block text-[10px] text-[#B39DDB] mb-1">
                Compliance Export ($/mo)
              </label>
              <input
                type="number"
                min="0"
                value={model.complianceExportPackPrice}
                onChange={(e) =>
                  setModel((p) => ({
                    ...p,
                    complianceExportPackPrice: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full px-2 py-1 rounded bg-[var(--surface)] border border-white/15 font-mono-tabular text-xs text-[#E0E0E0]"
              />
            </div>
            <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-2.5">
              <label className="block text-[10px] text-[#B39DDB] mb-1">
                Per-Scan Overage ($)
              </label>
              <input
                type="number"
                min="0"
                step="0.005"
                value={model.perScanOverageRate}
                onChange={(e) =>
                  setModel((p) => ({
                    ...p,
                    perScanOverageRate: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full px-2 py-1 rounded bg-[var(--surface)] border border-white/15 font-mono-tabular text-xs text-[#E0E0E0]"
              />
            </div>
            <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-2.5">
              <label className="block text-[10px] text-[#B39DDB] mb-1">
                Billable Scans/mo
              </label>
              <input
                type="number"
                min="0"
                step="1000"
                value={model.monthlyBillableScans}
                onChange={(e) =>
                  setModel((p) => ({
                    ...p,
                    monthlyBillableScans: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full px-2 py-1 rounded bg-[var(--surface)] border border-white/15 font-mono-tabular text-xs text-[#E0E0E0]"
              />
            </div>
            <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-2.5">
              <label className="block text-[10px] text-[#B39DDB] mb-1">
                Freemium Scans/mo
              </label>
              <input
                type="number"
                min="0"
                value={model.freemiumScansPerMonth}
                onChange={(e) =>
                  setModel((p) => ({
                    ...p,
                    freemiumScansPerMonth: Math.max(0, Math.round(Number(e.target.value) || 0)),
                  }))
                }
                className="w-full px-2 py-1 rounded bg-[var(--surface)] border border-white/15 font-mono-tabular text-xs text-[#E0E0E0]"
              />
            </div>
          </div>

          <label className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[var(--bg)] px-3 py-2.5 text-xs cursor-pointer">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={model.applyEarlyAdopterDiscount}
                onChange={(e) =>
                  setModel((p) => ({ ...p, applyEarlyAdopterDiscount: e.target.checked }))
                }
                className="accent-[#00B8D4]"
              />
              <span className="text-[#E0E0E0]">
                Apply Early-Adopter First-Year Discount ({model.earlyAdopterDiscountPct}% off)
              </span>
            </div>
            <span className="font-mono-tabular text-[11px] text-[#00B8D4]">
              Attach Rate: {model.compliancePackAttachRatePct}%
            </span>
          </label>
        </div>

        {/* 2. Cost Structure & GHL Partner Savings */}
        <div className="xl:col-span-5 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#00B8D4]" />
                <span>2. Monthly Cost Structure</span>
              </h2>
              <p className="text-[11px] text-[#B39DDB]">
                Stripe 2.9% + $0.30 auto-computed · OPEX target {model.opexTargetPct}% of gross
              </p>
            </div>
            <span className="font-mono-tabular text-sm font-bold text-[#FDBA74]">
              ${projection.monthlyFixedCost.toLocaleString()}/mo
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            {(
              [
                { key: 'cloudHosting', label: 'Cloud Hosting (GCP/Run)' },
                { key: 'telecomSaas', label: 'Telecom (Twilio/Resend)' },
                { key: 'thirdPartyApis', label: '3rd-Party APIs' },
                { key: 'supportAndSales', label: 'Support & Sales' },
                { key: 'marketing', label: 'Marketing & Webinars' },
                { key: 'complianceAudits', label: 'Compliance / Audits' },
              ] as const
            ).map((field) => (
              <div key={field.key} className="rounded-lg border border-white/10 bg-[var(--bg)] p-2.5">
                <label className="block text-[10px] text-[#B39DDB] mb-1">{field.label}</label>
                <input
                  type="number"
                  min="0"
                  step="50"
                  value={model.costs[field.key]}
                  onChange={(e) => updateCost(field.key, Number(e.target.value))}
                  className="w-full px-2 py-1 rounded bg-[var(--surface)] border border-white/15 font-mono-tabular text-xs text-[#E0E0E0]"
                />
              </div>
            ))}
          </div>

          <div className="rounded-lg border border-[#00B8D4]/30 bg-[#00B8D4]/5 p-3 space-y-2 text-xs">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="flex items-center gap-2 text-[#E0E0E0] font-medium">
                <input
                  type="checkbox"
                  checked={model.applyGhlChannelSavings}
                  onChange={(e) =>
                    setModel((p) => ({ ...p, applyGhlChannelSavings: e.target.checked }))
                  }
                  className="accent-[#00B8D4]"
                />
                <span>GoHighLevel Partner Channel Savings</span>
              </span>
              <span className="font-mono-tabular text-[#4ADE80] font-semibold">
                -${model.costs.ghlPartnerSavings.toLocaleString()}/mo
              </span>
            </label>
            <div className="flex items-center justify-between text-[11px] text-[#B39DDB]">
              <span>Base OPEX: ${baseFixedCost.toLocaleString()}/mo</span>
              <span>Effective Fixed: ${projection.monthlyFixedCost.toLocaleString()}/mo</span>
            </div>
          </div>
        </div>
      </div>

      {/* Section 3: 12-Month Run-Rate Projection Table */}
      <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#00B8D4]" />
              <span>3. 12-Month Run-Rate Projection (Milestone Model)</span>
            </h2>
            <p className="text-[11px] text-[#B39DDB]">
              Includes subscription MRR, Compliance Export / scan overages, Stripe transaction fees, and GHL-adjusted OPEX
            </p>
          </div>
          <div className="font-mono-tabular text-xs text-[#4ADE80]">
            Year 1 Projected Gross: ${projection.year1Gross.toLocaleString()}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[#B39DDB] text-[11px]">
                <th className="py-2 pe-3">Month</th>
                <th className="py-2 px-3">Users</th>
                <th className="py-2 px-3">Avg $/u</th>
                <th className="py-2 px-3">MRR</th>
                <th className="py-2 px-3">Add-on/Scans</th>
                <th className="py-2 px-3">Gross</th>
                <th className="py-2 px-3">Stripe Fees</th>
                <th className="py-2 px-3">OPEX</th>
                <th className="py-2 px-3">Net Cashflow</th>
                <th className="py-2 ps-3">Milestone</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 font-mono-tabular">
              {projection.rows.map((row) => (
                <tr key={row.month} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 pe-3 font-semibold text-[#E0E0E0] font-sans">{row.label}</td>
                  <td className="py-2.5 px-3 text-[#E0E0E0]">{row.users}</td>
                  <td className="py-2.5 px-3 text-[#B39DDB]">${row.avgMonthlyPerUser}</td>
                  <td className="py-2.5 px-3 text-[#00B8D4]">${row.mrr.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-[#E0E0E0]/85">${row.addOnAndUsageRevenue.toLocaleString()}</td>
                  <td className="py-2.5 px-3 font-semibold text-[#E0E0E0]">${row.grossRevenue.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-[#FDBA74]">-${row.stripeFees.toLocaleString()}</td>
                  <td className="py-2.5 px-3 text-[#FDBA74]">-${row.operatingCost.toLocaleString()}</td>
                  <td
                    className={`py-2.5 px-3 font-semibold ${
                      row.netCashflow >= 0 ? 'text-[#4ADE80]' : 'text-[#FF80AB]'
                    }`}
                  >
                    {row.netCashflow >= 0 ? '+' : '-'}${Math.abs(row.netCashflow).toLocaleString()}
                  </td>
                  <td className="py-2.5 ps-3 font-sans text-[#E0E0E0]/75">{row.comment}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 4 & 5: Automated Billing Loop + Action Items #1, #3, #5 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Automated Billing Loop: Stripe -> GHL -> SQLite */}
        <div className="lg:col-span-6 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-[#00B8D4]" />
                <span>4. Automated Billing Loop (Stripe → GHL → Ledger)</span>
              </h2>
              <p className="text-[11px] text-[#B39DDB]">
                Checkout webhooks &amp; hourly reconciler keep client retainers and GHL CRM synced
              </p>
            </div>
            <div className="flex items-center gap-2 font-mono-tabular text-[11px]">
              <span className={readiness?.providers.hasStripeSecretKey ? 'text-[#4ADE80]' : 'text-[#FDE047]'}>
                Stripe: {readiness?.providers.hasStripeSecretKey ? 'READY' : 'SETUP'}
              </span>
              <span className="text-white/20">|</span>
              <span className={ghlConfigured ? 'text-[#4ADE80]' : 'text-[#FDE047]'}>
                GHL: {ghlConfigured ? 'READY' : 'SETUP'}
              </span>
            </div>
          </div>

          {webhookUrl && (
            <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-3 text-xs space-y-1.5">
              <div className="text-[#B39DDB]">Dedicated Stripe Webhook Endpoint (HMAC verified)</div>
              <div className="flex items-center justify-between gap-2">
                <code className="font-mono-tabular text-[11px] text-[#00B8D4] truncate">
                  {webhookUrl}
                </code>
                <button
                  type="button"
                  onClick={() => copyToClipboard(webhookUrl, 'Stripe Webhook URL')}
                  className="shrink-0 text-[#E0E0E0]/70 hover:text-white cursor-pointer"
                  aria-label="Copy webhook URL"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={syncingLoop}
              onClick={() => void handleSyncBillingLoop()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
            >
              {syncingLoop ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>Run Billing Loop Sync Now</span>
            </button>
            <button
              type="button"
              disabled={schedulingLoop}
              onClick={() => void handleScheduleBillingLoop()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#00B8D4]/40 bg-[#00B8D4]/10 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
            >
              {schedulingLoop ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clock className="w-3.5 h-3.5" />}
              <span>Schedule Hourly Loop</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection('revenue')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 text-xs text-[#E0E0E0] hover:border-[#00B8D4] cursor-pointer"
            >
              <span>Configure Stripe Keys</span>
            </button>
          </div>

          <div className="border-t border-white/10 pt-3 space-y-2">
            <div className="text-xs font-semibold text-[#B39DDB]">
              Recent Billing &amp; CRM Sync Events ({billingEvents.length})
            </div>
            {billingEvents.length === 0 ? (
              <p className="text-xs text-[#E0E0E0]/60 py-2">
                No Stripe/CRM sync events recorded yet. Run a sync or trigger a Stripe checkout webhook.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {billingEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded border border-white/10 bg-[var(--bg)] px-3 py-2 text-[11px] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[#E0E0E0] font-medium truncate">
                        {ev.eventType} · {ev.customerName || ev.customerEmail || 'Customer'}
                      </div>
                      <div className="text-[#B39DDB] truncate">
                        {ev.detail}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono-tabular">
                      <div className="text-[#4ADE80]">${ev.amount.toLocaleString()}</div>
                      <div className="text-[10px] text-[#00B8D4] uppercase">
                        GHL: {ev.ghlSyncStatus}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Action #3 ($5k Agency Pilot Generator) & Action #5 (Investor Brief) */}
        <div className="lg:col-span-6 space-y-6">
          <form
            onSubmit={handleCreatePilotPackage}
            className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <div>
                <h2 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-[#00B8D4]" />
                  <span>Action #3: $5k Agency Pilot Generator</span>
                </h2>
                <p className="text-[11px] text-[#B39DDB]">
                  1-click creates linked Engagement + SOW Contract + Invoice
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={pilotClientName}
                onChange={(e) => setPilotClientName(e.target.value)}
                placeholder="Target client / agency"
                className="sm:col-span-2 px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
              />
              <input
                type="number"
                min="500"
                required
                value={pilotAmount}
                onChange={(e) => setPilotAmount(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
              />
            </div>
            <input
              type="email"
              value={pilotClientEmail}
              onChange={(e) => setPilotClientEmail(e.target.value)}
              placeholder="Decision maker email (optional)"
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            />
            <input
              type="text"
              value={pilotScope}
              onChange={(e) => setPilotScope(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            />
            <button
              type="submit"
              disabled={creatingPilot}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#4ADE80] text-[#141417] text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {creatingPilot ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Rocket className="w-3.5 h-3.5" />}
              <span>Generate Pilot Engagement + SOW + Invoice</span>
            </button>
          </form>

          {/* GTM KPIs & Action #5 Investor Deck */}
          <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
              <div>
                <h2 className="text-sm font-semibold text-[#E0E0E0]">
                  GTM KPIs &amp; Action #5: 3-Slide Investor Brief
                </h2>
                <p className="text-[11px] text-[#B39DDB]">
                  Exports live workspace MRR, collected invoices &amp; 12-month projections
                </p>
              </div>
              <button
                type="button"
                disabled={generatingDeck}
                onClick={() => void handleExportInvestorDeck()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#00B8D4] bg-[#00B8D4]/15 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
              >
                {generatingDeck ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>Export 3-Slide Brief</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-2.5">
                <label className="block text-[10px] text-[#B39DDB] mb-1">Beta Customers</label>
                <input
                  type="number"
                  min="0"
                  value={model.gtm.betaCustomersCurrent}
                  onChange={(e) =>
                    setModel((p) => ({
                      ...p,
                      gtm: { ...p.gtm, betaCustomersCurrent: Math.max(0, Number(e.target.value) || 0) },
                    }))
                  }
                  className="w-full px-2 py-1 rounded bg-[var(--surface)] border border-white/15 font-mono-tabular text-xs text-[#E0E0E0]"
                />
              </div>
              <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-2.5">
                <label className="block text-[10px] text-[#B39DDB] mb-1">Target Beta</label>
                <input
                  type="number"
                  min="1"
                  value={model.gtm.betaCustomersTarget}
                  onChange={(e) =>
                    setModel((p) => ({
                      ...p,
                      gtm: { ...p.gtm, betaCustomersTarget: Math.max(1, Number(e.target.value) || 1) },
                    }))
                  }
                  className="w-full px-2 py-1 rounded bg-[var(--surface)] border border-white/15 font-mono-tabular text-xs text-[#E0E0E0]"
                />
              </div>
              <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-2.5">
                <label className="block text-[10px] text-[#B39DDB] mb-1">Time-to-Impact (d)</label>
                <input
                  type="number"
                  min="1"
                  value={model.gtm.timeToFirstImpactDays}
                  onChange={(e) =>
                    setModel((p) => ({
                      ...p,
                      gtm: { ...p.gtm, timeToFirstImpactDays: Math.max(1, Number(e.target.value) || 1) },
                    }))
                  }
                  className="w-full px-2 py-1 rounded bg-[var(--surface)] border border-white/15 font-mono-tabular text-xs text-[#E0E0E0]"
                />
              </div>
              <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-2.5">
                <label className="block text-[10px] text-[#B39DDB] mb-1">Monthly Churn (%)</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={model.gtm.monthlyChurnPct}
                  onChange={(e) =>
                    setModel((p) => ({
                      ...p,
                      gtm: { ...p.gtm, monthlyChurnPct: Math.max(0, Number(e.target.value) || 0) },
                    }))
                  }
                  className="w-full px-2 py-1 rounded bg-[var(--surface)] border border-white/15 font-mono-tabular text-xs text-[#E0E0E0]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer text-[#E0E0E0]">
                <input
                  type="checkbox"
                  checked={model.gtm.ghlMarketplaceListed}
                  onChange={(e) =>
                    setModel((p) => ({
                      ...p,
                      gtm: { ...p.gtm, ghlMarketplaceListed: e.target.checked },
                    }))
                  }
                  className="accent-[#00B8D4]"
                />
                <span>GoHighLevel Marketplace App Published</span>
              </label>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveModel(model, 'GTM KPIs saved.')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/15 text-[11px] text-[#E0E0E0] hover:border-[#00B8D4] cursor-pointer"
              >
                <CheckCircle2 className="w-3 h-3 text-[#4ADE80]" />
                <span>Save KPIs</span>
              </button>
            </div>

            {deckPreview && (
              <div className="rounded-lg border border-[#00B8D4]/40 bg-[var(--bg)] p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono-tabular text-[#00B8D4]">{deckPreview.filename}</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(deckPreview.markdown, 'Investor Brief Markdown')}
                    className="inline-flex items-center gap-1 text-[#E0E0E0] hover:text-[#00B8D4] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </button>
                </div>
                <div className="max-h-40 overflow-y-auto text-[11px] font-mono-tabular text-[#E0E0E0]/80 whitespace-pre-wrap">
                  {deckPreview.markdown}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Action #1: SMB Pricing Validation & Discovery Survey Tracker */}
      <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#E0E0E0]">
              Action #1: Pricing Validation &amp; SMB Discovery Log ({model.validationSurvey.length})
            </h2>
            <p className="text-[11px] text-[#B39DDB]">
              Track buyer willingness-to-pay for auto-audit + invoice + CRM retainer bundles
            </p>
          </div>
          <div className="font-mono-tabular text-xs text-[#00B8D4]">
            Avg Willingness-to-Pay: ${avgSurveyWtp.toLocaleString()}/mo
          </div>
        </div>

        <form onSubmit={handleAddSurveyEntry} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs">
          <input
            type="text"
            required
            value={surveyCompany}
            onChange={(e) => setSurveyCompany(e.target.value)}
            placeholder="SMB / Agency Name"
            className="md:col-span-3 px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-[#E0E0E0]"
          />
          <input
            type="text"
            value={surveyRole}
            onChange={(e) => setSurveyRole(e.target.value)}
            placeholder="Role (Owner, CTO)"
            className="md:col-span-2 px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-[#E0E0E0]"
          />
          <input
            type="number"
            min="0"
            required
            value={surveyWtp}
            onChange={(e) => setSurveyWtp(e.target.value)}
            placeholder="WTP $/mo"
            className="md:col-span-2 px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 font-mono-tabular text-[#E0E0E0]"
          />
          <select
            value={surveyTier}
            onChange={(e) => setSurveyTier(e.target.value as PricingTierAssumptions['id'])}
            className="md:col-span-2 px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-[#E0E0E0]"
          >
            <option value="starter">Starter</option>
            <option value="growth">Growth</option>
            <option value="professional">Professional</option>
            <option value="enterprise">Enterprise</option>
          </select>
          <input
            type="text"
            value={surveyNotes}
            onChange={(e) => setSurveyNotes(e.target.value)}
            placeholder="Key pain point / feedback..."
            className="md:col-span-2 px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-[#E0E0E0]"
          />
          <button
            type="submit"
            disabled={saving}
            className="md:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[var(--accent-2)] text-white font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log</span>
          </button>
        </form>

        {model.validationSurvey.length > 0 && (
          <div className="space-y-1.5 max-h-52 overflow-y-auto">
            {model.validationSurvey.map((entry) => (
              <div
                key={entry.id}
                className="rounded-lg border border-white/10 bg-[var(--bg)] px-3 py-2 text-xs flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-[#E0E0E0]">{entry.companyName}</span>{' '}
                  <span className="text-[#B39DDB]">({entry.contactRole})</span>
                  {entry.notes && (
                    <span className="text-[#E0E0E0]/75"> · {entry.notes}</span>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono-tabular">
                  <span className="text-[#00B8D4] uppercase text-[11px]">{entry.interestedTier}</span>
                  <span className="text-[#4ADE80] font-semibold">
                    ${entry.willingToPayPerMonth.toLocaleString()}/mo
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSurveyEntry(entry.id)}
                    className="text-[#E0E0E0]/50 hover:text-[#FF80AB] cursor-pointer"
                    aria-label="Delete interview"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
