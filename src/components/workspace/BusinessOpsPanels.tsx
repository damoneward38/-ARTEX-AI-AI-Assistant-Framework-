import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  FileSignature,
  Loader2,
  Mail,
  Pause,
  Phone,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Save,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';

export interface ReadinessDomainStatus {
  connected: boolean;
  status: string;
  summary: string;
  metrics: Record<string, unknown>;
}

export interface BusinessProvidersPayload {
  revenueMode: 'stripe' | 'ghl' | 'hybrid';
  hasStripeSecretKey: boolean;
  stripeSecretKeyPreview: string;
  stripeViaEnv: boolean;
  hasStripeWebhookSecret: boolean;
  stripeWebhookSecretPreview: string;
  stripeDefaultPriceId: string;
  contractsProvider: 'artex_esign' | 'webhook_esign';
  hasEsignWebhookSecret: boolean;
  esignWebhookSecretPreview: string;
  esignSignerTitle: string;
  commsProvider: 'twilio' | 'resend' | 'ghl' | 'multi';
  hasTwilioCredentials: boolean;
  twilioAccountSidPreview: string;
  twilioFromNumber: string;
  twilioViaEnv: boolean;
  hasResendKey: boolean;
  resendKeyPreview: string;
  resendFromEmail: string;
  resendViaEnv: boolean;
  schedulerEnabled: boolean;
  schedulerTimezone: string;
  updatedAt: string | null;
}

export interface BusinessReadinessReport {
  revenue: ReadinessDomainStatus;
  recurringRevenue: ReadinessDomainStatus;
  contracts: ReadinessDomainStatus;
  externalCommunications: ReadinessDomainStatus;
  scheduledOperations: ReadinessDomainStatus;
  providers: BusinessProvidersPayload;
}

export interface BusinessInvoice {
  id: string;
  engagementId: string;
  clientName: string;
  clientEmail: string;
  title: string;
  amount: number;
  currency: string;
  status: 'draft' | 'sent' | 'paid' | 'void';
  provider: string;
  externalRef: string;
  paymentUrl: string;
  dueDate: string;
  paidAt: string | null;
  createdAt: string;
}

export interface BusinessSubscription {
  id: string;
  engagementId: string;
  clientName: string;
  clientEmail: string;
  planName: string;
  amount: number;
  monthlyEquivalent: number;
  currency: string;
  intervalUnit: 'monthly' | 'quarterly' | 'annual';
  status: 'active' | 'paused' | 'canceled';
  provider: string;
  externalRef: string;
  checkoutUrl: string;
  nextBillingDate: string;
  createdAt: string;
}

export interface BusinessContract {
  id: string;
  engagementId: string;
  clientName: string;
  clientEmail: string;
  contractType: 'MSA' | 'SOW' | 'NDA' | 'Retainer';
  title: string;
  termsMarkdown: string;
  contractValue: number;
  currency: string;
  status: 'draft' | 'sent' | 'signed' | 'void';
  signerName: string;
  signerEmail: string;
  signedAt: string | null;
  signatureHash: string;
  createdAt: string;
}

export interface BusinessCommLog {
  id: string;
  channel: 'email' | 'sms' | 'phone';
  provider: 'twilio' | 'resend' | 'ghl';
  recipient: string;
  subject: string;
  bodyPreview: string;
  status: 'sent' | 'failed';
  externalId: string;
  errorMessage: string;
  createdAt: string;
}

export interface ScheduledJobRecord {
  id: string;
  name: string;
  actionType:
    | 'run_workflow'
    | 'agent_task'
    | 'retainer_billing_check'
    | 'ghl_health_sync'
    | 'stripe_billing_loop_sync';
  targetId: string;
  payloadJson: string;
  intervalMinutes: number;
  enabled: boolean;
  lastRunAt: string | null;
  nextRunAt: string;
  lastStatus: string;
  lastSummary: string;
  createdAt: string;
}

export interface ScheduledJobRunRecord {
  id: string;
  jobId: string;
  jobName: string;
  actionType: string;
  triggerSource: 'scheduler' | 'manual';
  status: 'running' | 'completed' | 'failed';
  summary: string;
  error: string;
  startedAt: string;
  finishedAt: string | null;
}

export interface SimpleAgentOption {
  id: string;
  name: string;
}

export interface SimpleWorkflowOption {
  id: string;
  name: string;
}

export interface SimpleEngagementOption {
  id: string;
  clientName: string;
  contractValue: number;
}

interface RevenuePanelProps {
  token: string;
  readiness: BusinessReadinessReport | null;
  invoices: BusinessInvoice[];
  subscriptions: BusinessSubscription[];
  engagements: SimpleEngagementOption[];
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export const RevenueAndBillingPanel: React.FC<RevenuePanelProps> = ({
  token,
  readiness,
  invoices,
  subscriptions,
  engagements,
  onRefresh,
  onError,
  onNotice,
}) => {
  const [stripeKeyInput, setStripeKeyInput] = useState('');
  const [stripeWebhookInput, setStripeWebhookInput] = useState('');
  const [stripePriceInput, setStripePriceInput] = useState(
    readiness?.providers.stripeDefaultPriceId || ''
  );
  const [revenueMode, setRevenueMode] = useState<'stripe' | 'ghl' | 'hybrid'>(
    readiness?.providers.revenueMode || 'hybrid'
  );
  const [savingProvider, setSavingProvider] = useState(false);

  // New Invoice form
  const [invEngagementId, setInvEngagementId] = useState('');
  const [invClient, setInvClient] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invTitle, setInvTitle] = useState('');
  const [invAmount, setInvAmount] = useState('3500');
  const [invDueDate, setInvDueDate] = useState('');

  // New Retainer Subscription form
  const [subEngagementId, setSubEngagementId] = useState('');
  const [subClient, setSubClient] = useState('');
  const [subEmail, setSubEmail] = useState('');
  const [subPlan, setSubPlan] = useState('Continuous Security Retainer');
  const [subAmount, setSubAmount] = useState('1500');
  const [subInterval, setSubInterval] = useState<'monthly' | 'quarterly' | 'annual'>('monthly');

  const [busyId, setBusyId] = useState<string | null>(null);

  const mrrTotal = subscriptions
    .filter((s) => s.status === 'active')
    .reduce((sum, s) => sum + (s.monthlyEquivalent || 0), 0);
  const paidInvoicesTotal = invoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + i.amount, 0);

  const handleSaveStripeSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProvider(true);
    try {
      await apiRequest('/business/providers', token, {
        method: 'PUT',
        body: JSON.stringify({
          revenueMode,
          ...(stripeKeyInput.trim() ? { stripeSecretKey: stripeKeyInput.trim() } : {}),
          ...(stripeWebhookInput.trim() ? { stripeWebhookSecret: stripeWebhookInput.trim() } : {}),
          stripeDefaultPriceId: stripePriceInput.trim(),
        }),
      });
      setStripeKeyInput('');
      setStripeWebhookInput('');
      onNotice('Revenue & Recurring Billing provider settings saved securely on server.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSavingProvider(false);
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/business/invoices', token, {
        method: 'POST',
        body: JSON.stringify({
          engagementId: invEngagementId,
          clientName: invClient.trim(),
          clientEmail: invEmail.trim(),
          title: invTitle.trim(),
          amount: Math.max(0, Number(invAmount) || 0),
          currency: 'USD',
          status: 'sent',
          dueDate: invDueDate.trim(),
        }),
      });
      setInvEngagementId('');
      setInvClient('');
      setInvEmail('');
      setInvTitle('');
      onNotice('Invoice recorded in ARTEX Revenue Ledger.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleInvoiceAction = async (
    id: string,
    action: 'mark_paid' | 'stripe_checkout' | 'delete'
  ) => {
    setBusyId(id);
    try {
      if (action === 'mark_paid') {
        await apiRequest(`/business/invoices/${id}`, token, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'paid' }),
        });
        onNotice('Invoice marked paid.');
      } else if (action === 'stripe_checkout') {
        const res = await apiRequest<{ paymentUrl: string; mode?: string }>(
          `/business/invoices/${id}/checkout`,
          token,
          { method: 'POST' }
        );
        onNotice(
          res.mode === 'stripe'
            ? `Stripe Checkout link generated: ${res.paymentUrl}`
            : `Local payment link activated (zero API keys required): ${res.paymentUrl}`
        );
      } else {
        await apiRequest(`/business/invoices/${id}`, token, { method: 'DELETE' });
      }
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/business/subscriptions', token, {
        method: 'POST',
        body: JSON.stringify({
          engagementId: subEngagementId,
          clientName: subClient.trim(),
          clientEmail: subEmail.trim(),
          planName: subPlan.trim(),
          amount: Math.max(0, Number(subAmount) || 0),
          currency: 'USD',
          intervalUnit: subInterval,
        }),
      });
      setSubEngagementId('');
      setSubClient('');
      setSubEmail('');
      onNotice('Recurring retainer added to MRR ledger.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleSubscriptionAction = async (
    id: string,
    action: 'pause' | 'activate' | 'stripe_checkout' | 'delete'
  ) => {
    setBusyId(id);
    try {
      if (action === 'pause' || action === 'activate') {
        await apiRequest(`/business/subscriptions/${id}`, token, {
          method: 'PATCH',
          body: JSON.stringify({ status: action === 'pause' ? 'paused' : 'active' }),
        });
      } else if (action === 'stripe_checkout') {
        const res = await apiRequest<{ checkoutUrl: string; mode?: string }>(
          `/business/subscriptions/${id}/checkout`,
          token,
          { method: 'POST' }
        );
        onNotice(
          res.mode === 'stripe'
            ? `Stripe recurring checkout link created: ${res.checkoutUrl}`
            : `Local recurring retainer link activated (zero API keys required): ${res.checkoutUrl}`
        );
      } else {
        await apiRequest(`/business/subscriptions/${id}`, token, { method: 'DELETE' });
      }
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Provider Settings + Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveStripeSettings}
          className="lg:col-span-5 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#E0E0E0]">
                Payment &amp; Recurring Billing Gateway
              </h2>
              <p className="text-[11px] font-mono-tabular text-[#B39DDB]">
                Stripe Checkout · GoHighLevel Invoices · ARTEX Ledger
              </p>
            </div>
            <CreditCard className="w-4 h-4 text-[#00B8D4]" />
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-2.5">
              <div className="text-[#B39DDB]">Collected Invoices</div>
              <div className="font-mono-tabular font-semibold text-[#4ADE80] mt-0.5">
                ${paidInvoicesTotal.toLocaleString()}
              </div>
            </div>
            <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-2.5">
              <div className="text-[#B39DDB]">Active MRR</div>
              <div className="font-mono-tabular font-semibold text-[#00B8D4] mt-0.5">
                ${mrrTotal.toLocaleString()} / mo
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#B39DDB] mb-1">Revenue Routing Mode</label>
            <select
              value={revenueMode}
              onChange={(e) => setRevenueMode(e.target.value as 'stripe' | 'ghl' | 'hybrid')}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            >
              <option value="hybrid">Hybrid (Stripe Checkout + GoHighLevel + ARTEX Ledger)</option>
              <option value="stripe">Stripe Payments &amp; Subscriptions Primary</option>
              <option value="ghl">GoHighLevel Invoices Primary</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-[#B39DDB] mb-1">
              Stripe Secret Key{' '}
              {readiness?.providers.hasStripeSecretKey && (
                <span className="font-mono-tabular text-[#4ADE80]">
                  ({readiness.providers.stripeSecretKeyPreview || 'configured'})
                </span>
              )}
            </label>
            <input
              type="password"
              dir="ltr"
              value={stripeKeyInput}
              onChange={(e) => setStripeKeyInput(e.target.value)}
              placeholder={
                readiness?.providers.hasStripeSecretKey
                  ? 'Configured — enter sk_live_... or sk_test_... to rotate'
                  : 'sk_live_... or sk_test_...'
              }
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-[#B39DDB] mb-1">Default Stripe Price ID</label>
              <input
                type="text"
                dir="ltr"
                value={stripePriceInput}
                onChange={(e) => setStripePriceInput(e.target.value)}
                placeholder="price_..."
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#B39DDB] mb-1">
                Webhook Secret{' '}
                {readiness?.providers.hasStripeWebhookSecret && (
                  <span className="font-mono-tabular text-[#4ADE80]">
                    ({readiness.providers.stripeWebhookSecretPreview})
                  </span>
                )}
              </label>
              <input
                type="password"
                dir="ltr"
                value={stripeWebhookInput}
                onChange={(e) => setStripeWebhookInput(e.target.value)}
                placeholder="whsec_..."
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProvider}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
          >
            {savingProvider ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Billing Gateway Config</span>
          </button>
        </form>

        {/* Create Invoice & Create Retainer */}
        <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4">
          <form
            onSubmit={handleCreateInvoice}
            className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
          >
            <div className="text-sm font-semibold text-[#E0E0E0] border-b border-white/10 pb-2">
              Create Client Invoice
            </div>
            {engagements.length > 0 && (
              <select
                value={invEngagementId}
                onChange={(e) => {
                  const id = e.target.value;
                  setInvEngagementId(id);
                  const found = engagements.find((x) => x.id === id);
                  if (found && !invClient.trim()) {
                    setInvClient(found.clientName);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
              >
                <option value="">Link to engagement (optional)</option>
                {engagements.map((eng) => (
                  <option key={eng.id} value={eng.id}>
                    {eng.clientName} (${eng.contractValue.toLocaleString()})
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              required
              value={invClient}
              onChange={(e) => setInvClient(e.target.value)}
              placeholder="Client / Company name"
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            />
            <input
              type="email"
              value={invEmail}
              onChange={(e) => setInvEmail(e.target.value)}
              placeholder="Client billing email (optional)"
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            />
            <input
              type="text"
              required
              value={invTitle}
              onChange={(e) => setInvTitle(e.target.value)}
              placeholder="Deliverable (e.g. API Pentest Deposit)"
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={invAmount}
                onChange={(e) => setInvAmount(e.target.value)}
                placeholder="Amount USD"
                className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
              />
              <input
                type="date"
                value={invDueDate}
                onChange={(e) => setInvDueDate(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
              />
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#00B8D4] bg-[#00B8D4]/15 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Invoice</span>
            </button>
          </form>

          <form
            onSubmit={handleCreateSubscription}
            className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-sm font-semibold text-[#E0E0E0]">Add Recurring Retainer</span>
              <Repeat className="w-4 h-4 text-[#00B8D4]" />
            </div>
            {engagements.length > 0 && (
              <select
                value={subEngagementId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSubEngagementId(id);
                  const found = engagements.find((x) => x.id === id);
                  if (found && !subClient.trim()) {
                    setSubClient(found.clientName);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
              >
                <option value="">Link to engagement (optional)</option>
                {engagements.map((eng) => (
                  <option key={eng.id} value={eng.id}>
                    {eng.clientName} (${eng.contractValue.toLocaleString()})
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              required
              value={subClient}
              onChange={(e) => setSubClient(e.target.value)}
              placeholder="Client / Company name"
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            />
            <input
              type="email"
              value={subEmail}
              onChange={(e) => setSubEmail(e.target.value)}
              placeholder="Client billing email"
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            />
            <input
              type="text"
              required
              value={subPlan}
              onChange={(e) => setSubPlan(e.target.value)}
              placeholder="Plan name"
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={subAmount}
                onChange={(e) => setSubAmount(e.target.value)}
                placeholder="Amount USD"
                className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
              />
              <select
                value={subInterval}
                onChange={(e) =>
                  setSubInterval(e.target.value as 'monthly' | 'quarterly' | 'annual')
                }
                className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
              >
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="annual">Annual</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Retainer Plan</span>
            </button>
          </form>
        </div>
      </div>

      {/* Invoices & Recurring Ledgers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <h3 className="text-sm font-semibold text-[#E0E0E0]">Invoices ({invoices.length})</h3>
            <span className="text-[11px] font-mono-tabular text-[#B39DDB]">
              Paid ${paidInvoicesTotal.toLocaleString()}
            </span>
          </div>
          {invoices.length === 0 ? (
            <p className="text-xs text-[#E0E0E0]/60 py-4 text-center">No invoices created yet.</p>
          ) : (
            <div className="space-y-2 max-h-[340px] overflow-y-auto">
              {invoices.map((inv) => (
                <div
                  key={inv.id}
                  className="rounded-lg border border-white/10 bg-[var(--bg)] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#E0E0E0] truncate">
                      {inv.clientName} · {inv.title}
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[#B39DDB] mt-0.5">
                      ${inv.amount.toLocaleString()} {inv.currency} · {inv.status.toUpperCase()}
                      {inv.dueDate ? ` · Due ${inv.dueDate}` : ''}
                    </div>
                    {inv.paymentUrl && (
                      <a
                        href={inv.paymentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[#00B8D4] hover:underline mt-1"
                      >
                        <span>Open Stripe Checkout</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {inv.status !== 'paid' && (
                      <button
                        type="button"
                        disabled={busyId === inv.id}
                        onClick={() => void handleInvoiceAction(inv.id, 'mark_paid')}
                        className="px-2 py-1 rounded border border-[#4ADE80]/40 text-[11px] text-[#4ADE80] hover:bg-[#4ADE80]/15 cursor-pointer"
                      >
                        Mark Paid
                      </button>
                    )}
                    {inv.status !== 'paid' && (
                      <button
                        type="button"
                        disabled={busyId === inv.id}
                        onClick={() => void handleInvoiceAction(inv.id, 'stripe_checkout')}
                        className="px-2 py-1 rounded border border-[#00B8D4]/40 text-[11px] text-[#00B8D4] hover:bg-[#00B8D4]/15 cursor-pointer"
                      >
                        {readiness?.providers.hasStripeSecretKey ? 'Stripe Link' : 'Payment Link'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleInvoiceAction(inv.id, 'delete')}
                      className="p-1 text-[#E0E0E0]/50 hover:text-[#FF80AB] cursor-pointer"
                      aria-label="Delete invoice"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <h3 className="text-sm font-semibold text-[#E0E0E0]">
              Recurring Retainers ({subscriptions.length})
            </h3>
            <span className="text-[11px] font-mono-tabular text-[#00B8D4]">
              ARR ${(mrrTotal * 12).toLocaleString()}
            </span>
          </div>
          {subscriptions.length === 0 ? (
            <p className="text-xs text-[#E0E0E0]/60 py-4 text-center">
              No recurring retainers created yet.
            </p>
          ) : (
            <div className="space-y-2 max-h-[340px] overflow-y-auto">
              {subscriptions.map((sub) => (
                <div
                  key={sub.id}
                  className="rounded-lg border border-white/10 bg-[var(--bg)] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#E0E0E0] truncate">
                      {sub.clientName} · {sub.planName}
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[#B39DDB] mt-0.5">
                      ${sub.amount.toLocaleString()} / {sub.intervalUnit} (${sub.monthlyEquivalent.toLocaleString()}/mo) · {sub.status.toUpperCase()}
                    </div>
                    {sub.checkoutUrl && (
                      <a
                        href={sub.checkoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[#00B8D4] hover:underline mt-1"
                      >
                        <span>Stripe Subscription Link</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === sub.id}
                      onClick={() =>
                        void handleSubscriptionAction(
                          sub.id,
                          sub.status === 'active' ? 'pause' : 'activate'
                        )
                      }
                      className="px-2 py-1 rounded border border-white/20 text-[11px] text-[#E0E0E0] hover:border-[#00B8D4] cursor-pointer"
                    >
                      {sub.status === 'active' ? 'Pause' : 'Resume'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === sub.id}
                      onClick={() => void handleSubscriptionAction(sub.id, 'stripe_checkout')}
                      className="px-2 py-1 rounded border border-[#00B8D4]/40 text-[11px] text-[#00B8D4] hover:bg-[#00B8D4]/15 cursor-pointer"
                    >
                      {readiness?.providers.hasStripeSecretKey ? 'Stripe Plan' : 'Plan Link'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSubscriptionAction(sub.id, 'delete')}
                      className="p-1 text-[#E0E0E0]/50 hover:text-[#FF80AB] cursor-pointer"
                      aria-label="Delete subscription"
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
    </div>
  );
};

interface ContractsPanelProps {
  token: string;
  readiness: BusinessReadinessReport | null;
  contracts: BusinessContract[];
  engagements: SimpleEngagementOption[];
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export const ContractsAndESignPanel: React.FC<ContractsPanelProps> = ({
  token,
  readiness,
  contracts,
  engagements,
  onRefresh,
  onError,
  onNotice,
}) => {
  const [engagementId, setEngagementId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [contractType, setContractType] = useState<'MSA' | 'SOW' | 'NDA' | 'Retainer'>('SOW');
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('5000');
  const [termsMarkdown, setTermsMarkdown] = useState(
    '1. Authorized Scope & Written Permission\nClient authorizes ARTEX AI security personnel to assess the explicitly enumerated assets.\n\n2. Confidentiality & Protected Findings Vault\nAll technical vulnerability evidence remains confidential inside ARTEX protected vaults.\n\n3. Payment & Retest Window\nFee due per schedule; one verification retest window is included within 30 days.'
  );
  const [selectedId, setSelectedId] = useState<string>(contracts[0]?.id || '');
  const [signerName, setSignerName] = useState('');
  const [signerEmail, setSignerEmail] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [webhookSecret, setWebhookSecret] = useState('');
  const [savingPolicy, setSavingPolicy] = useState(false);

  const selectedContract =
    contracts.find((c) => c.id === selectedId) || contracts[0] || null;

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      await apiRequest('/business/providers', token, {
        method: 'PUT',
        body: JSON.stringify({
          contractsProvider: webhookSecret.trim() ? 'webhook_esign' : 'artex_esign',
          ...(webhookSecret.trim() ? { esignWebhookSecret: webhookSecret.trim() } : {}),
        }),
      });
      setWebhookSecret('');
      onNotice('Contract & E-Signature policy updated.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleCreateContract = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiRequest<BusinessContract>('/business/contracts', token, {
        method: 'POST',
        body: JSON.stringify({
          engagementId,
          clientName: clientName.trim(),
          clientEmail: clientEmail.trim(),
          contractType,
          title: title.trim(),
          termsMarkdown: termsMarkdown.trim(),
          contractValue: Math.max(0, Number(value) || 0),
          currency: 'USD',
        }),
      });
      setEngagementId('');
      setClientName('');
      setClientEmail('');
      setTitle('');
      setSelectedId(created.id);
      onNotice(`Contract "${created.title}" created and ready for signature.`);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleUpdateContractStatus = async (id: string, status: 'sent' | 'void') => {
    try {
      await apiRequest(`/business/contracts/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onNotice(`Contract marked ${status}.`);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleSignContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContract) return;
    try {
      const res = await apiRequest<{ signatureHash: string }>(
        `/business/contracts/${selectedContract.id}/sign`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            signerName: signerName.trim(),
            signerEmail: signerEmail.trim(),
            acceptedTerms,
          }),
        }
      );
      setSignerName('');
      setSignerEmail('');
      setAcceptedTerms(false);
      onNotice(`Signed & sealed with SHA-256 digest: ${res.signatureHash.slice(0, 16)}...`);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleDownloadContract = (c: BusinessContract) => {
    const content = [
      `# ${c.contractType}: ${c.title}`,
      `Client: ${c.clientName} (${c.clientEmail || 'N/A'})`,
      `Contract Value: $${c.contractValue.toLocaleString()} ${c.currency}`,
      `Status: ${c.status.toUpperCase()}`,
      c.signedAt ? `Signed At: ${c.signedAt}` : 'Signed At: Pending',
      c.signerName ? `Signer: ${c.signerName} <${c.signerEmail}>` : '',
      c.signatureHash ? `SHA-256 Signature Seal: ${c.signatureHash}` : '',
      '',
      '---',
      '',
      c.termsMarkdown,
    ]
      .filter(Boolean)
      .join('\n');
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `artex-contract-${c.id.slice(0, 8)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-5 space-y-4">
        <form
          onSubmit={handleCreateContract}
          className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <h2 className="text-sm font-semibold text-[#E0E0E0]">
              New Agreement / SOW / Authorization
            </h2>
            <FileSignature className="w-4 h-4 text-[#00B8D4]" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={contractType}
              onChange={(e) =>
                setContractType(e.target.value as 'MSA' | 'SOW' | 'NDA' | 'Retainer')
              }
              className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            >
              <option value="SOW">SOW (Statement of Work)</option>
              <option value="MSA">MSA (Master Services)</option>
              <option value="NDA">Mutual NDA</option>
              <option value="Retainer">Security Retainer</option>
            </select>
            <input
              type="number"
              min="0"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Value USD"
              className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
            />
          </div>
          {engagements.length > 0 && (
            <select
              value={engagementId}
              onChange={(e) => {
                const id = e.target.value;
                setEngagementId(id);
                const found = engagements.find((x) => x.id === id);
                if (found && !clientName.trim()) {
                  setClientName(found.clientName);
                }
              }}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            >
              <option value="">Link to engagement (optional)</option>
              {engagements.map((eng) => (
                <option key={eng.id} value={eng.id}>
                  {eng.clientName} (${eng.contractValue.toLocaleString()})
                </option>
              ))}
            </select>
          )}
          <input
            type="text"
            required
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            placeholder="Client legal entity"
            className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
          />
          <input
            type="email"
            value={clientEmail}
            onChange={(e) => setClientEmail(e.target.value)}
            placeholder="Authorized signer email"
            className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
          />
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Agreement title (e.g. Q1 External App Assessment)"
            className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
          />
          <textarea
            rows={5}
            required
            value={termsMarkdown}
            onChange={(e) => setTermsMarkdown(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
          />
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Agreement Draft</span>
          </button>
        </form>

        <form
          onSubmit={handleSavePolicy}
          className="bg-[var(--surface)] border border-white/10 rounded-xl p-4 space-y-2.5 text-xs"
        >
          <div className="font-semibold text-[#E0E0E0]">
            Optional External E-Sign Webhook Verification
          </div>
          <p className="text-[11px] text-[#B39DDB]">
            ARTEX&apos;s built-in SHA-256 signature seal is active. Add an optional webhook secret if syncing signed events from an external e-sign provider.
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              dir="ltr"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              placeholder={
                readiness?.providers.hasEsignWebhookSecret
                  ? `Configured (${readiness.providers.esignWebhookSecretPreview})`
                  : 'Optional webhook secret...'
              }
              className="flex-1 px-3 py-1.5 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
            />
            <button
              type="submit"
              disabled={savingPolicy}
              className="px-3 py-1.5 rounded-lg border border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
            >
              Save
            </button>
          </div>
        </form>
      </div>

      <div className="lg:col-span-7 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-2">
          <h3 className="text-sm font-semibold text-[#E0E0E0]">
            Contracts &amp; Signature Vault ({contracts.length})
          </h3>
          {selectedContract && (
            <div className="flex flex-wrap items-center gap-1.5">
              {selectedContract.status === 'draft' && (
                <button
                  type="button"
                  onClick={() => void handleUpdateContractStatus(selectedContract.id, 'sent')}
                  className="px-2.5 py-1 rounded border border-[#00B8D4]/40 text-xs text-[#00B8D4] hover:bg-[#00B8D4]/15 cursor-pointer"
                >
                  Mark Sent
                </button>
              )}
              {(selectedContract.status === 'draft' || selectedContract.status === 'sent') && (
                <button
                  type="button"
                  onClick={() => void handleUpdateContractStatus(selectedContract.id, 'void')}
                  className="px-2.5 py-1 rounded border border-[#FF80AB]/40 text-xs text-[#FF80AB] hover:bg-[#FF80AB]/15 cursor-pointer"
                >
                  Void
                </button>
              )}
              <button
                type="button"
                onClick={() => handleDownloadContract(selectedContract)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-[#00B8D4]/40 text-xs text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Signed Record</span>
              </button>
            </div>
          )}
        </div>

        <div className="space-y-2 max-h-48 overflow-y-auto">
          {contracts.length === 0 ? (
            <p className="text-xs text-[#E0E0E0]/60 py-4 text-center">
              No contracts drafted yet. Create one on the left to seal &amp; sign.
            </p>
          ) : (
            contracts.map((c) => (
              <div
                key={c.id}
                onClick={() => setSelectedId(c.id)}
                className={`p-3 rounded-lg border text-xs cursor-pointer flex items-center justify-between gap-2 ${
                  selectedContract?.id === c.id
                    ? 'border-[#00B8D4] bg-[#00B8D4]/10'
                    : 'border-white/10 bg-[var(--bg)] hover:border-white/25'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#E0E0E0] truncate">
                    [{c.contractType}] {c.title} · {c.clientName}
                  </div>
                  <div className="font-mono-tabular text-[11px] text-[#B39DDB]">
                    ${c.contractValue.toLocaleString()} · {c.status.toUpperCase()}
                    {c.signedAt ? ` · Signed ${c.signedAt.slice(0, 10)}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async (ev) => {
                    ev.stopPropagation();
                    await apiRequest(`/business/contracts/${c.id}`, token, { method: 'DELETE' });
                    await onRefresh();
                  }}
                  className="p-1 text-[#E0E0E0]/50 hover:text-[#FF80AB] cursor-pointer"
                  aria-label="Delete contract"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        {selectedContract && (
          <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
              <span className="font-semibold text-[#E0E0E0]">
                {selectedContract.contractType}: {selectedContract.title}
              </span>
              <span
                className={`font-mono-tabular font-semibold ${
                  selectedContract.status === 'signed' ? 'text-[#4ADE80]' : 'text-[#FDE047]'
                }`}
              >
                {selectedContract.status.toUpperCase()}
              </span>
            </div>
            <div className="whitespace-pre-wrap text-[11px] text-[#E0E0E0]/85 max-h-40 overflow-y-auto leading-relaxed">
              {selectedContract.termsMarkdown}
            </div>

            {selectedContract.status === 'signed' ? (
              <div className="rounded-lg border border-[#4ADE80]/30 bg-[#4ADE80]/10 p-3 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-[#4ADE80]">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Cryptographically Signed &amp; Sealed</span>
                </div>
                <div className="text-[11px] text-[#E0E0E0]">
                  Signer: {selectedContract.signerName} ({selectedContract.signerEmail}) · {selectedContract.signedAt}
                </div>
                <div className="text-[10px] font-mono-tabular text-[#B39DDB] break-all">
                  SHA-256 Seal: {selectedContract.signatureHash}
                </div>
              </div>
            ) : (
              <form onSubmit={handleSignContract} className="space-y-2 border-t border-white/10 pt-3">
                <div className="font-semibold text-[#00B8D4]">Capture Legal E-Signature</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    placeholder="Signer full legal name"
                    className="px-3 py-2 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                  />
                  <input
                    type="email"
                    required
                    value={signerEmail}
                    onChange={(e) => setSignerEmail(e.target.value)}
                    placeholder="Signer email address"
                    className="px-3 py-2 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                  />
                </div>
                <label className="flex items-center gap-2 text-[11px] text-[#E0E0E0]/85 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="accent-[#00B8D4]"
                  />
                  <span>
                    I confirm intent to execute this agreement electronically and seal it with a SHA-256 timestamp digest.
                  </span>
                </label>
                <button
                  type="submit"
                  disabled={!acceptedTerms}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#4ADE80] text-[#141417] text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Sign &amp; Seal Agreement</span>
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface CommsAndSchedulerProps {
  token: string;
  readiness: BusinessReadinessReport | null;
  commLogs: BusinessCommLog[];
  jobs: ScheduledJobRecord[];
  runs: ScheduledJobRunRecord[];
  agents: SimpleAgentOption[];
  workflows: SimpleWorkflowOption[];
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export const CommsAndSchedulerPanel: React.FC<CommsAndSchedulerProps> = ({
  token,
  readiness,
  commLogs,
  jobs,
  runs,
  agents,
  workflows,
  onRefresh,
  onError,
  onNotice,
}) => {
  // Provider Credentials state
  const [twilioSid, setTwilioSid] = useState('');
  const [twilioToken, setTwilioToken] = useState('');
  const [twilioFrom, setTwilioFrom] = useState(readiness?.providers.twilioFromNumber || '');
  const [resendKey, setResendKey] = useState('');
  const [resendFrom, setResendFrom] = useState(readiness?.providers.resendFromEmail || '');
  const [schedulerEnabled, setSchedulerEnabled] = useState(
    readiness?.providers.schedulerEnabled ?? true
  );
  const [savingCreds, setSavingCreds] = useState(false);

  // Dispatch form
  const [dispatchProvider, setDispatchProvider] = useState<'twilio' | 'resend' | 'ghl'>('twilio');
  const [dispatchChannel, setDispatchChannel] = useState<'sms' | 'phone' | 'email'>('sms');
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [sendingComm, setSendingComm] = useState(false);

  // Scheduler Job Builder
  const [jobName, setJobName] = useState('');
  const [actionType, setActionType] = useState<ScheduledJobRecord['actionType']>(
    'retainer_billing_check'
  );
  const [targetId, setTargetId] = useState('');
  const [intervalMinutes, setIntervalMinutes] = useState('60');
  const [runningJobId, setRunningJobId] = useState<string | null>(null);

  const handleSaveCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCreds(true);
    try {
      await apiRequest('/business/providers', token, {
        method: 'PUT',
        body: JSON.stringify({
          ...(twilioSid.trim() ? { twilioAccountSid: twilioSid.trim() } : {}),
          ...(twilioToken.trim() ? { twilioAuthToken: twilioToken.trim() } : {}),
          twilioFromNumber: twilioFrom.trim(),
          ...(resendKey.trim() ? { resendApiKey: resendKey.trim() } : {}),
          resendFromEmail: resendFrom.trim(),
          schedulerEnabled,
        }),
      });
      setTwilioSid('');
      setTwilioToken('');
      setResendKey('');
      onNotice('Communications & Scheduler settings updated securely on server.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSavingCreds(false);
    }
  };

  const handleSendComm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingComm(true);
    try {
      await apiRequest('/business/communications/send', token, {
        method: 'POST',
        body: JSON.stringify({
          provider: dispatchProvider,
          channel: dispatchChannel,
          recipient: recipient.trim(),
          subject: subject.trim(),
          message: messageBody.trim(),
        }),
      });
      setMessageBody('');
      onNotice(`Dispatched ${dispatchChannel.toUpperCase()} via ${dispatchProvider}.`);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSendingComm(false);
    }
  };

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/business/scheduler/jobs', token, {
        method: 'POST',
        body: JSON.stringify({
          name: jobName.trim(),
          actionType,
          targetId: targetId.trim(),
          intervalMinutes: Math.max(1, Number(intervalMinutes) || 60),
          enabled: true,
        }),
      });
      setJobName('');
      onNotice('Scheduled background job created.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleRunJobNow = async (id: string) => {
    setRunningJobId(id);
    try {
      const res = await apiRequest<{ status: string; summary: string }>(
        `/business/scheduler/jobs/${id}/run`,
        token,
        { method: 'POST' }
      );
      onNotice(`Job ${res.status}: ${res.summary}`);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setRunningJobId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Row 1: Provider Config + Live Dispatch */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveCreds}
          className="lg:col-span-5 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <div>
              <h2 className="text-sm font-semibold text-[#E0E0E0]">
                Telephone, SMS &amp; Email Providers
              </h2>
              <p className="text-[11px] font-mono-tabular text-[#B39DDB]">
                Twilio Voice/SMS · Resend Email · GoHighLevel
              </p>
            </div>
            <Phone className="w-4 h-4 text-[#00B8D4]" />
          </div>

          <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-3 space-y-2 text-xs">
            <div className="font-semibold text-[#E0E0E0] flex items-center justify-between">
              <span>Twilio Voice &amp; SMS (Optional)</span>
              <span className="font-mono-tabular text-[11px] text-[#4ADE80]">
                {readiness?.providers.hasTwilioCredentials
                  ? `Connected (${readiness.providers.twilioAccountSidPreview})`
                  : 'Local Mode Active'}
              </span>
            </div>
            <input
              type="text"
              dir="ltr"
              value={twilioSid}
              onChange={(e) => setTwilioSid(e.target.value)}
              placeholder="Twilio Account SID (AC...)"
              className="w-full px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="password"
                dir="ltr"
                value={twilioToken}
                onChange={(e) => setTwilioToken(e.target.value)}
                placeholder="Twilio Auth Token"
                className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
              />
              <input
                type="text"
                dir="ltr"
                value={twilioFrom}
                onChange={(e) => setTwilioFrom(e.target.value)}
                placeholder="From +15551234567"
                className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
              />
            </div>
          </div>

          <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-3 space-y-2 text-xs">
            <div className="font-semibold text-[#E0E0E0] flex items-center justify-between">
              <span>Resend Transactional Email (Optional)</span>
              <span className="font-mono-tabular text-[11px] text-[#4ADE80]">
                {readiness?.providers.hasResendKey
                  ? `Configured (${readiness.providers.resendKeyPreview})`
                  : 'Local Mode Active'}
              </span>
            </div>
            <input
              type="password"
              dir="ltr"
              value={resendKey}
              onChange={(e) => setResendKey(e.target.value)}
              placeholder="Resend API Key (re_...)"
              className="w-full px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
            />
            <input
              type="email"
              dir="ltr"
              value={resendFrom}
              onChange={(e) => setResendFrom(e.target.value)}
              placeholder="Verified Sender Email (security@yourdomain.com)"
              className="w-full px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#E0E0E0] cursor-pointer">
            <input
              type="checkbox"
              checked={schedulerEnabled}
              onChange={(e) => setSchedulerEnabled(e.target.checked)}
              className="accent-[#00B8D4]"
            />
            <span>Enable server background scheduler (30-second interval worker)</span>
          </label>

          <button
            type="submit"
            disabled={savingCreds}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
          >
            {savingCreds ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Provider Settings</span>
          </button>
        </form>

        <div className="lg:col-span-7 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <h3 className="text-sm font-semibold text-[#E0E0E0]">
              Outbound Telephone, SMS &amp; Email Dispatch
            </h3>
            <Mail className="w-4 h-4 text-[#00B8D4]" />
          </div>

          <form onSubmit={handleSendComm} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={dispatchProvider}
                onChange={(e) => {
                  const p = e.target.value as 'twilio' | 'resend' | 'ghl';
                  setDispatchProvider(p);
                  if (p === 'resend') setDispatchChannel('email');
                  if (p === 'twilio' && dispatchChannel === 'email') setDispatchChannel('sms');
                }}
                className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
              >
                <option value="twilio">Twilio (SMS / Phone)</option>
                <option value="resend">Resend (Email)</option>
                <option value="ghl">GoHighLevel (Email / SMS)</option>
              </select>
              <select
                value={dispatchChannel}
                onChange={(e) => setDispatchChannel(e.target.value as 'sms' | 'phone' | 'email')}
                className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
              >
                {dispatchProvider !== 'resend' && <option value="sms">SMS Message</option>}
                {dispatchProvider === 'twilio' && <option value="phone">Outbound Voice Call</option>}
                {dispatchProvider !== 'twilio' && <option value="email">Email Message</option>}
              </select>
              <input
                type="text"
                required
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder={
                  dispatchProvider === 'ghl'
                    ? 'GHL Contact ID'
                    : dispatchChannel === 'email'
                    ? 'client@company.com'
                    : '+15551234567'
                }
                className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
              />
            </div>

            {dispatchChannel === 'email' && (
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Email subject line"
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
              />
            )}

            <textarea
              rows={2}
              required
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              placeholder={
                dispatchChannel === 'phone'
                  ? 'Spoken security briefing / callback alert...'
                  : 'Message content...'
              }
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            />

            <button
              type="submit"
              disabled={sendingComm}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#00B8D4] bg-[#00B8D4]/15 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
            >
              {sendingComm ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>Send {dispatchChannel.toUpperCase()}</span>
            </button>
          </form>

          <div className="border-t border-white/10 pt-3">
            <div className="text-xs font-semibold text-[#B39DDB] mb-2">
              Recent Dispatch Log ({commLogs.length})
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {commLogs.length === 0 ? (
                <p className="text-xs text-[#E0E0E0]/60">No external messages dispatched yet.</p>
              ) : (
                commLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded border border-white/10 bg-[var(--bg)] px-3 py-2 text-[11px] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-mono-tabular text-[#00B8D4] uppercase">
                        {log.provider}/{log.channel}
                      </span>{' '}
                      <span className="text-[#E0E0E0]">→ {log.recipient}</span>
                      {log.errorMessage && (
                        <div className="text-[#FF80AB] truncate">{log.errorMessage}</div>
                      )}
                    </div>
                    <span
                      className={`font-mono-tabular shrink-0 ${
                        log.status === 'sent' ? 'text-[#4ADE80]' : 'text-[#FF80AB]'
                      }`}
                    >
                      {log.status.toUpperCase()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Background Scheduler */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleCreateJob}
          className="lg:col-span-5 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <div>
              <h3 className="text-sm font-semibold text-[#E0E0E0]">
                Background Operations Scheduler
              </h3>
              <p className="text-[11px] font-mono-tabular text-[#B39DDB]">
                Server interval loop · Workflow, Agent, Retainer &amp; GHL checks
              </p>
            </div>
            <Clock className="w-4 h-4 text-[#00B8D4]" />
          </div>

          <input
            type="text"
            required
            value={jobName}
            onChange={(e) => setJobName(e.target.value)}
            placeholder="Job name (e.g. Hourly Retainer & Invoice Audit)"
            className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              value={actionType}
              onChange={(e) => {
                setActionType(e.target.value as ScheduledJobRecord['actionType']);
                setTargetId('');
              }}
              className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            >
              <option value="retainer_billing_check">Retainer &amp; Invoice Check</option>
              <option value="stripe_billing_loop_sync">Stripe -&gt; GHL Billing Loop Sync</option>
              <option value="ghl_health_sync">GoHighLevel Sync Check</option>
              <option value="run_workflow">Run Saved Workflow</option>
              <option value="agent_task">Run AI Agent Task</option>
            </select>
            <select
              value={intervalMinutes}
              onChange={(e) => setIntervalMinutes(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
            >
              <option value="15">Every 15 minutes</option>
              <option value="60">Every 1 hour</option>
              <option value="360">Every 6 hours</option>
              <option value="1440">Daily (24 hours)</option>
              <option value="10080">Weekly</option>
            </select>
          </div>

          {actionType === 'run_workflow' && (
            <select
              required
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            >
              <option value="">Select enabled workflow...</option>
              {workflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          )}

          {actionType === 'agent_task' && (
            <select
              required
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            >
              <option value="">Select enabled AI agent...</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Schedule Recurring Job</span>
          </button>
        </form>

        <div className="lg:col-span-7 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <h3 className="text-sm font-semibold text-[#E0E0E0]">
              Scheduled Jobs ({jobs.length}) &amp; Execution Log ({runs.length})
            </h3>
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="inline-flex items-center gap-1 text-xs text-[#00B8D4] hover:underline cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto">
            {jobs.length === 0 ? (
              <p className="text-xs text-[#E0E0E0]/60 py-3 text-center">
                No scheduled jobs configured yet.
              </p>
            ) : (
              jobs.map((job) => (
                <div
                  key={job.id}
                  className="rounded-lg border border-white/10 bg-[var(--bg)] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#E0E0E0] truncate">{job.name}</div>
                    <div className="font-mono-tabular text-[11px] text-[#B39DDB]">
                      {job.actionType} · every {job.intervalMinutes}m · {job.enabled ? 'ACTIVE' : 'PAUSED'} · last: {job.lastStatus}
                    </div>
                    {job.lastSummary && (
                      <div className="text-[11px] text-[#E0E0E0]/75 truncate mt-0.5">
                        {job.lastSummary}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={runningJobId === job.id}
                      onClick={() => void handleRunJobNow(job.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#00B8D4]/40 text-[11px] text-[#00B8D4] hover:bg-[#00B8D4]/15 cursor-pointer"
                    >
                      {runningJobId === job.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Play className="w-3 h-3" />
                      )}
                      <span>Run Now</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/business/scheduler/jobs/${job.id}`, token, {
                          method: 'PATCH',
                          body: JSON.stringify({ enabled: !job.enabled }),
                        });
                        await onRefresh();
                      }}
                      className="p-1.5 rounded border border-white/15 text-[#E0E0E0]/75 hover:border-[#00B8D4] cursor-pointer"
                      aria-label={job.enabled ? 'Pause job' : 'Resume job'}
                    >
                      {job.enabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/business/scheduler/jobs/${job.id}`, token, {
                          method: 'DELETE',
                        });
                        await onRefresh();
                      }}
                      className="p-1 text-[#E0E0E0]/50 hover:text-[#FF80AB] cursor-pointer"
                      aria-label="Delete job"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {runs.length > 0 && (
            <div className="border-t border-white/10 pt-3">
              <div className="text-xs font-semibold text-[#B39DDB] mb-2">Recent Run History</div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {runs.map((r) => (
                  <div
                    key={r.id}
                    className="rounded border border-white/10 bg-[var(--bg)] px-3 py-1.5 text-[11px] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-semibold text-[#E0E0E0]">{r.jobName}</span>
                      <span className="text-[#B39DDB]"> · {r.triggerSource} · {r.summary || r.error}</span>
                    </div>
                    <span
                      className={`font-mono-tabular shrink-0 ${
                        r.status === 'completed' ? 'text-[#4ADE80]' : 'text-[#FF80AB]'
                      }`}
                    >
                      {r.status.toUpperCase()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
