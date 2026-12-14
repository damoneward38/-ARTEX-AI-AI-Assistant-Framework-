import type {
  BUSINESS_HUB_RULES,
  BusinessConversation,
  BusinessHubReadinessReport,
  BusinessOpportunity,
  ConnectionStatusSummary,
  ExternalSyncResult,
} from '../shared/businessHubNative';

export interface BusinessHubLiveReadiness extends BusinessHubReadinessReport {
  crmDashboard?: {
    contacts: number;
    opportunities: number;
    conversations: number;
    pipelines: number;
    mode: 'LOCAL_FIRST';
  };
  rules: typeof BUSINESS_HUB_RULES;
}

export interface BusinessHubHealth {
  status: string;
  mode: 'native-local';
  externalCredentialsRequired: boolean;
  ollamaRequired: boolean;
  database: string;
  databaseTime: string;
}

export interface BusinessHubDashboard {
  mode: 'native-local';
  apiKeysRequired: boolean;
  signInRequiredByBusinessModules: boolean;
  contacts: number;
  openDeals: number;
  openDealValue: string;
  outstandingInvoices: number;
  outstandingBalance: string;
  openFindings: number;
  activeEngagements: number;
  enabledJobs: number;
}

export interface BhOrganization {
  id: string;
  name: string;
  legal_name: string;
  email: string;
  phone: string;
  website: string;
  address: Record<string, unknown>;
  currency: string;
  settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface BhContact {
  id: string;
  organization_id: string | null;
  first_name: string;
  last_name: string;
  company: string;
  email: string;
  phone: string;
  title: string;
  source: string;
  status: string;
  tags: string[];
  custom_fields: Record<string, unknown>;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface BhPipelineStage {
  id: string;
  pipeline_id: string;
  name: string;
  position: number;
  probability: number;
  created_at: string;
}

export interface BhPipeline {
  id: string;
  organization_id: string | null;
  name: string;
  description: string;
  is_default: boolean;
  created_at: string;
  stages: BhPipelineStage[];
}

export interface BhDeal {
  id: string;
  organization_id: string | null;
  contact_id: string | null;
  pipeline_id: string | null;
  stage_id: string | null;
  name: string;
  description: string;
  value: number;
  currency: string;
  status: string;
  expected_close_date: string | null;
  custom_fields: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  first_name: string;
  last_name: string;
  pipeline_name: string;
  stage_name: string;
}

export interface BhProduct {
  id: string;
  organization_id: string | null;
  name: string;
  description: string;
  sku: string;
  unit_price: number;
  currency: string;
  taxable: boolean;
  active: boolean;
  created_at: string;
}

export interface BhInvoiceItem {
  id?: string;
  invoice_id?: string;
  product_id?: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  tax_rate: number;
  line_total?: number;
}

export interface BhInvoice {
  id: string;
  organization_id: string | null;
  contact_id: string | null;
  deal_id: string | null;
  invoice_number: string;
  status: string;
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  amount_paid: number;
  currency: string;
  issue_date: string;
  due_date: string | null;
  paid_at: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
  items: BhInvoiceItem[];
}

export interface BhRecurringPlan {
  id: string;
  organization_id: string | null;
  contact_id: string | null;
  name: string;
  amount: number;
  currency: string;
  interval_unit: 'day' | 'week' | 'month' | 'year';
  interval_count: number;
  next_billing_date: string | null;
  end_date: string | null;
  status: string;
  created_at: string;
}

export interface BhContractSignature {
  id: string;
  contract_id: string;
  signer_name: string;
  signer_email: string;
  signature_hash: string;
  audit_metadata: Record<string, unknown>;
  signed_at: string;
}

export interface BhContract {
  id: string;
  organization_id: string | null;
  contact_id: string | null;
  deal_id: string | null;
  title: string;
  body: string;
  document_hash: string;
  status: string;
  created_at: string;
  completed_at: string | null;
  signatures: BhContractSignature[];
}

export interface BhEngagement {
  id: string;
  organization_id: string | null;
  contact_id: string | null;
  deal_id: string | null;
  title: string;
  description: string;
  status: 'active' | 'on_hold' | 'completed' | 'cancelled';
  priority: string;
  start_date: string | null;
  due_date: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  completed_at: string | null;
}

export interface BhFinding {
  id: string;
  organization_id: string | null;
  engagement_id: string | null;
  title: string;
  category: string;
  severity: string;
  status: string;
  content_hash: string;
  created_at: string;
  updated_at: string;
}

export interface BhCommunication {
  id: string;
  organization_id: string | null;
  contact_id: string | null;
  channel: 'email' | 'sms' | 'call' | 'note' | 'internal';
  direction: string;
  subject: string;
  body: string;
  status: string;
  provider: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface BhSchedulerJob {
  id: string;
  organization_id: string | null;
  name: string;
  handler: string;
  schedule: Record<string, unknown>;
  payload: Record<string, unknown>;
  enabled: boolean;
  last_run_at: string | null;
  next_run_at: string | null;
  last_status: string | null;
  last_error: string | null;
  created_at: string;
}

export interface BhIntegrationEntry {
  id: string;
  name: string;
  status: 'active' | 'optional';
  required: boolean;
}

export interface BhChecklistResponse {
  total: number;
  implemented: number;
  configured: number;
  apiKeysRequired: boolean;
  externalAccountsRequired: boolean;
  ollamaRequired: boolean;
  checks: Array<{
    id: string;
    label: string;
    implemented: boolean;
    requiresExternalCredential: boolean;
  }>;
  data: {
    contacts: number;
    pipelines: number;
    deals: number;
    invoices: number;
    contracts: number;
    engagements: number;
    findings: number;
  };
}

export class BusinessHubClient {
  private readonly baseUrl: string;
  private readonly token: string;

  constructor(token: string, baseUrl = '/api/v1/business-hub') {
    this.token = token;
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      credentials: 'include',
      headers,
    });

    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      message?: string;
    };

    if (!res.ok) {
      throw new Error(body.message || body.error || `HTTP_${res.status}`);
    }
    return body as T;
  }

  health() {
    return this.request<BusinessHubHealth>('/health');
  }

  readiness() {
    return this.request<BusinessHubLiveReadiness>('/readiness');
  }

  dashboard() {
    return this.request<BusinessHubDashboard>('/dashboard');
  }

  checklist() {
    return this.request<BhChecklistResponse>('/checklist');
  }

  organizations() {
    return this.request<BhOrganization[]>('/organizations');
  }

  createOrganization(payload: {
    name: string;
    legal_name?: string;
    email?: string;
    phone?: string;
    website?: string;
    currency?: string;
  }) {
    return this.request<BhOrganization>('/organizations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  contacts(q = '', status = '') {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (status) params.set('status', status);
    const qs = params.toString();
    return this.request<BhContact[]>(`/contacts${qs ? `?${qs}` : ''}`);
  }

  createContact(payload: {
    organization_id?: string | null;
    first_name: string;
    last_name?: string;
    company?: string;
    email?: string;
    phone?: string;
    title?: string;
    status?: string;
    tags?: string[];
    notes?: string;
  }) {
    return this.request<BhContact>('/contacts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  updateContact(id: string, payload: Partial<BhContact>) {
    return this.request<BhContact>(`/contacts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  deleteContact(id: string) {
    return this.request<{ deleted: boolean; id: string }>(`/contacts/${id}`, {
      method: 'DELETE',
    });
  }

  pipelines() {
    return this.request<BhPipeline[]>('/pipelines');
  }

  createPipeline(payload: {
    organization_id?: string | null;
    name: string;
    description?: string;
    is_default?: boolean;
    stages?: Array<string | { name: string; probability?: number }>;
  }) {
    return this.request<BhPipeline>('/pipelines', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  deals(status = '') {
    return this.request<BhDeal[]>(
      `/deals${status ? `?status=${encodeURIComponent(status)}` : ''}`
    );
  }

  createDeal(payload: {
    organization_id?: string | null;
    contact_id?: string | null;
    pipeline_id?: string | null;
    stage_id?: string | null;
    name: string;
    description?: string;
    value?: number;
    currency?: string;
    status?: string;
    expected_close_date?: string | null;
  }) {
    return this.request<BhDeal>('/deals', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  updateDeal(id: string, payload: Partial<BhDeal>) {
    return this.request<BhDeal>(`/deals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  products() {
    return this.request<BhProduct[]>('/products');
  }

  createProduct(payload: {
    organization_id?: string | null;
    name: string;
    description?: string;
    sku?: string;
    unit_price: number;
    currency?: string;
    taxable?: boolean;
  }) {
    return this.request<BhProduct>('/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  invoices() {
    return this.request<BhInvoice[]>('/invoices');
  }

  createInvoice(payload: {
    organization_id?: string | null;
    contact_id?: string | null;
    deal_id?: string | null;
    status?: string;
    discount?: number;
    currency?: string;
    due_date?: string | null;
    notes?: string;
    items: BhInvoiceItem[];
  }) {
    return this.request<BhInvoice>('/invoices', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  recordPayment(invoiceId: string, amount: number) {
    return this.request<BhInvoice>(`/invoices/${invoiceId}/record-payment`, {
      method: 'POST',
      body: JSON.stringify({ amount }),
    });
  }

  recurringPlans() {
    return this.request<BhRecurringPlan[]>('/recurring');
  }

  createRecurringPlan(payload: {
    organization_id?: string | null;
    contact_id?: string | null;
    name: string;
    amount: number;
    currency?: string;
    interval_unit: 'day' | 'week' | 'month' | 'year';
    interval_count?: number;
    next_billing_date?: string | null;
  }) {
    return this.request<BhRecurringPlan>('/recurring', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  contracts() {
    return this.request<BhContract[]>('/contracts');
  }

  createContract(payload: {
    organization_id?: string | null;
    contact_id?: string | null;
    deal_id?: string | null;
    title: string;
    body: string;
  }) {
    return this.request<BhContract>('/contracts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  signContract(
    contractId: string,
    payload: { signer_name: string; signer_email?: string; signature_data: string }
  ) {
    return this.request<BhContractSignature>(`/contracts/${contractId}/sign`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  engagements() {
    return this.request<BhEngagement[]>('/engagements');
  }

  createEngagement(payload: {
    organization_id?: string | null;
    contact_id?: string | null;
    deal_id?: string | null;
    title: string;
    description?: string;
    priority?: string;
    due_date?: string | null;
  }) {
    return this.request<BhEngagement>('/engagements', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  updateEngagementStatus(id: string, status: BhEngagement['status']) {
    return this.request<BhEngagement>(`/engagements/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  findings() {
    return this.request<BhFinding[]>('/findings');
  }

  createFinding(payload: {
    organization_id?: string | null;
    engagement_id?: string | null;
    title: string;
    category?: string;
    severity?: string;
    content: string;
  }) {
    return this.request<BhFinding>('/findings', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  findingContent(id: string) {
    return this.request<{ id: string; content: string; content_hash: string }>(
      `/findings/${id}/content`
    );
  }

  communications(contactId?: string) {
    return this.request<BhCommunication[]>(
      `/communications${contactId ? `?contact_id=${encodeURIComponent(contactId)}` : ''}`
    );
  }

  logCommunication(payload: {
    organization_id?: string | null;
    contact_id?: string | null;
    channel: 'email' | 'sms' | 'call' | 'note' | 'internal';
    direction?: string;
    subject?: string;
    body: string;
  }) {
    return this.request<BhCommunication>('/communications', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  schedulerJobs() {
    return this.request<BhSchedulerJob[]>('/scheduler/jobs');
  }

  createSchedulerJob(payload: {
    organization_id?: string | null;
    name: string;
    handler: string;
    enabled?: boolean;
    next_run_at?: string | null;
  }) {
    return this.request<BhSchedulerJob>('/scheduler/jobs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  updateSchedulerJob(id: string, payload: { enabled: boolean; next_run_at?: string | null }) {
    return this.request<BhSchedulerJob>(`/scheduler/jobs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  runSchedulerJobNow(id: string) {
    return this.request<BhSchedulerJob>(`/scheduler/jobs/${id}/run`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  integrations() {
    return this.request<BhIntegrationEntry[]>('/integrations');
  }

  getIntegration(provider: string) {
    return this.request<{
      provider: string;
      nativeFeaturesRemainAvailable: boolean;
      credentialsExposed?: boolean;
      configuration: {
        provider: string;
        enabled: boolean;
        settings: Record<string, unknown>;
        keysPresent?: string[];
        updated_at: string;
      } | null;
    }>(`/integrations/${encodeURIComponent(provider)}`);
  }

  saveIntegration(
    provider: 'ghl' | 'gohighlevel' | 'stripe' | 'twilio' | 'resend' | 'ollama' | 'gemini' | 'firestore',
    payload: { enabled: boolean; settings?: Record<string, unknown> }
  ) {
    return this.request<{
      provider: string;
      enabled: boolean;
      updated_at: string;
      encryptedAtRest?: boolean;
      nativeFeaturesRemainAvailable: boolean;
    }>(`/integrations/${provider}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  getConnectionStatus(provider: string) {
    return this.request<
      ConnectionStatusSummary & {
        startupBlocked: boolean;
        nativeFeaturesRemainAvailable: boolean;
      }
    >(`/connections/${encodeURIComponent(provider)}/status`);
  }

  saveConnection(provider: string, settings: Record<string, string>) {
    return this.request<
      ConnectionStatusSummary & {
        encryptedAtRest: boolean;
        startupBlocked: boolean;
        nativeFeaturesRemainAvailable: boolean;
      }
    >('/connections', {
      method: 'POST',
      body: JSON.stringify({ provider, settings }),
    });
  }

  syncExternalCRM() {
    return this.request<
      ExternalSyncResult & {
        dashboard: {
          contacts: number;
          opportunities: number;
          conversations: number;
          pipelines: number;
          mode: 'LOCAL_FIRST';
        };
      }
    >('/sync', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  opportunities() {
    return this.request<BusinessOpportunity[]>('/opportunities');
  }

  conversations() {
    return this.request<BusinessConversation[]>('/conversations');
  }
}
