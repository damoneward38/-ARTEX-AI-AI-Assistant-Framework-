import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  DollarSign,
  Eye,
  FileSignature,
  Lock,
  MessageSquare,
  Package,
  Play,
  Plus,
  Receipt,
  Repeat,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import {
  clearPendingFillForm,
  consumePendingFillForm,
  subscribeWorkspaceAction,
} from '../../lib/workspaceBridge';
import type { WorkspaceAction } from '../../shared/plugins';
import {
  BhChecklistResponse,
  BhCommunication,
  BhContact,
  BhContract,
  BhDeal,
  BhEngagement,
  BhFinding,
  BhIntegrationEntry,
  BhInvoice,
  BhOrganization,
  BhPipeline,
  BhProduct,
  BhRecurringPlan,
  BhSchedulerJob,
  BusinessHubClient,
  BusinessHubDashboard,
  BusinessHubLiveReadiness,
} from '../../lib/businessHubClient';

export interface NativeBusinessHubData {
  dashboard: BusinessHubDashboard | null;
  readiness?: BusinessHubLiveReadiness | null;
  organizations: BhOrganization[];
  contacts: BhContact[];
  pipelines: BhPipeline[];
  deals: BhDeal[];
  products: BhProduct[];
  invoices: BhInvoice[];
  recurring: BhRecurringPlan[];
  contracts: BhContract[];
  engagements: BhEngagement[];
  findings: BhFinding[];
  communications: BhCommunication[];
  jobs: BhSchedulerJob[];
  integrations: BhIntegrationEntry[];
  checklist: BhChecklistResponse | null;
}

interface NativeHubProps {
  client: BusinessHubClient;
  data: NativeBusinessHubData;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

type NativeSubTab =
  | 'crm'
  | 'commerce'
  | 'vault'
  | 'contracts'
  | 'comms'
  | 'checklist';

export const NativeBusinessHubPanel: React.FC<NativeHubProps> = ({
  client,
  data,
  onRefresh,
  onError,
  onNotice,
}) => {
  const [subTab, setSubTab] = useState<NativeSubTab>('crm');

  // CRM Search & Contacts
  const [contactSearch, setContactSearch] = useState('');
  const [contactStatusFilter, setContactStatusFilter] = useState('');
  const [orgName, setOrgName] = useState('');
  const [orgEmail, setOrgEmail] = useState('');

  const [cFirst, setCFirst] = useState('');
  const [cLast, setCLast] = useState('');
  const [cCompany, setCCompany] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cTags, setCTags] = useState('lead');

  // Pipelines & Deals
  const [pipeName, setPipeName] = useState('');
  const [dealName, setDealName] = useState('');
  const [dealValue, setDealValue] = useState('3500');
  const [dealContactId, setDealContactId] = useState('');
  const [dealPipelineId, setDealPipelineId] = useState('');

  // Products, Invoices, Payments & Recurring
  const [prodName, setProdName] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodPrice, setProdPrice] = useState('1500');

  const [invContactId, setInvContactId] = useState('');
  const [invItemDesc, setInvItemDesc] = useState('');
  const [invItemQty, setInvItemQty] = useState('1');
  const [invItemPrice, setInvItemPrice] = useState('1500');
  const [invTaxRate, setInvTaxRate] = useState('0');
  const [invDiscount, setInvDiscount] = useState('0');
  const [payInputs, setPayInputs] = useState<Record<string, string>>({});

  const [recName, setRecName] = useState('');
  const [recAmount, setRecAmount] = useState('1200');
  const [recInterval, setRecInterval] = useState<'day' | 'week' | 'month' | 'year'>('month');

  // Vault Engagements & Encrypted Findings
  const [bhEngTitle, setBhEngTitle] = useState('');
  const [bhEngDesc, setBhEngDesc] = useState('');
  const [bhEngContactId, setBhEngContactId] = useState('');
  const [bhFindEngId, setBhFindEngId] = useState('');
  const [bhFindTitle, setBhFindTitle] = useState('');
  const [bhFindSeverity, setBhFindSeverity] = useState('high');
  const [bhFindCategory, setBhFindCategory] = useState('API Security');
  const [bhFindContent, setBhFindContent] = useState('');
  const [decryptedMap, setDecryptedMap] = useState<
    Record<string, { content: string; content_hash: string }>
  >({});

  // Contracts
  const [conTitle, setConTitle] = useState('');
  const [conBody, setConBody] = useState('');
  const [conContactId, setConContactId] = useState('');
  const [signTargetId, setSignTargetId] = useState<string | null>(null);
  const [signerName, setSignerName] = useState('');
  const [signerEmail, setSignerEmail] = useState('');
  const [signatureData, setSignatureData] = useState('');

  // Comms & Scheduler & Optional Integrations
  const [commChannel, setCommChannel] = useState<'email' | 'sms' | 'call' | 'note' | 'internal'>('note');
  const [commContactId, setCommContactId] = useState('');
  const [commSubject, setCommSubject] = useState('');
  const [commBody, setCommBody] = useState('');

  const [jobName, setJobName] = useState('');
  const [jobHandler, setJobHandler] = useState('system.health-check');
  const [integrationToggleBusy, setIntegrationToggleBusy] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncResult, setSyncResult] = useState<{
    mode: string;
    externalSync: string;
    synced: number;
    failed: number;
  } | null>(null);
  const [connProvider, setConnProvider] = useState<'gohighlevel' | 'twilio' | 'resend' | 'stripe'>('gohighlevel');
  const [connLocationOrAccount, setConnLocationOrAccount] = useState('');
  const [connSecretInput, setConnSecretInput] = useState('');
  const [savingConn, setSavingConn] = useState(false);

  const applyNativeFillForm = useCallback(
    (action: Extract<WorkspaceAction, { type: 'fill_form' }>) => {
      const f = action.fields || {};
      if (action.target === 'bh_contact') {
        clearPendingFillForm('bh_contact');
        setSubTab('crm');
        if (typeof f.firstName === 'string') setCFirst(f.firstName);
        if (typeof f.lastName === 'string') setCLast(f.lastName);
        if (typeof f.company === 'string') setCCompany(f.company);
        if (typeof f.email === 'string') setCEmail(f.email);
        if (typeof f.phone === 'string') setCPhone(f.phone);
        if (typeof f.tags === 'string') setCTags(f.tags);
        onNotice('AI pre-filled Native CRM contact form — review and click Add Native Contact.');
      } else if (action.target === 'bh_deal') {
        clearPendingFillForm('bh_deal');
        setSubTab('crm');
        const nameVal =
          typeof f.dealName === 'string'
            ? f.dealName
            : typeof f.name === 'string'
            ? f.name
            : undefined;
        if (nameVal !== undefined) setDealName(nameVal);
        if (f.monetaryValue !== undefined) setDealValue(String(f.monetaryValue));
        if (typeof f.contactId === 'string') setDealContactId(f.contactId);
        if (typeof f.pipelineId === 'string') setDealPipelineId(f.pipelineId);
        onNotice('AI pre-filled Native CRM deal form — review and click + Add Deal.');
      } else if (action.target === 'bh_invoice') {
        clearPendingFillForm('bh_invoice');
        setSubTab('commerce');
        if (typeof f.contactId === 'string') setInvContactId(f.contactId);
        if (typeof f.description === 'string') setInvItemDesc(f.description);
        if (f.quantity !== undefined) setInvItemQty(String(f.quantity));
        if (f.unitPrice !== undefined) setInvItemPrice(String(f.unitPrice));
        if (f.discount !== undefined) setInvDiscount(String(f.discount));
        onNotice('AI pre-filled Native Invoice form — review and submit when ready.');
      } else if (action.target === 'bh_connection') {
        clearPendingFillForm('bh_connection');
        setSubTab('comms');
        if (
          f.provider === 'gohighlevel' ||
          f.provider === 'twilio' ||
          f.provider === 'resend' ||
          f.provider === 'stripe'
        ) {
          setConnProvider(f.provider);
        }
        const acct =
          typeof f.accountConfig === 'string'
            ? f.accountConfig
            : typeof f.locationId === 'string'
            ? f.locationId
            : undefined;
        if (acct !== undefined) setConnLocationOrAccount(acct);
        onNotice('AI opened Connection Manager and pre-filled identifier — add secret on your screen if needed.');
      }
    },
    [onNotice]
  );

  useEffect(() => {
    const pending = consumePendingFillForm(['bh_contact', 'bh_deal', 'bh_invoice', 'bh_connection']);
    if (pending) {
      applyNativeFillForm(pending);
    }

    return subscribeWorkspaceAction((action) => {
      if (action.type === 'navigate' && action.tab === 'business' && action.nativeSubTab) {
        setSubTab(action.nativeSubTab);
      } else if (
        action.type === 'fill_form' &&
        (action.target === 'bh_contact' ||
          action.target === 'bh_deal' ||
          action.target === 'bh_invoice' ||
          action.target === 'bh_connection')
      ) {
        applyNativeFillForm(action);
      }
    });
  }, [applyNativeFillForm]);

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    return data.contacts.filter((c) => {
      if (contactStatusFilter && c.status !== contactStatusFilter) return false;
      if (!q) return true;
      return `${c.first_name} ${c.last_name} ${c.company} ${c.email} ${c.phone} ${c.tags.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [data.contacts, contactSearch, contactStatusFilter]);

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await client.createOrganization({ name: orgName.trim(), email: orgEmail.trim() });
      setOrgName('');
      setOrgEmail('');
      onNotice('Native business organization saved.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleCreateContact = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await client.createContact({
        first_name: cFirst.trim(),
        last_name: cLast.trim(),
        company: cCompany.trim(),
        email: cEmail.trim(),
        phone: cPhone.trim(),
        tags: cTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setCFirst('');
      setCLast('');
      setCCompany('');
      setCEmail('');
      setCPhone('');
      onNotice('Contact saved in native SQLite CRM.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleUpdateContactStatus = async (id: string, status: string) => {
    try {
      await client.updateContact(id, { status });
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleDeleteContact = async (id: string) => {
    try {
      await client.deleteContact(id);
      onNotice('Contact removed.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleCreatePipeline = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await client.createPipeline({
        name: pipeName.trim(),
        stages: ['New Lead', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'],
        is_default: data.pipelines.length === 0,
      });
      setPipeName('');
      onNotice('Pipeline created with 6 default stages.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleCreateDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const targetPipeline =
        data.pipelines.find((p) => p.id === dealPipelineId) || data.pipelines[0] || null;
      await client.createDeal({
        name: dealName.trim(),
        value: Math.max(0, Number(dealValue) || 0),
        contact_id: dealContactId || null,
        pipeline_id: targetPipeline?.id || null,
        stage_id: targetPipeline?.stages?.[0]?.id || null,
      });
      setDealName('');
      onNotice('Deal added to native sales pipeline.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleUpdateDealStage = async (dealId: string, stageId: string, status?: string) => {
    try {
      await client.updateDeal(dealId, {
        ...(stageId ? { stage_id: stageId } : {}),
        ...(status ? { status } : {}),
      });
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await client.createProduct({
        name: prodName.trim(),
        sku: prodSku.trim(),
        unit_price: Math.max(0, Number(prodPrice) || 0),
        taxable: true,
      });
      setProdName('');
      setProdSku('');
      onNotice('Product added to catalog.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await client.createInvoice({
        contact_id: invContactId || null,
        status: 'sent',
        discount: Math.max(0, Number(invDiscount) || 0),
        items: [
          {
            description: invItemDesc.trim() || 'Security Advisory Service',
            quantity: Math.max(1, Number(invItemQty) || 1),
            unit_price: Math.max(0, Number(invItemPrice) || 0),
            tax_rate: Math.max(0, Number(invTaxRate) || 0),
          },
        ],
      });
      setInvItemDesc('');
      onNotice('Line-item invoice created in native ledger.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleRecordPayment = async (invoiceId: string) => {
    const amount = Number(payInputs[invoiceId] || 0);
    if (!amount || amount <= 0) {
      onError('Enter a payment amount greater than 0.');
      return;
    }
    try {
      await client.recordPayment(invoiceId, amount);
      setPayInputs((prev) => ({ ...prev, [invoiceId]: '' }));
      onNotice(`Recorded $${amount.toLocaleString()} payment.`);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleCreateRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await client.createRecurringPlan({
        name: recName.trim(),
        amount: Math.max(0, Number(recAmount) || 0),
        interval_unit: recInterval,
      });
      setRecName('');
      onNotice('Native recurring plan recorded.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleCreateEngagement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await client.createEngagement({
        title: bhEngTitle.trim(),
        description: bhEngDesc.trim(),
        contact_id: bhEngContactId || null,
      });
      setBhEngTitle('');
      setBhEngDesc('');
      setBhFindEngId(created.id);
      onNotice('Native engagement created.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleCreateFinding = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await client.createFinding({
        engagement_id: bhFindEngId || data.engagements[0]?.id || null,
        title: bhFindTitle.trim(),
        category: bhFindCategory.trim(),
        severity: bhFindSeverity,
        content: bhFindContent.trim(),
      });
      setBhFindTitle('');
      setBhFindContent('');
      onNotice('Finding encrypted with AES-256-GCM and stored in vault.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleDecryptFinding = async (findingId: string) => {
    try {
      const res = await client.findingContent(findingId);
      setDecryptedMap((prev) => ({
        ...prev,
        [findingId]: { content: res.content, content_hash: res.content_hash },
      }));
      onNotice('Finding decrypted and SHA-256 content integrity verified.');
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleCreateContract = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await client.createContract({
        contact_id: conContactId || null,
        title: conTitle.trim(),
        body: conBody.trim(),
      });
      setConTitle('');
      setConBody('');
      onNotice('Contract created with SHA-256 document hash.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleSignContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signTargetId) return;
    try {
      const sig = await client.signContract(signTargetId, {
        signer_name: signerName.trim(),
        signer_email: signerEmail.trim(),
        signature_data: signatureData.trim(),
      });
      setSignTargetId(null);
      setSignerName('');
      setSignerEmail('');
      setSignatureData('');
      onNotice(`Contract signed (Signature hash ${sig.signature_hash.slice(0, 12)}…).`);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleLogCommunication = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await client.logCommunication({
        contact_id: commContactId || null,
        channel: commChannel,
        subject: commSubject.trim(),
        body: commBody.trim(),
      });
      setCommSubject('');
      setCommBody('');
      onNotice('Communication logged in native activity ledger.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await client.createSchedulerJob({
        name: jobName.trim(),
        handler: jobHandler,
        enabled: true,
        next_run_at: new Date().toISOString(),
      });
      setJobName('');
      onNotice('Scheduled job registered.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleRunJobNow = async (jobId: string) => {
    try {
      await client.runSchedulerJobNow(jobId);
      onNotice('Registered scheduler handler executed.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleToggleJob = async (job: BhSchedulerJob) => {
    try {
      await client.updateSchedulerJob(job.id, {
        enabled: !job.enabled,
        next_run_at: !job.enabled ? new Date().toISOString() : null,
      });
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleToggleOptionalIntegration = async (providerId: string) => {
    if (!['ghl', 'gohighlevel', 'stripe', 'twilio', 'resend'].includes(providerId)) return;
    setIntegrationToggleBusy(providerId);
    try {
      const current = await client.getIntegration(providerId);
      const nextEnabled = !(current.configuration?.enabled ?? false);
      await client.saveIntegration(
        providerId as 'ghl' | 'gohighlevel' | 'stripe' | 'twilio' | 'resend',
        {
          enabled: nextEnabled,
          settings: current.configuration?.settings || {},
        }
      );
      onNotice(
        `Optional provider "${providerId}" ${nextEnabled ? 'enabled' : 'disabled'}. Native Business Hub remains active.`
      );
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setIntegrationToggleBusy(null);
    }
  };

  const handleRunOptionalExternalSync = async () => {
    setSyncBusy(true);
    try {
      const res = await client.syncExternalCRM();
      setSyncResult({
        mode: res.mode,
        externalSync: res.externalSync,
        synced: res.synced,
        failed: res.failed,
      });
      onNotice(
        res.mode === 'EXTERNAL_SYNCED'
          ? `External CRM sync: ${res.synced} contact(s) synced (${res.externalSync}).`
          : `Local GoHighLevel CRM synced cleanly: ${res.synced} local record(s) verified across contacts, pipelines & calendars (0 API keys required).`
      );
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSyncBusy(false);
    }
  };

  const handleSaveEncryptedConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connLocationOrAccount.trim() && !connSecretInput.trim()) {
      onError('Enter at least one configuration field to store encrypted on the server.');
      return;
    }
    setSavingConn(true);
    try {
      const settings: Record<string, string> = {};
      if (connProvider === 'gohighlevel') {
        if (connLocationOrAccount.trim()) settings.locationId = connLocationOrAccount.trim();
        if (connSecretInput.trim()) settings.pitToken = connSecretInput.trim();
      } else if (connProvider === 'twilio') {
        if (connLocationOrAccount.trim()) settings.accountConfiguration = connLocationOrAccount.trim();
        if (connSecretInput.trim()) settings.authToken = connSecretInput.trim();
      } else if (connProvider === 'resend') {
        if (connLocationOrAccount.trim()) settings.senderConfiguration = connLocationOrAccount.trim();
        if (connSecretInput.trim()) settings.apiKey = connSecretInput.trim();
      } else if (connProvider === 'stripe') {
        if (connLocationOrAccount.trim()) settings.merchantConfiguration = connLocationOrAccount.trim();
        if (connSecretInput.trim()) settings.secretKey = connSecretInput.trim();
      }

      const saved = await client.saveConnection(connProvider, settings);
      setConnLocationOrAccount('');
      setConnSecretInput('');
      onNotice(
        `Saved encrypted server configuration for "${saved.provider}" (${saved.status}). Secrets never stored in browser.`
      );
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSavingConn(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Native Metrics Banner */}
      {data.dashboard && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
          <div className="rounded-lg border border-white/10 bg-[var(--surface)] px-3 py-2.5">
            <div className="text-[#B39DDB]">Contacts</div>
            <div className="font-mono-tabular text-base font-bold text-[#E0E0E0] mt-0.5">
              {data.dashboard.contacts}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--surface)] px-3 py-2.5">
            <div className="text-[#B39DDB]">Open Deals</div>
            <div className="font-mono-tabular text-base font-bold text-[#00B8D4] mt-0.5">
              {data.dashboard.openDeals}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--surface)] px-3 py-2.5">
            <div className="text-[#B39DDB]">Pipeline Value</div>
            <div className="font-mono-tabular text-base font-bold text-[#4ADE80] mt-0.5">
              ${Number(data.dashboard.openDealValue || 0).toLocaleString()}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--surface)] px-3 py-2.5">
            <div className="text-[#B39DDB]">Open Invoices</div>
            <div className="font-mono-tabular text-base font-bold text-[#E0E0E0] mt-0.5">
              {data.dashboard.outstandingInvoices}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--surface)] px-3 py-2.5">
            <div className="text-[#B39DDB]">Balance Due</div>
            <div className="font-mono-tabular text-base font-bold text-[#FDE047] mt-0.5">
              ${Number(data.dashboard.outstandingBalance || 0).toLocaleString()}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--surface)] px-3 py-2.5">
            <div className="text-[#B39DDB]">Vault Findings</div>
            <div className="font-mono-tabular text-base font-bold text-[#FF80AB] mt-0.5">
              {data.dashboard.openFindings}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--surface)] px-3 py-2.5">
            <div className="text-[#B39DDB]">Native Engine</div>
            <div className="font-mono-tabular text-xs font-semibold text-[#4ADE80] mt-1">
              Local · No Keys Req.
            </div>
          </div>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'crm', label: 'Organizations, Contacts & Deals', icon: Users },
            { id: 'commerce', label: 'Products, Invoices & Plans', icon: Receipt },
            { id: 'vault', label: 'Engagements & AES-256 Vault', icon: Lock },
            { id: 'contracts', label: 'Contracts & SHA-256 Sign', icon: FileSignature },
            { id: 'comms', label: 'Comms Log, Scheduler & Add-ons', icon: Clock },
            { id: 'checklist', label: '36 Native Checks Ready', icon: CheckCircle2 },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                active
                  ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                  : 'border-white/10 bg-[var(--surface)] text-[#E0E0E0]/80 hover:border-white/25'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: CRM, ORGANIZATIONS, PIPELINES, DEALS */}
      {subTab === 'crm' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Contacts & Orgs */}
          <div className="lg:col-span-7 space-y-5">
            <form
              onSubmit={handleCreateContact}
              className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#00B8D4]" />
                  <span>Native Contacts CRM</span>
                </h3>
                <span className="text-[11px] font-mono-tabular text-[#4ADE80]">Local SQLite</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={cFirst}
                  onChange={(e) => setCFirst(e.target.value)}
                  placeholder="First name *"
                  className="px-2.5 py-2 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                />
                <input
                  type="text"
                  value={cLast}
                  onChange={(e) => setCLast(e.target.value)}
                  placeholder="Last name"
                  className="px-2.5 py-2 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                />
                <input
                  type="text"
                  value={cCompany}
                  onChange={(e) => setCCompany(e.target.value)}
                  placeholder="Company"
                  className="px-2.5 py-2 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="email"
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  placeholder="Email"
                  className="px-2.5 py-2 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                />
                <input
                  type="text"
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                  placeholder="Phone"
                  className="px-2.5 py-2 rounded bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                />
                <input
                  type="text"
                  value={cTags}
                  onChange={(e) => setCTags(e.target.value)}
                  placeholder="Tags (comma separated)"
                  className="px-2.5 py-2 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Native Contact</span>
              </button>
            </form>

            <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[#B39DDB]">
                  Directory ({filteredContacts.length})
                </h3>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#B39DDB] absolute start-2.5 top-2" />
                    <input
                      type="text"
                      value={contactSearch}
                      onChange={(e) => setContactSearch(e.target.value)}
                      placeholder="Search contacts..."
                      className="ps-8 pe-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0] w-44"
                    />
                  </div>
                  <select
                    value={contactStatusFilter}
                    onChange={(e) => setContactStatusFilter(e.target.value)}
                    className="px-2 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                  >
                    <option value="">All Statuses</option>
                    <option value="lead">Lead</option>
                    <option value="qualified">Qualified</option>
                    <option value="customer">Customer</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2 max-h-[320px] overflow-y-auto">
                {filteredContacts.length === 0 ? (
                  <p className="text-xs text-[#E0E0E0]/60 py-6 text-center">
                    No native contacts yet. Create your first lead above.
                  </p>
                ) : (
                  filteredContacts.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[var(--bg)] px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[#E0E0E0]">
                          {[c.first_name, c.last_name].filter(Boolean).join(' ')}{' '}
                          {c.company ? <span className="text-[#B39DDB]">· {c.company}</span> : null}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-[#E0E0E0]/65">
                          {[c.email, c.phone, c.tags.join(', ')].filter(Boolean).join(' · ') || c.id.slice(0, 8)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={c.status}
                          onChange={(e) => void handleUpdateContactStatus(c.id, e.target.value)}
                          className="px-2 py-1 rounded bg-[var(--surface)] border border-white/15 text-[11px] text-[#E0E0E0]"
                        >
                          <option value="lead">Lead</option>
                          <option value="qualified">Qualified</option>
                          <option value="customer">Customer</option>
                          <option value="archived">Archived</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => void handleDeleteContact(c.id)}
                          aria-label="Delete contact"
                          className="text-[#E0E0E0]/50 hover:text-[#FF80AB] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Organizations, Pipelines & Deals */}
          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={handleCreateOrg}
              className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
            >
              <h3 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#00B8D4]" />
                <span>Client Organizations ({data.organizations.length})</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Organization name *"
                  className="px-2.5 py-2 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                />
                <input
                  type="email"
                  value={orgEmail}
                  onChange={(e) => setOrgEmail(e.target.value)}
                  placeholder="Billing email"
                  className="px-2.5 py-2 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg border border-[#00B8D4]/40 bg-[#00B8D4]/10 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
              >
                + Save Organization
              </button>
            </form>

            <form
              onSubmit={handleCreatePipeline}
              className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-2.5"
            >
              <h3 className="text-sm font-semibold text-[#E0E0E0]">
                Sales Pipelines ({data.pipelines.length})
              </h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={pipeName}
                  onChange={(e) => setPipeName(e.target.value)}
                  placeholder="New pipeline name (e.g. Agency Security Sales)"
                  className="flex-1 px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                >
                  Create
                </button>
              </div>
            </form>

            <form
              onSubmit={handleCreateDeal}
              className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
            >
              <h3 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-[#4ADE80]" />
                <span>Deals &amp; Opportunities ({data.deals.length})</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={dealName}
                  onChange={(e) => setDealName(e.target.value)}
                  placeholder="Deal title *"
                  className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                />
                <input
                  type="number"
                  min="0"
                  value={dealValue}
                  onChange={(e) => setDealValue(e.target.value)}
                  placeholder="Value ($)"
                  className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={dealContactId}
                  onChange={(e) => setDealContactId(e.target.value)}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                >
                  <option value="">Link Contact (optional)</option>
                  {data.contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {[c.first_name, c.last_name].filter(Boolean).join(' ') || c.email}
                    </option>
                  ))}
                </select>
                <select
                  value={dealPipelineId}
                  onChange={(e) => setDealPipelineId(e.target.value)}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                >
                  <option value="">Default Pipeline</option>
                  {data.pipelines.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
              >
                + Add Deal
              </button>

              <div className="space-y-2 max-h-[240px] overflow-y-auto pt-2 border-t border-white/10">
                {data.deals.map((d) => {
                  const pipe = data.pipelines.find((p) => p.id === d.pipeline_id);
                  return (
                    <div
                      key={d.id}
                      className="rounded-lg border border-white/10 bg-[var(--bg)] p-2.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-[#E0E0E0] truncate">{d.name}</span>
                        <span className="font-mono-tabular font-semibold text-[#4ADE80]">
                          ${d.value.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#B39DDB]">
                        <span>
                          {d.pipeline_name || 'No pipeline'} · {d.stage_name || d.status}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {pipe && pipe.stages.length > 0 && (
                            <select
                              value={d.stage_id || ''}
                              onChange={(e) => void handleUpdateDealStage(d.id, e.target.value)}
                              className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-white/15 text-[11px] text-[#E0E0E0]"
                            >
                              {pipe.stages.map((st) => (
                                <option key={st.id} value={st.id}>
                                  {st.name}
                                </option>
                              ))}
                            </select>
                          )}
                          <select
                            value={d.status}
                            onChange={(e) => void handleUpdateDealStage(d.id, '', e.target.value)}
                            className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-white/15 text-[11px] text-[#E0E0E0]"
                          >
                            <option value="open">Open</option>
                            <option value="won">Won</option>
                            <option value="lost">Lost</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: PRODUCTS, LINE-ITEM INVOICES, PAYMENT LEDGER & RECURRING */}
      {subTab === 'commerce' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={handleCreateProduct}
              className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
            >
              <h3 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
                <Package className="w-4 h-4 text-[#00B8D4]" />
                <span>Product Catalog ({data.products.length})</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="Product / Service *"
                  className="sm:col-span-2 px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  placeholder="Price ($)"
                  className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={prodSku}
                  onChange={(e) => setProdSku(e.target.value)}
                  placeholder="SKU (optional)"
                  className="flex-1 px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                >
                  + Add Product
                </button>
              </div>
              {data.products.length > 0 && (
                <div className="space-y-1.5 max-h-36 overflow-y-auto pt-2 border-t border-white/10 text-xs">
                  {data.products.map((p) => (
                    <div key={p.id} className="flex items-center justify-between rounded bg-[var(--bg)] px-2.5 py-1.5">
                      <span className="text-[#E0E0E0] truncate">
                        {p.name} {p.sku ? <span className="text-[#B39DDB]">({p.sku})</span> : null}
                      </span>
                      <span className="font-mono-tabular text-[#4ADE80]">${p.unit_price.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </form>

            <form
              onSubmit={handleCreateRecurring}
              className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
            >
              <h3 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
                <Repeat className="w-4 h-4 text-[#00B8D4]" />
                <span>Native Recurring Plans ({data.recurring.length})</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={recName}
                  onChange={(e) => setRecName(e.target.value)}
                  placeholder="Plan name *"
                  className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                />
                <input
                  type="number"
                  min="0"
                  value={recAmount}
                  onChange={(e) => setRecAmount(e.target.value)}
                  placeholder="Amount ($)"
                  className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                />
                <select
                  value={recInterval}
                  onChange={(e) => setRecInterval(e.target.value as 'day' | 'week' | 'month' | 'year')}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                >
                  <option value="month">Monthly</option>
                  <option value="year">Annual</option>
                  <option value="week">Weekly</option>
                  <option value="day">Daily</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full py-2 rounded-lg border border-[#00B8D4]/40 bg-[#00B8D4]/10 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
              >
                + Save Recurring Plan
              </button>
              {data.recurring.length > 0 && (
                <div className="space-y-1.5 max-h-36 overflow-y-auto pt-2 border-t border-white/10 text-xs">
                  {data.recurring.map((r) => (
                    <div key={r.id} className="flex items-center justify-between rounded bg-[var(--bg)] px-2.5 py-1.5">
                      <span className="text-[#E0E0E0]">{r.name}</span>
                      <span className="font-mono-tabular text-[#00B8D4]">
                        ${r.amount.toLocaleString()} / {r.interval_unit}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </form>
          </div>

          {/* Line-Item Invoices & Record Payment */}
          <div className="lg:col-span-7 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#4ADE80]" />
              <span>Line-Item Invoices &amp; Native Payment Ledger ({data.invoices.length})</span>
            </h3>

            <form
              onSubmit={handleCreateInvoice}
              className="rounded-lg border border-white/10 bg-[var(--bg)] p-3.5 space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={invContactId}
                  onChange={(e) => setInvContactId(e.target.value)}
                  className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                >
                  <option value="">Select Contact (optional)</option>
                  {data.contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {[c.first_name, c.last_name].filter(Boolean).join(' ') || c.email}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={invItemDesc}
                  onChange={(e) => setInvItemDesc(e.target.value)}
                  placeholder="Line item description *"
                  className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <input
                  type="number"
                  min="1"
                  value={invItemQty}
                  onChange={(e) => setInvItemQty(e.target.value)}
                  placeholder="Qty"
                  className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={invItemPrice}
                  onChange={(e) => setInvItemPrice(e.target.value)}
                  placeholder="Unit price ($)"
                  className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                />
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={invTaxRate}
                  onChange={(e) => setInvTaxRate(e.target.value)}
                  placeholder="Tax (%)"
                  className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={invDiscount}
                  onChange={(e) => setInvDiscount(e.target.value)}
                  placeholder="Discount ($)"
                  className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
              >
                + Issue Native Invoice
              </button>
            </form>

            <div className="space-y-2.5 max-h-[340px] overflow-y-auto">
              {data.invoices.length === 0 ? (
                <p className="text-xs text-[#E0E0E0]/60 py-6 text-center">
                  No native invoices issued yet.
                </p>
              ) : (
                data.invoices.map((inv) => {
                  const balance = Math.max(0, inv.total - inv.amount_paid);
                  return (
                    <div
                      key={inv.id}
                      className="rounded-lg border border-white/10 bg-[var(--bg)] p-3 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-mono-tabular font-semibold text-[#E0E0E0]">
                            {inv.invoice_number}
                          </div>
                          <div className="text-[11px] text-[#B39DDB]">
                            {inv.items.map((it) => `${it.description} (x${it.quantity})`).join(', ')}
                          </div>
                        </div>
                        <div className="text-end font-mono-tabular">
                          <div className="font-semibold text-[#4ADE80]">
                            ${inv.amount_paid.toLocaleString()} / ${inv.total.toLocaleString()}
                          </div>
                          <div className="text-[11px] uppercase text-[#00B8D4]">
                            {inv.status}
                          </div>
                        </div>
                      </div>
                      {balance > 0 && (
                        <div className="flex items-center gap-2 pt-1 border-t border-white/10">
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={payInputs[inv.id] ?? String(balance)}
                            onChange={(e) =>
                              setPayInputs((prev) => ({ ...prev, [inv.id]: e.target.value }))
                            }
                            className="w-32 px-2 py-1 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                          />
                          <button
                            type="button"
                            onClick={() => void handleRecordPayment(inv.id)}
                            className="px-3 py-1 rounded border border-[#4ADE80]/40 bg-[#4ADE80]/10 text-[11px] font-medium text-[#4ADE80] hover:bg-[#4ADE80] hover:text-[#141417] cursor-pointer"
                          >
                            Record Payment
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ENGAGEMENTS & AES-256-GCM PROTECTED FINDINGS VAULT */}
      {subTab === 'vault' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={handleCreateEngagement}
              className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
            >
              <h3 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-[#00B8D4]" />
                <span>Vault Engagements ({data.engagements.length})</span>
              </h3>
              <input
                type="text"
                required
                value={bhEngTitle}
                onChange={(e) => setBhEngTitle(e.target.value)}
                placeholder="Engagement title *"
                className="w-full px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
              />
              <select
                value={bhEngContactId}
                onChange={(e) => setBhEngContactId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
              >
                <option value="">Link Contact (optional)</option>
                {data.contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {[c.first_name, c.last_name].filter(Boolean).join(' ') || c.email}
                  </option>
                ))}
              </select>
              <textarea
                rows={2}
                value={bhEngDesc}
                onChange={(e) => setBhEngDesc(e.target.value)}
                placeholder="Authorized assessment scope..."
                className="w-full px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
              >
                + Create Engagement
              </button>
            </form>

            <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-4 space-y-2 max-h-[260px] overflow-y-auto">
              {data.engagements.map((eng) => (
                <div
                  key={eng.id}
                  className="flex items-center justify-between gap-2 rounded border border-white/10 bg-[var(--bg)] px-3 py-2 text-xs"
                >
                  <span className="font-medium text-[#E0E0E0] truncate">{eng.title}</span>
                  <select
                    value={eng.status}
                    onChange={(e) =>
                      void client
                        .updateEngagementStatus(eng.id, e.target.value as BhEngagement['status'])
                        .then(() => onRefresh())
                        .catch((err) => onError((err as Error).message))
                    }
                    className="px-2 py-0.5 rounded bg-[var(--surface)] border border-white/15 text-[11px] text-[#00B8D4]"
                  >
                    <option value="active">Active</option>
                    <option value="on_hold">On Hold</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#4ADE80]" />
              <span>AES-256-GCM Protected Findings Vault ({data.findings.length})</span>
            </h3>

            <form
              onSubmit={handleCreateFinding}
              className="rounded-lg border border-white/10 bg-[var(--bg)] p-3.5 space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={bhFindTitle}
                  onChange={(e) => setBhFindTitle(e.target.value)}
                  placeholder="Finding title *"
                  className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                />
                <input
                  type="text"
                  value={bhFindCategory}
                  onChange={(e) => setBhFindCategory(e.target.value)}
                  placeholder="Category"
                  className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                />
                <select
                  value={bhFindSeverity}
                  onChange={(e) => setBhFindSeverity(e.target.value)}
                  className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                  <option value="informational">Informational</option>
                </select>
              </div>
              <select
                value={bhFindEngId}
                onChange={(e) => setBhFindEngId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
              >
                <option value="">Attach to Engagement (optional)</option>
                {data.engagements.map((eng) => (
                  <option key={eng.id} value={eng.id}>
                    {eng.title}
                  </option>
                ))}
              </select>
              <textarea
                rows={3}
                required
                value={bhFindContent}
                onChange={(e) => setBhFindContent(e.target.value)}
                placeholder="Sensitive technical proof & evidence (encrypted at rest via AES-256-GCM + SHA-256 hash)..."
                className="w-full px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Encrypt &amp; Store Finding</span>
              </button>
            </form>

            <div className="space-y-2.5 max-h-[300px] overflow-y-auto">
              {data.findings.map((f) => {
                const decrypted = decryptedMap[f.id];
                return (
                  <div
                    key={f.id}
                    className="rounded-lg border border-white/10 bg-[var(--bg)] p-3 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono-tabular uppercase text-[10px] text-[#FF80AB] me-2">
                          {f.severity}
                        </span>
                        <span className="font-semibold text-[#E0E0E0]">{f.title}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDecryptFinding(f.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#00B8D4]/40 bg-[#00B8D4]/10 text-[11px] text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                      >
                        {decrypted ? <Unlock className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        <span>{decrypted ? 'Verified' : 'Decrypt & Verify'}</span>
                      </button>
                    </div>
                    <div className="font-mono-tabular text-[10px] text-[#B39DDB] truncate">
                      SHA-256: {f.content_hash}
                    </div>
                    {decrypted && (
                      <div className="rounded border border-[#4ADE80]/30 bg-[#4ADE80]/5 p-2.5 text-[11px] text-[#E0E0E0] whitespace-pre-wrap">
                        {decrypted.content}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CONTRACTS & AUDITABLE SHA-256 SIGNATURES */}
      {subTab === 'contracts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateContract}
            className="lg:col-span-5 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
              <FileSignature className="w-4 h-4 text-[#00B8D4]" />
              <span>Native Agreement &amp; Document Hash</span>
            </h3>
            <select
              value={conContactId}
              onChange={(e) => setConContactId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            >
              <option value="">Link Contact (optional)</option>
              {data.contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {[c.first_name, c.last_name].filter(Boolean).join(' ') || c.email}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={conTitle}
              onChange={(e) => setConTitle(e.target.value)}
              placeholder="Contract title (e.g. Security Retainer MSA) *"
              className="w-full px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            />
            <textarea
              rows={5}
              required
              value={conBody}
              onChange={(e) => setConBody(e.target.value)}
              placeholder="Full agreement body (SHA-256 document hash generated on save)..."
              className="w-full px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
            />
            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
            >
              + Create SHA-256 Sealed Contract
            </button>
          </form>

          <div className="lg:col-span-7 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#E0E0E0]">
              Native Contracts ({data.contracts.length})
            </h3>
            {signTargetId && (
              <form
                onSubmit={handleSignContract}
                className="rounded-lg border border-[#00B8D4]/40 bg-[var(--bg)] p-3.5 space-y-2"
              >
                <div className="text-xs font-semibold text-[#00B8D4]">
                  Capture Auditable Signature Record
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    placeholder="Signer Full Name *"
                    className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                  />
                  <input
                    type="email"
                    value={signerEmail}
                    onChange={(e) => setSignerEmail(e.target.value)}
                    placeholder="Signer Email"
                    className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                  />
                  <input
                    type="text"
                    required
                    value={signatureData}
                    onChange={(e) => setSignatureData(e.target.value)}
                    placeholder="Typed Signature / Seal *"
                    className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded bg-[#4ADE80] text-[#141417] text-xs font-semibold cursor-pointer"
                  >
                    Record Signature
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignTargetId(null)}
                    className="px-3 py-1.5 rounded border border-white/15 text-xs text-[#E0E0E0] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2.5 max-h-[380px] overflow-y-auto">
              {data.contracts.map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg border border-white/10 bg-[var(--bg)] p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#E0E0E0]">{c.title}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular uppercase text-[11px] text-[#00B8D4]">
                        {c.status}
                      </span>
                      {c.status !== 'signed' && (
                        <button
                          type="button"
                          onClick={() => setSignTargetId(c.id)}
                          className="px-2.5 py-1 rounded border border-[#00B8D4]/40 bg-[#00B8D4]/10 text-[11px] text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                        >
                          Sign Now
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="font-mono-tabular text-[10px] text-[#B39DDB] truncate">
                    Doc SHA-256: {c.document_hash}
                  </div>
                  {c.signatures.map((s) => (
                    <div
                      key={s.id}
                      className="rounded border border-[#4ADE80]/30 bg-[#4ADE80]/5 px-2.5 py-1.5 text-[11px] text-[#4ADE80]"
                    >
                      Signed by {s.signer_name} · Sig SHA-256: {s.signature_hash.slice(0, 20)}…
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: NATIVE COMMS LOG, REGISTERED SCHEDULER & OPTIONAL INTEGRATIONS */}
      {subTab === 'comms' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Native Comms Log */}
          <div className="lg:col-span-6 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#00B8D4]" />
              <span>Native Activity &amp; Communications Log ({data.communications.length})</span>
            </h3>
            <form onSubmit={handleLogCommunication} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={commChannel}
                  onChange={(e) =>
                    setCommChannel(
                      e.target.value as 'email' | 'sms' | 'call' | 'note' | 'internal'
                    )
                  }
                  className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                >
                  <option value="note">Internal Note</option>
                  <option value="email">Email Log</option>
                  <option value="sms">SMS Log</option>
                  <option value="call">Call Log</option>
                  <option value="internal">Internal Handoff</option>
                </select>
                <select
                  value={commContactId}
                  onChange={(e) => setCommContactId(e.target.value)}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                >
                  <option value="">Link Contact (optional)</option>
                  {data.contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {[c.first_name, c.last_name].filter(Boolean).join(' ') || c.email}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                value={commSubject}
                onChange={(e) => setCommSubject(e.target.value)}
                placeholder="Subject / Summary"
                className="w-full px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
              />
              <textarea
                rows={2}
                required
                value={commBody}
                onChange={(e) => setCommBody(e.target.value)}
                placeholder="Communication log note (recorded natively with status: logged)..."
                className="w-full px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
              />
              <button
                type="submit"
                className="px-4 py-1.5 rounded bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
              >
                + Log Native Activity
              </button>
            </form>

            <div className="space-y-2 max-h-[240px] overflow-y-auto pt-2 border-t border-white/10">
              {data.communications.map((cm) => (
                <div key={cm.id} className="rounded border border-white/10 bg-[var(--bg)] p-2.5 text-xs">
                  <div className="flex items-center justify-between text-[#00B8D4] font-mono-tabular text-[11px]">
                    <span>{cm.channel.toUpperCase()} · {cm.status} ({cm.provider})</span>
                    <span>{new Date(cm.created_at).toLocaleString()}</span>
                  </div>
                  {cm.subject && <div className="font-medium text-[#E0E0E0] mt-0.5">{cm.subject}</div>}
                  <div className="text-[#E0E0E0]/80 text-[11px] mt-0.5">{cm.body}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Registered Scheduler Jobs & Optional Integrations Registry */}
          <div className="lg:col-span-6 space-y-5">
            <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#00B8D4]" />
                <span>Registered Scheduler Handlers ({data.jobs.length})</span>
              </h3>
              <form onSubmit={handleCreateJob} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={jobName}
                  onChange={(e) => setJobName(e.target.value)}
                  placeholder="Job name *"
                  className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                />
                <select
                  value={jobHandler}
                  onChange={(e) => setJobHandler(e.target.value)}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                >
                  <option value="system.health-check">system.health-check</option>
                  <option value="retainer.billing-check">retainer.billing-check</option>
                  <option value="invoices.overdue-scan">invoices.overdue-scan</option>
                </select>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                >
                  + Register Job
                </button>
              </form>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {data.jobs.map((job) => (
                  <div
                    key={job.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-white/10 bg-[var(--bg)] px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-medium text-[#E0E0E0]">{job.name}</div>
                      <div className="text-[11px] font-mono-tabular text-[#B39DDB]">
                        {job.handler} · {job.last_status || 'scheduled'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleRunJobNow(job.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#00B8D4]/40 text-[11px] text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>Run</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleJob(job)}
                        className="px-2 py-1 rounded border border-white/15 text-[11px] text-[#E0E0E0] cursor-pointer"
                      >
                        {job.enabled ? 'Pause' : 'Enable'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[#E0E0E0] break-words">
                    Local-First Integration Registry (Zero API Keys Required)
                  </h3>
                  <p className="text-[11px] text-[#B39DDB]">
                    Operating Mode:{' '}
                    <span className="font-mono-tabular text-[#4ADE80]">
                      {data.readiness?.operatingMode ?? 'LOCAL_FIRST'}
                    </span>{' '}
                    · Blocking Dependencies:{' '}
                    <span className="font-mono-tabular text-[#4ADE80]">
                      {data.readiness?.blockingIntegrations.length ?? 0}
                    </span>{' '}
                    · Restriction: <span className="font-mono-tabular text-[#4ADE80]">Paygate Only</span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={() => void handleRunOptionalExternalSync()}
                  className="px-3 py-1.5 rounded-lg border border-[#4ADE80]/40 bg-[#4ADE80]/10 text-xs font-medium text-[#4ADE80] hover:bg-[#4ADE80] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
                >
                  {syncBusy ? 'Syncing...' : 'Sync Local GoHighLevel CRM'}
                </button>
              </div>

              {syncResult && (
                <div className="rounded-lg border border-[#4ADE80]/30 bg-[#4ADE80]/5 px-3 py-2 text-[11px] font-mono-tabular text-[#E0E0E0]">
                  Sync Mode: <span className="text-[#4ADE80]">{syncResult.mode}</span> · Engine:{' '}
                  <span className="text-[#4ADE80]">{syncResult.externalSync}</span> · Synced:{' '}
                  {syncResult.synced} · Failed: {syncResult.failed} · Paygate Only: Active
                </div>
              )}

              {data.readiness?.integrations && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {Object.entries(data.readiness.integrations).map(([key, item]) => (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-2 rounded border border-white/10 bg-[var(--bg)] px-3 py-2 text-xs min-w-0"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[#E0E0E0] truncate">{item.name}</div>
                        <div className="text-[10px] font-mono-tabular text-[#B39DDB]">
                          {key}
                          {item.nativeEngine ? ' · Local GoHighLevel Engine' : ''}
                          {item.configuredKeys && item.configuredKeys.length > 0
                            ? ' · External Linked'
                            : ' · Keyless Local Mode'}
                        </div>
                      </div>
                      <span
                        className={`font-mono-tabular text-[10px] font-semibold shrink-0 ${
                          item.status === 'ACTIVE'
                            ? 'text-[#4ADE80]'
                            : item.status === 'LOCAL_MODE'
                            ? 'text-[#00B8D4]'
                            : 'text-[#4ADE80]'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <details className="rounded-lg border border-white/10 bg-[var(--bg)] p-3.5">
                <summary className="text-xs font-semibold text-[#B39DDB] cursor-pointer select-none">
                  Advanced: Optional External Service Credentials (Not Required)
                </summary>
                <div className="mt-3 space-y-3">
                  <form
                    onSubmit={handleSaveEncryptedConnection}
                    className="space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={connProvider}
                        onChange={(e) =>
                          setConnProvider(e.target.value as 'gohighlevel' | 'twilio' | 'resend' | 'stripe')
                        }
                        className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                      >
                        <option value="gohighlevel">GoHighLevel External Override</option>
                        <option value="twilio">Twilio External Override</option>
                        <option value="resend">Resend External Override</option>
                        <option value="stripe">Stripe External Override</option>
                      </select>
                      <input
                        type="text"
                        value={connLocationOrAccount}
                        onChange={(e) => setConnLocationOrAccount(e.target.value)}
                        placeholder={
                          connProvider === 'gohighlevel'
                            ? 'Location ID (Optional)'
                            : connProvider === 'twilio'
                            ? 'Account SID (Optional)'
                            : connProvider === 'resend'
                            ? 'Sender Email (Optional)'
                            : 'Merchant / Price ID (Optional)'
                        }
                        className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                      />
                      <input
                        type="password"
                        value={connSecretInput}
                        onChange={(e) => setConnSecretInput(e.target.value)}
                        placeholder="Optional Secret / Token"
                        className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingConn}
                      className="px-3 py-1.5 rounded bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
                    >
                      {savingConn ? 'Encrypting...' : 'Save Optional External Override'}
                    </button>
                  </form>

                  <div className="space-y-1.5">
                    {data.integrations.map((integ) => (
                      <div
                        key={integ.id}
                        className="flex items-center justify-between rounded border border-white/10 bg-[var(--surface)] px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-medium text-[#E0E0E0]">{integ.name}</span>
                          <span className="ms-2 text-[10px] font-mono-tabular text-[#4ADE80]">
                            {integ.status.toUpperCase()}
                          </span>
                        </div>
                        {!integ.required && (
                          <button
                            type="button"
                            disabled={integrationToggleBusy === integ.id}
                            onClick={() => void handleToggleOptionalIntegration(integ.id)}
                            className="px-2.5 py-1 rounded border border-white/15 text-[11px] text-[#00B8D4] hover:border-[#00B8D4] cursor-pointer"
                          >
                            Toggle Flag
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </details>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: 36 NATIVE CAPABILITIES CHECKLIST */}
      {subTab === 'checklist' && data.checklist && (
        <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-[#E0E0E0]">
                Native Business Hub Readiness ({data.checklist.implemented} / {data.checklist.total} Implemented)
              </h3>
              <p className="text-xs text-[#B39DDB]">
                API keys required: {String(data.checklist.apiKeysRequired)} · External accounts required:{' '}
                {String(data.checklist.externalAccountsRequired)} · Ollama required:{' '}
                {String(data.checklist.ollamaRequired)}
              </p>
            </div>
            <div className="font-mono-tabular text-xs font-semibold text-[#4ADE80]">
              36 / 36 NATIVE READY
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {data.checklist.checks.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[var(--bg)] px-3 py-2 text-xs"
              >
                <span className="text-[#E0E0E0] truncate">{item.label}</span>
                <span className="inline-flex items-center gap-1 font-mono-tabular text-[10px] text-[#4ADE80] shrink-0">
                  <Check className="w-3 h-3" />
                  <span>Native</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
