import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  CreditCard,
  DollarSign,
  Download,
  ExternalLink,
  FileSignature,
  FileText,
  Globe,
  KeyRound,
  Layers,
  Loader2,
  Mail,
  MessageSquare,
  PhoneCall,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Users,
  Webhook,
} from 'lucide-react';
import { Locale, WorkspaceTab } from '../../i18n/translations';
import { apiRequest } from '../../lib/api';
import {
  ARTEXLocalOllama,
  downloadOllamaBridgeScript,
  isLocalOllamaBridgeSelected,
  sendToARTEXLocalModel,
  setLocalOllamaBridgeEnabled,
} from '../../lib/localOllama';
import {
  clearPendingFillForm,
  loadUserDraft,
  notifyWorkspaceUpdated,
  saveUserDraft,
  subscribeWorkspaceAction,
  subscribeWorkspaceUpdated,
} from '../../lib/workspaceBridge';
import {
  BUSINESS_ENVIRONMENT_CAPABILITIES,
  GHL_CORE_CHECKLIST,
} from '../../shared/businessCatalog';
import { PLUGINS, PluginId } from '../../shared/plugins';
import {
  BusinessCommLog,
  BusinessContract,
  BusinessInvoice,
  BusinessReadinessReport,
  BusinessSubscription,
  CommsAndSchedulerPanel,
  ContractsAndESignPanel,
  RevenueAndBillingPanel,
  ScheduledJobRecord,
  ScheduledJobRunRecord,
  SimpleAgentOption,
  SimpleWorkflowOption,
} from './BusinessOpsPanels';
import {
  NativeBusinessHubData,
  NativeBusinessHubPanel,
} from './NativeBusinessHubPanels';
import { BusinessHubClient } from '../../lib/businessHubClient';
import { RevenueModelPanel } from './RevenueModelPanel';
import { TelephonyPanel } from './TelephonyPanel';
import { GhlSitesPanel } from './GhlSitesPanel';

interface BusinessHubViewProps {
  token: string;
  userId: string;
  locale: Locale;
  onNavigateTab: (tab: WorkspaceTab) => void;
}

interface GhlConfigResponse {
  configured: boolean;
  externalConfigured?: boolean;
  mode?: 'local' | 'external';
  localPrototypeActive?: boolean;
  authMode: 'pit' | 'oauth';
  locationId: string;
  locationName: string;
  hasPitToken: boolean;
  pitTokenPreview: string;
  hasOAuthToken: boolean;
  oauthExpiresAt: string | null;
  oauthClientId: string;
  hasOAuthClientSecret: boolean;
  hasWebhookSecret: boolean;
  webhookSecretPreview: string;
  webhookUrl: string;
  oauthCallbackUrl: string;
  lastTestedAt: string | null;
  lastTestStatus: string;
  lastTestMessage: string;
  checklist: Record<string, { checked: boolean; note: string; updatedAt: string }>;
  recentWebhooks: Array<{
    id: string;
    eventType: string;
    contactId: string;
    locationId: string;
    payloadPreview: string;
    receivedAt: string;
  }>;
  generatedWebhookSecret?: string;
}

interface GhlContact {
  id: string;
  contactName?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  companyName?: string;
  tags?: string[];
}

interface GhlPipeline {
  id: string;
  name: string;
  stages?: Array<{ id: string; name: string }>;
}

interface GhlOpportunity {
  id: string;
  name: string;
  status?: string;
  monetaryValue?: number;
  pipelineId?: string;
  pipelineStageId?: string;
  contactId?: string;
  contact?: { id?: string; name?: string; email?: string };
}

interface EngagementRecord {
  id: string;
  clientName: string;
  ghlContactId: string;
  ghlOpportunityId: string;
  scope: string;
  contractValue: number;
  currency: string;
  status: 'scoping' | 'active' | 'retesting' | 'completed' | 'archived';
  pluginIds: PluginId[];
  notes: string;
  findingsCount: number;
  openFindingsCount: number;
  createdAt: string;
  updatedAt: string;
}

interface FindingRecord {
  id: string;
  engagementId: string;
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  cvssScore: number;
  asset: string;
  evidence: string;
  remediation: string;
  status: 'open' | 'in_progress' | 'fixed' | 'verified';
  createdAt: string;
  updatedAt: string;
}

type HubSection =
  | 'native'
  | 'ghl'
  | 'revenue'
  | 'model'
  | 'contracts'
  | 'comms'
  | 'telephony'
  | 'engagements'
  | 'ollama'
  | 'checklist';
type GhlDataPanel = 'contacts' | 'opportunities' | 'sites' | 'invoices' | 'calendars' | 'conversations' | 'webhooks';

const SEVERITY_STYLES: Record<FindingRecord['severity'], string> = {
  critical: 'border-[#FF4D6D] bg-[#8A003C]/30 text-[#FF80AB]',
  high: 'border-[#FB923C] bg-[#FB923C]/15 text-[#FDBA74]',
  medium: 'border-[#FACC15] bg-[#FACC15]/10 text-[#FDE047]',
  low: 'border-[#00B8D4] bg-[#00B8D4]/10 text-[#00B8D4]',
  info: 'border-white/20 bg-white/5 text-[#B39DDB]',
};

export const BusinessHubView: React.FC<BusinessHubViewProps> = ({
  token,
  userId,
  locale,
  onNavigateTab,
}) => {
  const [section, setSection] = useState<HubSection>(() =>
    loadUserDraft<HubSection>(userId, 'business_section', 'native')
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    saveUserDraft<HubSection>(userId, 'business_section', section);
  }, [userId, section]);

  // GHL configuration & live CRM state
  const [ghlConfig, setGhlConfig] = useState<GhlConfigResponse | null>(null);
  const [authMode, setAuthMode] = useState<'pit' | 'oauth'>('pit');
  const [locationId, setLocationId] = useState('');
  const [pitToken, setPitToken] = useState('');
  const [oauthClientId, setOauthClientId] = useState('');
  const [oauthClientSecret, setOauthClientSecret] = useState('');
  const [revealedWebhookSecret, setRevealedWebhookSecret] = useState('');
  const [ghlOAuthLaunchUrl, setGhlOAuthLaunchUrl] = useState<string | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingGhl, setTestingGhl] = useState(false);

  const [ghlPanel, setGhlPanel] = useState<GhlDataPanel>('contacts');
  const [ghlSearch, setGhlSearch] = useState('');
  const [loadingGhlData, setLoadingGhlData] = useState(false);
  const [contacts, setContacts] = useState<GhlContact[]>([]);
  const [pipelines, setPipelines] = useState<GhlPipeline[]>([]);
  const [selectedPipelineId, setSelectedPipelineId] = useState('');
  const [opportunities, setOpportunities] = useState<GhlOpportunity[]>([]);
  const [invoices, setInvoices] = useState<Array<Record<string, unknown>>>([]);
  const [calendars, setCalendars] = useState<Array<Record<string, unknown>>>([]);
  const [ghlConversations, setGhlConversations] = useState<Array<Record<string, unknown>>>([]);

  // GHL forms
  const [newContactFirst, setNewContactFirst] = useState('');
  const [newContactLast, setNewContactLast] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactCompany, setNewContactCompany] = useState('');

  const [newDealName, setNewDealName] = useState('');
  const [newDealValue, setNewDealValue] = useState('2500');
  const [newDealContactId, setNewDealContactId] = useState('');
  const [newDealPipelineId, setNewDealPipelineId] = useState('');

  const [msgContactId, setMsgContactId] = useState('');
  const [msgType, setMsgType] = useState<'Email' | 'SMS'>('Email');
  const [msgSubject, setMsgSubject] = useState('');
  const [msgBody, setMsgBody] = useState('');

  // Engagements & Findings state
  const [engagements, setEngagements] = useState<EngagementRecord[]>([]);
  const [selectedEngagementId, setSelectedEngagementId] = useState<string>('');
  const [findings, setFindings] = useState<FindingRecord[]>([]);
  const [loadingEngagements, setLoadingEngagements] = useState(false);
  const [engClientName, setEngClientName] = useState('');
  const [engContractValue, setEngContractValue] = useState('5000');
  const [engContactId, setEngContactId] = useState('');
  const [engOpportunityId, setEngOpportunityId] = useState('');
  const [engScope, setEngScope] = useState('');
  const [engPlugins, setEngPlugins] = useState<PluginId[]>(['scopesentry', 'api-security', 'codeaudit']);
  const [pluginPickerQuery, setPluginPickerQuery] = useState('');

  const [findingTitle, setFindingTitle] = useState('');
  const [findingSeverity, setFindingSeverity] = useState<FindingRecord['severity']>('high');
  const [findingCvss, setFindingCvss] = useState('7.5');
  const [findingAsset, setFindingAsset] = useState('');
  const [findingEvidence, setFindingEvidence] = useState('');
  const [findingRemediation, setFindingRemediation] = useState('');
  const [reportPreview, setReportPreview] = useState<{ filename: string; markdown: string } | null>(null);

  // Local Ollama Bridge state
  const [ollamaTokenInput, setOllamaTokenInput] = useState(() => ARTEXLocalOllama.getToken());
  const [bridgeEnabled, setBridgeEnabled] = useState(() => isLocalOllamaBridgeSelected());
  const [serverHasBridgeToken, setServerHasBridgeToken] = useState(false);
  const [serverBridgeTokenPreview, setServerBridgeTokenPreview] = useState('');
  const [ollamaHealth, setOllamaHealth] = useState<{
    reachable: boolean;
    modelReady: boolean;
    configured: boolean;
    defaultModel: string;
    models: string[];
    steps?: {
      tokenSaved: boolean;
      bridgeReachable: boolean;
      authenticationSuccessful: boolean;
      ollamaReachable: boolean;
      qwenInstalled: boolean;
    };
    error?: string;
  }>({
    reachable: false,
    modelReady: false,
    configured: false,
    defaultModel: ARTEXLocalOllama.defaultModel,
    models: [],
  });
  const [testingOllama, setTestingOllama] = useState(false);
  const [ollamaTestPrompt, setOllamaTestPrompt] = useState('Verify local Llama runtime status in two concise sentences.');
  const [ollamaTestReply, setOllamaTestReply] = useState('');
  const [runningOllamaPrompt, setRunningOllamaPrompt] = useState(false);

  // Direct local Ollama service (/api/v1/providers/ollama + browser direct 11434 fallback)
  const [directOllama, setDirectOllama] = useState<{
    connected: boolean;
    model: string;
    modelInstalled: boolean;
    ready: boolean;
    version: string | null;
    models: string[];
    baseUrl?: string;
    customBaseUrl?: string;
    source?: 'server' | 'browser-direct';
    error?: string;
  } | null>(null);
  const [directEndpointInput, setDirectEndpointInput] = useState('');
  const [directModelSelect, setDirectModelSelect] = useState(() => ARTEXLocalOllama.getPreferredModel());
  const [savingOllamaConfig, setSavingOllamaConfig] = useState(false);
  const [checkingDirectOllama, setCheckingDirectOllama] = useState(false);
  const [pullingDirectOllama, setPullingDirectOllama] = useState(false);
  const [directChatPrompt, setDirectChatPrompt] = useState('Confirm local qwen2.5:0.5b inference is active in one sentence.');
  const [directChatReply, setDirectChatReply] = useState('');
  const [runningDirectChat, setRunningDirectChat] = useState(false);

  // Catalog search
  const [ecosystemSearch, setEcosystemSearch] = useState('');

  // Business Operations state (Revenue, Recurring, Contracts, Comms, Scheduler)
  const [readiness, setReadiness] = useState<BusinessReadinessReport | null>(null);
  const [opsInvoices, setOpsInvoices] = useState<BusinessInvoice[]>([]);
  const [opsSubscriptions, setOpsSubscriptions] = useState<BusinessSubscription[]>([]);
  const [opsContracts, setOpsContracts] = useState<BusinessContract[]>([]);
  const [opsCommLogs, setOpsCommLogs] = useState<BusinessCommLog[]>([]);
  const [opsJobs, setOpsJobs] = useState<ScheduledJobRecord[]>([]);
  const [opsJobRuns, setOpsJobRuns] = useState<ScheduledJobRunRecord[]>([]);
  const [opsAgents, setOpsAgents] = useState<SimpleAgentOption[]>([]);
  const [opsWorkflows, setOpsWorkflows] = useState<SimpleWorkflowOption[]>([]);

  // Native Local-First Business Hub state
  const hubClient = useMemo(() => new BusinessHubClient(token), [token]);
  const [nativeHubData, setNativeHubData] = useState<NativeBusinessHubData>({
    dashboard: null,
    readiness: null,
    organizations: [],
    contacts: [],
    pipelines: [],
    deals: [],
    products: [],
    invoices: [],
    recurring: [],
    contracts: [],
    engagements: [],
    findings: [],
    communications: [],
    jobs: [],
    integrations: [],
    checklist: null,
  });

  const allPluginsList = useMemo(() => Object.values(PLUGINS), []);
  const filteredPickerPlugins = useMemo(() => {
    const q = pluginPickerQuery.trim().toLowerCase();
    if (!q) return allPluginsList;
    return allPluginsList.filter(
      (pl) =>
        pl.id.toLowerCase().includes(q) ||
        pl.nameEn.toLowerCase().includes(q) ||
        pl.category.toLowerCase().includes(q)
    );
  }, [allPluginsList, pluginPickerQuery]);

  const loadGhlConfig = useCallback(async () => {
    try {
      const cfg = await apiRequest<GhlConfigResponse>('/ghl/config', token);
      setGhlConfig(cfg);
      setAuthMode(cfg.authMode);
      setLocationId(cfg.locationId);
      setOauthClientId(cfg.oauthClientId);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [token]);

  const loadEngagements = useCallback(async () => {
    setLoadingEngagements(true);
    try {
      const rows = await apiRequest<EngagementRecord[]>('/business/engagements', token);
      const list = Array.isArray(rows) ? rows : [];
      setEngagements(list);
      if (list.length > 0 && !list.some((e) => e.id === selectedEngagementId)) {
        setSelectedEngagementId(list[0].id);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingEngagements(false);
    }
  }, [token, selectedEngagementId]);

  const loadFindings = useCallback(
    async (engagementId: string) => {
      if (!engagementId) {
        setFindings([]);
        return;
      }
      try {
        const rows = await apiRequest<FindingRecord[]>(
          `/business/engagements/${engagementId}/findings`,
          token
        );
        setFindings(Array.isArray(rows) ? rows : []);
      } catch (err) {
        setError((err as Error).message);
      }
    },
    [token]
  );

  const loadBusinessOps = useCallback(async () => {
    try {
      const [
        readinessRes,
        invRes,
        subRes,
        conRes,
        commRes,
        jobRes,
        runRes,
        agentsRes,
        wfRes,
      ] = await Promise.all([
        apiRequest<BusinessReadinessReport>('/business/readiness', token),
        apiRequest<BusinessInvoice[]>('/business/invoices', token),
        apiRequest<BusinessSubscription[]>('/business/subscriptions', token),
        apiRequest<BusinessContract[]>('/business/contracts', token),
        apiRequest<BusinessCommLog[]>('/business/communications', token),
        apiRequest<ScheduledJobRecord[]>('/business/scheduler/jobs', token),
        apiRequest<ScheduledJobRunRecord[]>('/business/scheduler/runs', token),
        apiRequest<SimpleAgentOption[]>('/agents', token),
        apiRequest<SimpleWorkflowOption[]>('/workflows', token),
      ]);
      setReadiness(readinessRes);
      setOpsInvoices(Array.isArray(invRes) ? invRes : []);
      setOpsSubscriptions(Array.isArray(subRes) ? subRes : []);
      setOpsContracts(Array.isArray(conRes) ? conRes : []);
      setOpsCommLogs(Array.isArray(commRes) ? commRes : []);
      setOpsJobs(Array.isArray(jobRes) ? jobRes : []);
      setOpsJobRuns(Array.isArray(runRes) ? runRes : []);
      setOpsAgents(Array.isArray(agentsRes) ? agentsRes : []);
      setOpsWorkflows(Array.isArray(wfRes) ? wfRes : []);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [token]);

  const loadNativeHub = useCallback(async () => {
    try {
      const [
        dashboard,
        liveReadiness,
        organizations,
        contactsList,
        pipelinesList,
        dealsList,
        productsList,
        invoicesList,
        recurringList,
        contractsList,
        engagementsList,
        findingsList,
        communicationsList,
        jobsList,
        integrationsList,
        checklistRes,
      ] = await Promise.all([
        hubClient.dashboard(),
        hubClient.readiness().catch(() => null),
        hubClient.organizations(),
        hubClient.contacts(),
        hubClient.pipelines(),
        hubClient.deals(),
        hubClient.products(),
        hubClient.invoices(),
        hubClient.recurringPlans(),
        hubClient.contracts(),
        hubClient.engagements(),
        hubClient.findings(),
        hubClient.communications(),
        hubClient.schedulerJobs(),
        hubClient.integrations(),
        hubClient.checklist(),
      ]);
      setNativeHubData({
        dashboard,
        readiness: liveReadiness,
        organizations,
        contacts: contactsList,
        pipelines: pipelinesList,
        deals: dealsList,
        products: productsList,
        invoices: invoicesList,
        recurring: recurringList,
        contracts: contractsList,
        engagements: engagementsList,
        findings: findingsList,
        communications: communicationsList,
        jobs: jobsList,
        integrations: integrationsList,
        checklist: checklistRes,
      });
    } catch (err) {
      setError((err as Error).message);
    }
  }, [hubClient]);

  useEffect(() => {
    void loadGhlConfig();
    void loadEngagements();
    void loadBusinessOps();
    void loadNativeHub();
  }, [loadGhlConfig, loadEngagements, loadBusinessOps, loadNativeHub]);

  useEffect(() => {
    const unsubUpdated = subscribeWorkspaceUpdated((scope) => {
      if (scope === 'all' || scope === 'plan' || scope === 'business') {
        void loadGhlConfig();
        void loadEngagements();
        void loadBusinessOps();
        void loadNativeHub();
      }
    });

    const unsubAction = subscribeWorkspaceAction((action) => {
      if (action.type === 'navigate' && action.tab === 'business') {
        setError(null);
        if (action.businessSection) {
          setSection(action.businessSection);
        } else if (action.ghlPanel) {
          setSection('ghl');
        } else if (action.nativeSubTab) {
          setSection('native');
        }
        if (action.ghlPanel) {
          setGhlPanel(action.ghlPanel);
        }
      } else if (action.type === 'fill_form') {
        const f = action.fields || {};
        if (action.target === 'ghl_config') {
          clearPendingFillForm('ghl_config');
          setSection('ghl');
          setError(null);
          if (f.authMode === 'pit' || f.authMode === 'oauth') setAuthMode(f.authMode);
          if (typeof f.locationId === 'string') setLocationId(f.locationId);
          if (typeof f.oauthClientId === 'string') setOauthClientId(f.oauthClientId);
          setNotice('AI pre-filled GoHighLevel configuration fields — add secret token/key if needed and click Save.');
        } else if (action.target === 'ghl_contact') {
          clearPendingFillForm('ghl_contact');
          setSection('ghl');
          setGhlPanel('contacts');
          setError(null);
          if (typeof f.firstName === 'string') setNewContactFirst(f.firstName);
          if (typeof f.lastName === 'string') setNewContactLast(f.lastName);
          if (typeof f.email === 'string') setNewContactEmail(f.email);
          if (typeof f.phone === 'string') setNewContactPhone(f.phone);
          if (typeof f.company === 'string') setNewContactCompany(f.company);
          setNotice('AI pre-filled GoHighLevel contact form — review and click Add Contact.');
        } else if (action.target === 'ghl_deal') {
          clearPendingFillForm('ghl_deal');
          setSection('ghl');
          setGhlPanel('opportunities');
          setError(null);
          const nameVal = typeof f.dealName === 'string' ? f.dealName : typeof f.name === 'string' ? f.name : undefined;
          if (nameVal !== undefined) setNewDealName(nameVal);
          if (f.monetaryValue !== undefined) setNewDealValue(String(f.monetaryValue));
          if (typeof f.contactId === 'string') setNewDealContactId(f.contactId);
          if (typeof f.pipelineId === 'string') setNewDealPipelineId(f.pipelineId);
          setNotice('AI pre-filled GoHighLevel opportunity form — review and click Create Deal.');
        } else if (action.target === 'ghl_message') {
          clearPendingFillForm('ghl_message');
          setSection('ghl');
          setGhlPanel('conversations');
          setError(null);
          if (typeof f.contactId === 'string') setMsgContactId(f.contactId);
          if (f.messageType === 'Email' || f.messageType === 'SMS') setMsgType(f.messageType);
          if (typeof f.subject === 'string') setMsgSubject(f.subject);
          if (typeof f.body === 'string') setMsgBody(f.body);
          setNotice('AI drafted GoHighLevel message — review and send when ready.');
        } else if (
          action.target === 'bh_contact' ||
          action.target === 'bh_deal' ||
          action.target === 'bh_invoice' ||
          action.target === 'bh_connection'
        ) {
          setSection('native');
          setError(null);
        }
      }
    });

    return () => {
      unsubUpdated();
      unsubAction();
    };
  }, [loadGhlConfig, loadEngagements, loadBusinessOps, loadNativeHub]);

  useEffect(() => {
    if (selectedEngagementId) {
      void loadFindings(selectedEngagementId);
      setReportPreview(null);
    } else {
      setFindings([]);
    }
  }, [selectedEngagementId, loadFindings]);

  // Listen for OAuth popup completion
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const sameOrigin = event.origin === window.location.origin;
      const runAppOrigin = /^https:\/\/[a-zA-Z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(event.origin);
      if (!sameOrigin && !runAppOrigin) return;
      if (event.data && typeof event.data === 'object' && event.data.type === 'GHL_OAUTH_SUCCESS') {
        setNotice('GoHighLevel OAuth 2.0 connected successfully.');
        void loadGhlConfig();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadGhlConfig]);

  const loadLiveGhlPanel = useCallback(async (panel: GhlDataPanel = ghlPanel) => {
    setLoadingGhlData(true);
    setError(null);
    try {
      const qParam = ghlSearch.trim() ? `?q=${encodeURIComponent(ghlSearch.trim())}` : '';
      if (panel === 'contacts') {
        const res = await apiRequest<{ contacts: GhlContact[] }>(`/ghl/contacts${qParam}`, token);
        setContacts(res.contacts || []);
      } else if (panel === 'opportunities') {
        const [pipeRes, oppRes] = await Promise.all([
          apiRequest<{ pipelines: GhlPipeline[] }>('/ghl/pipelines', token),
          apiRequest<{ opportunities: GhlOpportunity[] }>(
            `/ghl/opportunities${
              selectedPipelineId
                ? `?pipelineId=${encodeURIComponent(selectedPipelineId)}${ghlSearch.trim() ? `&q=${encodeURIComponent(ghlSearch.trim())}` : ''}`
                : qParam
            }`,
            token
          ),
        ]);
        const pipes = pipeRes.pipelines || [];
        setPipelines(pipes);
        if (!newDealPipelineId && pipes[0]?.id) setNewDealPipelineId(pipes[0].id);
        setOpportunities(oppRes.opportunities || []);
      } else if (panel === 'invoices') {
        const res = await apiRequest<{ invoices: Array<Record<string, unknown>> }>('/ghl/invoices', token);
        setInvoices(res.invoices || []);
      } else if (panel === 'calendars') {
        const res = await apiRequest<{ calendars: Array<Record<string, unknown>> }>('/ghl/calendars', token);
        setCalendars(res.calendars || []);
      } else if (panel === 'conversations') {
        const res = await apiRequest<{ conversations: Array<Record<string, unknown>> }>(
          `/ghl/conversations${qParam}`,
          token
        );
        setGhlConversations(res.conversations || []);
      } else if (panel === 'webhooks') {
        await loadGhlConfig();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingGhlData(false);
    }
  }, [ghlPanel, ghlSearch, selectedPipelineId, newDealPipelineId, token, loadGhlConfig]);

  useEffect(() => {
    if (section === 'ghl') {
      void loadLiveGhlPanel(ghlPanel);
    }
  }, [section, ghlPanel, loadLiveGhlPanel]);

  const handleSaveGhlConfig = async (e: React.FormEvent, generateSecret = false) => {
    e.preventDefault();
    setSavingConfig(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiRequest<GhlConfigResponse>('/ghl/config', token, {
        method: 'PUT',
        body: JSON.stringify({
          authMode,
          locationId,
          ...(pitToken.trim() ? { pitToken: pitToken.trim() } : {}),
          ...(oauthClientId.trim() ? { oauthClientId: oauthClientId.trim() } : {}),
          ...(oauthClientSecret.trim() ? { oauthClientSecret: oauthClientSecret.trim() } : {}),
          ...(generateSecret ? { generateWebhookSecret: true } : {}),
        }),
      });
      setGhlConfig(updated);
      setPitToken('');
      setOauthClientSecret('');
      if (updated.generatedWebhookSecret) {
        setRevealedWebhookSecret(updated.generatedWebhookSecret);
      }
      setNotice('GoHighLevel configuration saved securely on server.');
      notifyWorkspaceUpdated('business');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestGhlConnection = async () => {
    setTestingGhl(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ ok: boolean; locationName: string; config: GhlConfigResponse }>(
        '/ghl/test',
        token,
        { method: 'POST' }
      );
      setGhlConfig(res.config);
      setNotice(`Connected to GoHighLevel Location: ${res.locationName}`);
      notifyWorkspaceUpdated('business');
    } catch (err) {
      setError((err as Error).message);
      void loadGhlConfig();
    } finally {
      setTestingGhl(false);
    }
  };

  const handleStartGhlOAuth = async () => {
    setError(null);
    try {
      const { url } = await apiRequest<{ url: string; redirectUri: string }>('/ghl/oauth/url', token);
      setGhlOAuthLaunchUrl(url);
      setNotice('GoHighLevel OAuth authorization link ready below.');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleCreateContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/ghl/contacts', token, {
        method: 'POST',
        body: JSON.stringify({
          firstName: newContactFirst.trim() || undefined,
          lastName: newContactLast.trim() || undefined,
          email: newContactEmail.trim() || undefined,
          phone: newContactPhone.trim() || undefined,
          companyName: newContactCompany.trim() || undefined,
          tags: ['artex-client'],
        }),
      });
      setNewContactFirst('');
      setNewContactLast('');
      setNewContactEmail('');
      setNewContactPhone('');
      setNewContactCompany('');
      setNotice('Contact created in GoHighLevel.');
      await loadLiveGhlPanel('contacts');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleCreateOpportunity = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const targetPipe = pipelines.find((p) => p.id === newDealPipelineId) || pipelines[0];
      await apiRequest('/ghl/opportunities', token, {
        method: 'POST',
        body: JSON.stringify({
          pipelineId: targetPipe?.id || newDealPipelineId,
          pipelineStageId: targetPipe?.stages?.[0]?.id,
          contactId: newDealContactId.trim(),
          name: newDealName.trim(),
          monetaryValue: Number(newDealValue) || 0,
          status: 'open',
        }),
      });
      setNewDealName('');
      setNotice('Opportunity created in GoHighLevel pipeline.');
      await loadLiveGhlPanel('opportunities');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSendGhlMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/ghl/conversations/messages', token, {
        method: 'POST',
        body: JSON.stringify({
          type: msgType,
          contactId: msgContactId.trim(),
          subject: msgType === 'Email' ? msgSubject.trim() || 'ARTEX Security Update' : undefined,
          message: msgBody.trim(),
        }),
      });
      setMsgSubject('');
      setMsgBody('');
      setNotice(`${msgType} sent via GoHighLevel API v2.`);
      await loadLiveGhlPanel('conversations');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleToggleChecklist = async (key: string, checked: boolean) => {
    try {
      const updatedMap = await apiRequest<GhlConfigResponse['checklist']>('/ghl/checklist', token, {
        method: 'PUT',
        body: JSON.stringify({ key, checked }),
      });
      setGhlConfig((prev) => (prev ? { ...prev, checklist: updatedMap } : prev));
      notifyWorkspaceUpdated('business');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const startEngagementFromCrm = (opts: {
    clientName: string;
    contactId?: string;
    opportunityId?: string;
    contractValue?: number;
  }) => {
    setEngClientName(opts.clientName);
    setEngContactId(opts.contactId || '');
    setEngOpportunityId(opts.opportunityId || '');
    if (typeof opts.contractValue === 'number' && opts.contractValue > 0) {
      setEngContractValue(String(opts.contractValue));
    }
    setSection('engagements');
    setNotice(`Prefilled engagement for ${opts.clientName} — review scope & plugins to save.`);
  };

  const handleCreateEngagement = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const created = await apiRequest<EngagementRecord>('/business/engagements', token, {
        method: 'POST',
        body: JSON.stringify({
          clientName: engClientName.trim(),
          ghlContactId: engContactId.trim(),
          ghlOpportunityId: engOpportunityId.trim(),
          scope: engScope.trim(),
          contractValue: Number(engContractValue) || 0,
          currency: 'USD',
          status: 'scoping',
          pluginIds: engPlugins,
        }),
      });
      setEngClientName('');
      setEngContactId('');
      setEngOpportunityId('');
      setEngScope('');
      setEngagements((prev) => [created, ...prev]);
      setSelectedEngagementId(created.id);
      notifyWorkspaceUpdated('business');
      setNotice(`Engagement created for ${created.clientName}.`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleUpdateEngagementStatus = async (id: string, status: EngagementRecord['status']) => {
    try {
      await apiRequest(`/business/engagements/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setEngagements((prev) => prev.map((e) => (e.id === id ? { ...e, status } : e)));
      notifyWorkspaceUpdated('business');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDeleteEngagement = async (id: string) => {
    try {
      await apiRequest(`/business/engagements/${id}`, token, { method: 'DELETE' });
      const next = engagements.filter((e) => e.id !== id);
      setEngagements(next);
      setSelectedEngagementId(next[0]?.id || '');
      notifyWorkspaceUpdated('business');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleCreateFinding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEngagementId) return;
    setError(null);
    try {
      await apiRequest(`/business/engagements/${selectedEngagementId}/findings`, token, {
        method: 'POST',
        body: JSON.stringify({
          title: findingTitle.trim(),
          severity: findingSeverity,
          cvssScore: Math.max(0, Math.min(10, Number(findingCvss) || 5)),
          asset: findingAsset.trim(),
          evidence: findingEvidence.trim(),
          remediation: findingRemediation.trim(),
          status: 'open',
        }),
      });
      setFindingTitle('');
      setFindingAsset('');
      setFindingEvidence('');
      setFindingRemediation('');
      await Promise.all([loadFindings(selectedEngagementId), loadEngagements()]);
      notifyWorkspaceUpdated('business');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleUpdateFindingStatus = async (id: string, status: FindingRecord['status']) => {
    try {
      await apiRequest(`/business/findings/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setFindings((prev) => prev.map((f) => (f.id === id ? { ...f, status } : f)));
      void loadEngagements();
      notifyWorkspaceUpdated('business');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDeleteFinding = async (id: string) => {
    try {
      await apiRequest(`/business/findings/${id}`, token, { method: 'DELETE' });
      setFindings((prev) => prev.filter((f) => f.id !== id));
      void loadEngagements();
      notifyWorkspaceUpdated('business');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleGenerateReport = async () => {
    if (!selectedEngagementId) return;
    try {
      const report = await apiRequest<{ filename: string; markdown: string }>(
        `/business/engagements/${selectedEngagementId}/report`,
        token,
        { method: 'POST' }
      );
      setReportPreview(report);
      const blob = new Blob([report.markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = report.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const checkOllamaBridge = async (overrideToken?: string) => {
    setTestingOllama(true);
    try {
      const cleanToken = (overrideToken ?? ollamaTokenInput).trim();
      if (cleanToken) {
        ARTEXLocalOllama.setToken(cleanToken);
      }

      const [browserDiag, serverDiag] = await Promise.all([
        ARTEXLocalOllama.probeBrowserBridgeDiagnostics().catch(() => null),
        apiRequest<{
          baseUrl: string;
          model: string;
          steps: {
            tokenSaved: boolean;
            bridgeReachable: boolean;
            authenticationSuccessful: boolean;
            ollamaReachable: boolean;
            qwenInstalled: boolean;
          };
          configured: boolean;
          connected: boolean;
          ready: boolean;
          hasBridgeToken?: boolean;
          bridgeTokenPreview?: string;
          installedModels: string[];
          failureReason: string | null;
        }>('/providers/ollama/test-bridge', token, {
          method: 'POST',
          body: JSON.stringify({
            ...(directEndpointInput.trim() ? { baseUrl: directEndpointInput.trim() } : {}),
            model: directModelSelect || ARTEXLocalOllama.getPreferredModel(),
            ...(cleanToken ? { bridgeToken: cleanToken } : {}),
          }),
        }).catch(() => null),
      ]);

      if (serverDiag?.hasBridgeToken !== undefined) {
        setServerHasBridgeToken(Boolean(serverDiag.hasBridgeToken));
        setServerBridgeTokenPreview(serverDiag.bridgeTokenPreview || '');
      }

      const primary =
        serverDiag && (serverDiag.ready || serverDiag.steps.bridgeReachable)
          ? {
              reachable: serverDiag.steps.bridgeReachable,
              modelReady: serverDiag.ready,
              configured: serverDiag.configured,
              defaultModel: serverDiag.model,
              models: serverDiag.installedModels,
              steps: serverDiag.steps,
              error: serverDiag.failureReason || undefined,
            }
          : browserDiag
            ? {
                reachable: browserDiag.steps.bridgeReachable,
                modelReady: browserDiag.ready,
                configured: browserDiag.configured,
                defaultModel: browserDiag.model,
                models: browserDiag.installedModels,
                steps: browserDiag.steps,
                error: browserDiag.failureReason || undefined,
              }
            : {
                reachable: false,
                modelReady: false,
                configured: false,
                defaultModel: ARTEXLocalOllama.getPreferredModel(),
                models: [],
                error: serverDiag?.failureReason || 'Bridge check failed.',
              };

      setOllamaHealth(primary);
    } catch (err) {
      setOllamaHealth({
        reachable: false,
        modelReady: false,
        configured: false,
        defaultModel: ARTEXLocalOllama.getPreferredModel(),
        models: [],
        error: (err as Error).message,
      });
    } finally {
      setTestingOllama(false);
    }
  };

  const checkDirectOllama = async () => {
    setCheckingDirectOllama(true);
    try {
      const [diagRes, configRes] = await Promise.all([
        fetch('/api/v1/providers/ollama/test-bridge', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({}),
          credentials: 'include',
        }),
        fetch('/api/v1/providers/ollama/config', {
          headers: { Authorization: `Bearer ${token}` },
          credentials: 'include',
        }).catch(() => null),
      ]);

      const diag = (await diagRes.json()) as {
        connected: boolean;
        configured: boolean;
        model: string;
        ready: boolean;
        version: string | null;
        installedModels: string[];
        baseUrl?: string;
        hasBridgeToken?: boolean;
        bridgeTokenPreview?: string;
        failureReason?: string | null;
      };

      let customBaseUrl = '';
      if (configRes && configRes.ok) {
        const cfg = (await configRes.json()) as {
          baseUrl?: string;
          customBaseUrl?: string;
          model?: string;
          hasBridgeToken?: boolean;
          bridgeTokenPreview?: string;
        };
        customBaseUrl =
          typeof cfg.customBaseUrl === 'string'
            ? cfg.customBaseUrl
            : typeof cfg.baseUrl === 'string'
              ? cfg.baseUrl
              : '';
        if (customBaseUrl) {
          setDirectEndpointInput((prev) => (prev ? prev : customBaseUrl));
        }
        if (typeof cfg.model === 'string' && cfg.model.trim()) {
          setDirectModelSelect(cfg.model.trim());
        }
        setServerHasBridgeToken(Boolean(cfg.hasBridgeToken));
        setServerBridgeTokenPreview(cfg.bridgeTokenPreview || '');
      }

      if (diag.connected && diag.ready) {
        setDirectOllama({
          connected: true,
          model: diag.model,
          modelInstalled: true,
          ready: true,
          version: diag.version,
          models: diag.installedModels || [],
          baseUrl: diag.baseUrl,
          customBaseUrl,
          source: 'server',
        });
        return;
      }

      // If server container cannot reach 127.0.0.1, check direct browser localhost Ollama too
      const browserDirect = await ARTEXLocalOllama.probeDirectLocalOllama();
      if (browserDirect.reachable) {
        setDirectOllama({
          connected: true,
          model: browserDirect.activeModel,
          modelInstalled: browserDirect.models.length > 0,
          ready: browserDirect.models.length > 0,
          version: browserDirect.version,
          models: browserDirect.models,
          baseUrl: browserDirect.baseUrl,
          customBaseUrl,
          source: 'browser-direct',
        });
        return;
      }

      setDirectOllama({
        connected: Boolean(diag.connected),
        model: diag.model || directModelSelect || 'qwen2.5:0.5b',
        modelInstalled: Boolean(diag.ready),
        ready: Boolean(diag.ready),
        version: diag.version || null,
        models: diag.installedModels || [],
        baseUrl: diag.baseUrl,
        customBaseUrl,
        source: 'server',
        error: diag.failureReason || undefined,
      });
    } catch (err) {
      const browserDirect = await ARTEXLocalOllama.probeDirectLocalOllama().catch(() => null);
      if (browserDirect?.reachable) {
        setDirectOllama({
          connected: true,
          model: browserDirect.activeModel,
          modelInstalled: browserDirect.models.length > 0,
          ready: browserDirect.models.length > 0,
          version: browserDirect.version,
          models: browserDirect.models,
          baseUrl: browserDirect.baseUrl,
          source: 'browser-direct',
        });
      } else {
        setDirectOllama({
          connected: false,
          model: directModelSelect || 'qwen2.5:0.5b',
          modelInstalled: false,
          ready: false,
          version: null,
          models: [],
          error: (err as Error).message,
        });
      }
    } finally {
      setCheckingDirectOllama(false);
    }
  };

  const handleSaveOllamaConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOllamaConfig(true);
    setError(null);
    setNotice(null);
    try {
      const chosenModel = directModelSelect.trim() || 'qwen2.5:0.5b';
      const trimmedToken = ollamaTokenInput.trim();
      if (trimmedToken) {
        ARTEXLocalOllama.setToken(trimmedToken);
      }
      const saved = await apiRequest<{
        customBaseUrl?: string;
        model?: string;
        hasBridgeToken?: boolean;
        bridgeTokenPreview?: string;
        diagnostics?: { connected?: boolean; ready?: boolean; model?: string; failureReason?: string | null };
      }>('/providers/ollama/config', token, {
        method: 'PUT',
        body: JSON.stringify({
          baseUrl: directEndpointInput.trim(),
          model: chosenModel,
          ...(trimmedToken ? { bridgeToken: trimmedToken } : {}),
        }),
      });
      ARTEXLocalOllama.setPreferredModel(chosenModel);
      setServerHasBridgeToken(Boolean(saved?.hasBridgeToken));
      setServerBridgeTokenPreview(saved?.bridgeTokenPreview || '');
      await Promise.all([checkDirectOllama(), checkOllamaBridge(trimmedToken)]);
      notifyWorkspaceUpdated('admin');
      if (saved?.diagnostics?.ready) {
        setNotice(`Connected & verified Ollama (${saved.diagnostics.model || chosenModel}).`);
      } else if (saved?.diagnostics?.failureReason) {
        setNotice(`Saved preferences. Status: ${saved.diagnostics.failureReason}`);
      } else {
        setNotice(`Saved Ollama preferences (${chosenModel}).`);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingOllamaConfig(false);
    }
  };

  const handlePullDirectOllama = async (requestedModel?: string) => {
    setPullingDirectOllama(true);
    setError(null);
    try {
      const modelName = requestedModel || directModelSelect || directOllama?.model || 'qwen2.5:0.5b';
      if (directOllama?.source === 'browser-direct' && ollamaHealth.reachable && ARTEXLocalOllama.getToken()) {
        await ARTEXLocalOllama.pullModel(modelName);
      } else {
        await apiRequest<{ success: boolean }>('/providers/ollama/pull', token, {
          method: 'POST',
          body: JSON.stringify({ model: modelName }),
        });
      }
      setNotice(`Pulled ${modelName} on local Ollama.`);
      await checkDirectOllama();
      notifyWorkspaceUpdated('admin');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPullingDirectOllama(false);
    }
  };

  const handleRunDirectOllamaChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directChatPrompt.trim()) return;
    setRunningDirectChat(true);
    setError(null);
    try {
      const targetModel = directModelSelect || directOllama?.model || 'qwen2.5:0.5b';
      if (directOllama?.source === 'browser-direct') {
        const res = await ARTEXLocalOllama.sendDirectChat(
          [{ role: 'user', content: directChatPrompt.trim() }],
          targetModel
        );
        setDirectChatReply(`[${res.model} · Browser Direct] ${res.response}`);
      } else {
        const res = await apiRequest<{ model: string; response: string }>(
          '/providers/ollama/chat',
          token,
          {
            method: 'POST',
            body: JSON.stringify({
              model: targetModel,
              messages: [{ role: 'user', content: directChatPrompt.trim() }],
            }),
          }
        );
        setDirectChatReply(`[${res.model}] ${res.response}`);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunningDirectChat(false);
    }
  };

  useEffect(() => {
    if (section === 'ollama') {
      void checkOllamaBridge();
      void checkDirectOllama();
    }
  }, [section]);

  const handleRunOllamaTestPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ollamaTestPrompt.trim()) return;
    setRunningOllamaPrompt(true);
    setError(null);
    try {
      const res = await sendToARTEXLocalModel({
        prompt: ollamaTestPrompt.trim(),
        model: directModelSelect || ollamaHealth.models[0] || ARTEXLocalOllama.getPreferredModel(),
      });
      setOllamaTestReply(`[${res.model}] ${res.response}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunningOllamaPrompt(false);
    }
  };

  const selectedEngagement = engagements.find((e) => e.id === selectedEngagementId) || null;
  const totalRevenuePipeline = engagements.reduce((sum, e) => sum + (e.contractValue || 0), 0);
  const totalOpenFindings = engagements.reduce((sum, e) => sum + (e.openFindingsCount || 0), 0);
  const checklistDoneCount = GHL_CORE_CHECKLIST.filter(
    (item) => ghlConfig?.checklist?.[item.key]?.checked
  ).length;

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(() => setNotice(`Copied ${label} to clipboard.`)).catch(() => {});
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#E0E0E0]">
            {locale === 'he' ? 'מרכז עסקים מקומי, CRM וחיבורים אופציונליים' : 'Native Business Hub & Optional Integrations'}
          </h1>
          <p className="text-sm text-[#B39DDB] mt-1">
            Local-First CRM, Deals, Invoices, SHA-256 Contracts &amp; AES-256-GCM Findings Vault · Optional GoHighLevel / Stripe / Ollama
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-lg border border-white/10 bg-[var(--surface)] px-3 py-2">
            <div className="text-[#B39DDB]">Native Engine</div>
            <div className="font-semibold mt-0.5 text-[#4ADE80]">
              Active (Zero Keys Req.)
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--surface)] px-3 py-2">
            <div className="text-[#B39DDB]">GoHighLevel CRM</div>
            <div className="font-semibold mt-0.5 text-[#4ADE80]">
              {ghlConfig?.externalConfigured
                ? ghlConfig.locationName || 'External Connected'
                : 'Local Prototype · Active'}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--surface)] px-3 py-2">
            <div className="text-[#B39DDB]">Contract Value</div>
            <div className="font-mono-tabular font-semibold text-[#00B8D4] mt-0.5">
              ${totalRevenuePipeline.toLocaleString()} ({engagements.length})
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--surface)] px-3 py-2">
            <div className="text-[#B39DDB]">Open Findings</div>
            <div className="font-mono-tabular font-semibold text-[#FF80AB] mt-0.5">
              {totalOpenFindings}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[var(--surface)] px-3 py-2">
            <div className="text-[#B39DDB]">36-Capability Check</div>
            <div className="font-mono-tabular font-semibold text-[#4ADE80] mt-0.5">
              {nativeHubData.checklist?.implemented ?? 36} / {nativeHubData.checklist?.total ?? 36}
            </div>
          </div>
        </div>
      </div>

      {/* Live 5-System Operational Readiness Strip */}
      {readiness && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2.5">
          {(
            [
              { key: 'revenue', label: 'Revenue & Invoicing', data: readiness.revenue, target: 'revenue' as HubSection },
              { key: 'recurringRevenue', label: 'Recurring Billing', data: readiness.recurringRevenue, target: 'revenue' as HubSection },
              { key: 'contracts', label: 'Contracts & E-Sign', data: readiness.contracts, target: 'contracts' as HubSection },
              { key: 'externalCommunications', label: 'Phone, SMS & Email', data: readiness.externalCommunications, target: 'comms' as HubSection },
              { key: 'scheduledOperations', label: 'Background Scheduler', data: readiness.scheduledOperations, target: 'comms' as HubSection },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setSection(item.target)}
              className="text-start rounded-lg border border-white/10 bg-[var(--surface)] hover:border-[#00B8D4]/50 p-3 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#E0E0E0] truncate">{item.label}</span>
                <span
                  className={`font-mono-tabular text-[10px] font-semibold shrink-0 ${
                    item.data.connected ? 'text-[#4ADE80]' : 'text-[#FDE047]'
                  }`}
                >
                  {item.data.connected ? 'ACTIVE' : 'SETUP'}
                </span>
              </div>
              <p className="text-[11px] text-[#B39DDB] mt-1 line-clamp-2">{item.data.summary}</p>
            </button>
          ))}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
        {(
          [
            { id: 'native', label: 'Native Business Hub', icon: ShieldCheck },
            { id: 'ghl', label: 'GoHighLevel CRM', icon: Building2 },
            { id: 'revenue', label: 'Revenue & Retainers', icon: CreditCard },
            { id: 'model', label: 'Revenue Model & GTM', icon: TrendingUp },
            { id: 'contracts', label: 'Contracts & E-Sign', icon: FileSignature },
            { id: 'comms', label: 'Comms & Scheduler', icon: Clock },
            { id: 'telephony', label: 'AI Voice & Telephony', icon: PhoneCall },
            { id: 'engagements', label: 'Engagements & Vault', icon: Briefcase },
            { id: 'ollama', label: 'Local Ollama (Optional)', icon: Cpu },
            { id: 'checklist', label: '36-Capability Matrix', icon: Layers },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSection(tab.id);
                setError(null);
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                  : 'border-white/10 bg-[var(--surface)] text-[#E0E0E0]/80 hover:border-white/25 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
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

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#00B8D4]/40 bg-[#00B8D4]/10 p-3 text-xs text-[#00B8D4]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[#E0E0E0]/60 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* SECTION 0: NATIVE LOCAL-FIRST BUSINESS HUB */}
      {section === 'native' && (
        <NativeBusinessHubPanel
          client={hubClient}
          data={nativeHubData}
          onRefresh={async () => {
            await Promise.all([loadNativeHub(), loadBusinessOps()]);
            notifyWorkspaceUpdated('business');
          }}
          onError={(msg) => setError(msg)}
          onNotice={(msg) => setNotice(msg)}
        />
      )}

      {/* SECTION 1: GOHIGHLEVEL CRM & REVENUE (OPTIONAL) */}
      {section === 'ghl' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* GHL Auth & Webhook Configuration */}
            <form
              onSubmit={(e) => void handleSaveGhlConfig(e, false)}
              className="lg:col-span-5 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#E0E0E0]">GoHighLevel Local Prototype</h2>
                  <p className="text-[11px] font-mono-tabular text-[#4ADE80]">
                    {ghlConfig?.externalConfigured
                      ? `Synced External Location (${ghlConfig.locationName || ghlConfig.locationId})`
                      : 'Active Locally · Zero API Keys or Tokens Required'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleTestGhlConnection}
                  disabled={testingGhl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#00B8D4]/40 bg-[#00B8D4]/10 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
                >
                  {testingGhl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span>Verify Engine</span>
                </button>
              </div>

              <div className="rounded-lg border border-[#4ADE80]/30 bg-[#4ADE80]/10 px-3 py-2 text-[11px] text-[#E0E0E0]">
                Open-source reverse-engineered GoHighLevel workspace runs 100% locally in SQLite out of the box. External Location ID / PIT / OAuth fields below are strictly optional.
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAuthMode('pit')}
                  className={`py-2 px-3 rounded-lg border text-xs font-medium cursor-pointer ${
                    authMode === 'pit'
                      ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                      : 'border-white/10 bg-[var(--bg)] text-[#E0E0E0]/75'
                  }`}
                >
                  Private Integration Token
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('oauth')}
                  className={`py-2 px-3 rounded-lg border text-xs font-medium cursor-pointer ${
                    authMode === 'oauth'
                      ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                      : 'border-white/10 bg-[var(--bg)] text-[#E0E0E0]/75'
                  }`}
                >
                  OAuth 2.0 App
                </button>
              </div>

              <div>
                <label className="block text-xs text-[#B39DDB] mb-1">GHL Location ID (Sub-account)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                  placeholder="e.g. ve9EPM428h8vShlRW1KT"
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
                />
              </div>

              {authMode === 'pit' ? (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-[#B39DDB]">Private Integration Token</label>
                    {ghlConfig?.hasPitToken && (
                      <span className="font-mono-tabular text-[11px] text-[#4ADE80]">
                        Saved ({ghlConfig.pitTokenPreview})
                      </span>
                    )}
                  </div>
                  <input
                    type="password"
                    dir="ltr"
                    value={pitToken}
                    onChange={(e) => setPitToken(e.target.value)}
                    placeholder={ghlConfig?.hasPitToken ? 'Leave blank to keep existing token' : 'pit-xxxxxxxx-xxxx-...'}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs text-[#B39DDB] mb-1">OAuth Client ID</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={oauthClientId}
                      onChange={(e) => setOauthClientId(e.target.value)}
                      placeholder="GHL Marketplace Client ID"
                      className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs text-[#B39DDB]">OAuth Client Secret</label>
                      {ghlConfig?.hasOAuthClientSecret && (
                        <span className="text-[11px] text-[#4ADE80]">Stored server-side</span>
                      )}
                    </div>
                    <input
                      type="password"
                      dir="ltr"
                      value={oauthClientSecret}
                      onChange={(e) => setOauthClientSecret(e.target.value)}
                      placeholder={ghlConfig?.hasOAuthClientSecret ? 'Leave blank to keep stored secret' : 'Client Secret'}
                      className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
                    />
                  </div>
                  {ghlConfig?.oauthCallbackUrl && (
                    <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-2.5 text-[11px] space-y-1">
                      <div className="text-[#B39DDB]">OAuth Redirect URI (register in GHL Marketplace):</div>
                      <div className="flex items-center justify-between gap-2">
                        <code className="text-[#00B8D4] truncate">{ghlConfig.oauthCallbackUrl}</code>
                        <button
                          type="button"
                          onClick={() => copyText(ghlConfig.oauthCallbackUrl, 'OAuth Callback URL')}
                          className="text-[#E0E0E0]/70 hover:text-white cursor-pointer shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleStartGhlOAuth}
                    className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-[#00B8D4] bg-[#00B8D4]/15 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{ghlConfig?.hasOAuthToken ? 'Reconnect GoHighLevel OAuth' : 'Authorize GoHighLevel via OAuth'}</span>
                  </button>
                  {ghlOAuthLaunchUrl && (
                    <a
                      href={ghlOAuthLaunchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#00B8D4] text-[#141417] text-xs font-semibold hover:opacity-90"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open GoHighLevel Authorization Window</span>
                    </a>
                  )}
                </div>
              )}

              {/* Webhook Configuration */}
              {ghlConfig?.webhookUrl && (
                <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-3 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[#B39DDB] inline-flex items-center gap-1.5">
                      <Webhook className="w-3.5 h-3.5 text-[#00B8D4]" />
                      Incoming GHL Webhook URL
                    </span>
                    <button
                      type="button"
                      onClick={(e) => void handleSaveGhlConfig(e, true)}
                      className="text-[#00B8D4] hover:underline cursor-pointer"
                    >
                      {ghlConfig.hasWebhookSecret ? 'Rotate Secret' : 'Generate Secret'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-[#E0E0E0] truncate">{ghlConfig.webhookUrl}</code>
                    <button
                      type="button"
                      onClick={() => copyText(ghlConfig.webhookUrl, 'Webhook URL')}
                      className="text-[#E0E0E0]/70 hover:text-white cursor-pointer shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-[#E0E0E0]/60">
                    Header required: <code className="text-[#B39DDB]">x-ghl-webhook-secret</code>{' '}
                    {ghlConfig.hasWebhookSecret ? `(Active: ${ghlConfig.webhookSecretPreview})` : '(Generate secret before use)'}
                  </div>
                  {revealedWebhookSecret && (
                    <div className="rounded border border-[#4ADE80]/40 bg-[#4ADE80]/10 p-2 text-[#4ADE80] flex items-center justify-between gap-2">
                      <code className="truncate">{revealedWebhookSecret}</code>
                      <button
                        type="button"
                        onClick={() => copyText(revealedWebhookSecret, 'Webhook Secret')}
                        className="shrink-0 hover:text-white cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={savingConfig}
                className="w-full py-2.5 px-4 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[var(--accent-1)] hover:text-[#141417] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {savingConfig ? 'Saving...' : 'Save GHL Settings'}
              </button>
            </form>

            {/* Live GHL Operations Panel */}
            <div className="lg:col-span-7 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'contacts', label: 'Contacts', icon: Users },
                      { id: 'opportunities', label: 'Deals / Pipelines', icon: DollarSign },
                      { id: 'sites', label: 'Websites & Funnels', icon: Globe },
                      { id: 'invoices', label: 'Invoices', icon: FileText },
                      { id: 'calendars', label: 'Calendars', icon: Calendar },
                      { id: 'conversations', label: 'Messages', icon: MessageSquare },
                      { id: 'webhooks', label: 'Webhooks', icon: Webhook },
                    ] as const
                  ).map((p) => {
                    const Icon = p.icon;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setGhlPanel(p.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                          ghlPanel === p.id
                            ? 'bg-[#00B8D4]/15 text-[#00B8D4] border border-[#00B8D4]/40'
                            : 'text-[#E0E0E0]/75 hover:text-white border border-transparent'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={ghlSearch}
                    onChange={(e) => setGhlSearch(e.target.value)}
                    placeholder="Search GHL..."
                    className="px-2.5 py-1.5 rounded-md bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4] w-36"
                  />
                  <button
                    type="button"
                    onClick={() => void loadLiveGhlPanel(ghlPanel)}
                    disabled={loadingGhlData}
                    className="p-1.5 rounded-md border border-white/15 bg-[var(--bg)] text-[#00B8D4] hover:border-[#00B8D4] cursor-pointer"
                    aria-label="Refresh GHL panel"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingGhlData ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {ghlPanel === 'contacts' ? (
                <div className="space-y-4">
                  <form onSubmit={handleCreateContact} className="grid grid-cols-1 sm:grid-cols-6 gap-2 border border-white/10 rounded-lg p-3 bg-[var(--bg)]">
                    <input
                      type="text"
                      value={newContactFirst}
                      onChange={(e) => setNewContactFirst(e.target.value)}
                      placeholder="First name"
                      className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                    />
                    <input
                      type="text"
                      value={newContactLast}
                      onChange={(e) => setNewContactLast(e.target.value)}
                      placeholder="Last name"
                      className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                    />
                    <input
                      type="email"
                      value={newContactEmail}
                      onChange={(e) => setNewContactEmail(e.target.value)}
                      placeholder="Email"
                      className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                    />
                    <input
                      type="text"
                      value={newContactPhone}
                      onChange={(e) => setNewContactPhone(e.target.value)}
                      placeholder="Phone"
                      className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                    />
                    <input
                      type="text"
                      value={newContactCompany}
                      onChange={(e) => setNewContactCompany(e.target.value)}
                      placeholder="Company"
                      className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-1 py-1.5 px-3 rounded bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Contact</span>
                    </button>
                  </form>

                  <div className="space-y-2 max-h-[360px] overflow-y-auto">
                    {contacts.length === 0 ? (
                      <p className="text-xs text-[#E0E0E0]/60 py-4 text-center">No contacts returned for this query.</p>
                    ) : (
                      contacts.map((c) => {
                        const displayName =
                          c.contactName ||
                          [c.firstName, c.lastName].filter(Boolean).join(' ') ||
                          c.email ||
                          c.id;
                        return (
                          <div
                            key={c.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[var(--bg)] px-3 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-[#E0E0E0] truncate">{displayName}</div>
                              <div className="text-[11px] font-mono-tabular text-[#B39DDB] truncate">
                                {[c.email, c.phone, c.companyName].filter(Boolean).join(' · ') || c.id}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setMsgContactId(c.id);
                                  setGhlPanel('conversations');
                                }}
                                className="px-2.5 py-1 rounded border border-white/15 text-[11px] text-[#E0E0E0] hover:border-[#00B8D4] cursor-pointer"
                              >
                                Message
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  startEngagementFromCrm({
                                    clientName: c.companyName || displayName,
                                    contactId: c.id,
                                  })
                                }
                                className="px-2.5 py-1 rounded border border-[#00B8D4]/40 bg-[#00B8D4]/10 text-[11px] text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                              >
                                + Security Engagement
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : ghlPanel === 'opportunities' ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={selectedPipelineId}
                      onChange={(e) => {
                        setSelectedPipelineId(e.target.value);
                        setTimeout(() => void loadLiveGhlPanel('opportunities'), 0);
                      }}
                      className="px-3 py-1.5 rounded bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                    >
                      <option value="">All Pipelines</option>
                      {pipelines.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <form onSubmit={handleCreateOpportunity} className="grid grid-cols-1 sm:grid-cols-4 gap-2 border border-white/10 rounded-lg p-3 bg-[var(--bg)]">
                    <input
                      type="text"
                      required
                      value={newDealName}
                      onChange={(e) => setNewDealName(e.target.value)}
                      placeholder="Deal name"
                      className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                    />
                    <input
                      type="text"
                      value={newDealContactId}
                      onChange={(e) => setNewDealContactId(e.target.value)}
                      placeholder="Contact ID / Name (optional)"
                      className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                    />
                    <input
                      type="number"
                      min="0"
                      value={newDealValue}
                      onChange={(e) => setNewDealValue(e.target.value)}
                      placeholder="Value ($)"
                      className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-1 py-1.5 px-3 rounded bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create Deal</span>
                    </button>
                  </form>

                  <div className="space-y-2 max-h-[340px] overflow-y-auto">
                    {opportunities.length === 0 ? (
                      <p className="text-xs text-[#E0E0E0]/60 py-4 text-center">No opportunities found.</p>
                    ) : (
                      opportunities.map((opp) => (
                        <div
                          key={opp.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[var(--bg)] px-3 py-2.5 text-xs"
                        >
                          <div>
                            <div className="font-medium text-[#E0E0E0]">{opp.name}</div>
                            <div className="text-[11px] font-mono-tabular text-[#B39DDB]">
                              ${Number(opp.monetaryValue || 0).toLocaleString()} · {opp.status || 'open'} · Contact:{' '}
                              {opp.contact?.name || opp.contactId || 'N/A'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              startEngagementFromCrm({
                                clientName: opp.contact?.name || opp.name,
                                contactId: opp.contactId || opp.contact?.id,
                                opportunityId: opp.id,
                                contractValue: Number(opp.monetaryValue || 0),
                              })
                            }
                            className="px-2.5 py-1 rounded border border-[#00B8D4]/40 bg-[#00B8D4]/10 text-[11px] text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                          >
                            + Deliver Engagement
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : ghlPanel === 'sites' ? (
                <GhlSitesPanel
                  token={token}
                  searchQuery={ghlSearch}
                  onNotice={(msg) => setNotice(msg)}
                  onError={(msg) => setError(msg)}
                  onLeadOrPageUpdated={() => notifyWorkspaceUpdated('business')}
                />
              ) : ghlPanel === 'invoices' ? (
                <div className="space-y-2 max-h-[380px] overflow-y-auto">
                  {invoices.length === 0 ? (
                    <p className="text-xs text-[#E0E0E0]/60 py-6 text-center">No invoices returned for this location.</p>
                  ) : (
                    invoices.map((inv, i) => (
                      <div key={String(inv._id || inv.id || i)} className="flex items-center justify-between rounded-lg border border-white/10 bg-[var(--bg)] px-3 py-2.5 text-xs">
                        <div>
                          <div className="font-medium text-[#E0E0E0]">
                            {String(inv.name || inv.invoiceNumber || inv._id || 'Invoice')}
                          </div>
                          <div className="text-[11px] font-mono-tabular text-[#B39DDB]">
                            Status: {String(inv.status || 'draft')} · Due: {String(inv.dueDate || '—')}
                          </div>
                        </div>
                        <div className="font-mono-tabular font-semibold text-[#4ADE80]">
                          ${Number(inv.total || inv.amountDue || 0).toLocaleString()}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : ghlPanel === 'calendars' ? (
                <div className="space-y-2 max-h-[380px] overflow-y-auto">
                  {calendars.length === 0 ? (
                    <p className="text-xs text-[#E0E0E0]/60 py-6 text-center">No calendars configured in this location.</p>
                  ) : (
                    calendars.map((cal, i) => (
                      <div key={String(cal.id || i)} className="flex items-center justify-between rounded-lg border border-white/10 bg-[var(--bg)] px-3 py-2.5 text-xs">
                        <div>
                          <div className="font-medium text-[#E0E0E0]">{String(cal.name || 'Calendar')}</div>
                          <div className="text-[11px] font-mono-tabular text-[#B39DDB]">
                            ID: {String(cal.id || '')} · Slot: {String(cal.slotDuration || 30)}m
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : ghlPanel === 'conversations' ? (
                <div className="space-y-4">
                  <form onSubmit={handleSendGhlMessage} className="space-y-2 border border-white/10 rounded-lg p-3 bg-[var(--bg)]">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={msgType}
                        onChange={(e) => setMsgType(e.target.value as 'Email' | 'SMS')}
                        className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                      >
                        <option value="Email">Email</option>
                        <option value="SMS">SMS</option>
                      </select>
                      <input
                        type="text"
                        required
                        value={msgContactId}
                        onChange={(e) => setMsgContactId(e.target.value)}
                        placeholder="Target GHL Contact ID"
                        className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                      />
                      {msgType === 'Email' && (
                        <input
                          type="text"
                          value={msgSubject}
                          onChange={(e) => setMsgSubject(e.target.value)}
                          placeholder="Email subject"
                          className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                        />
                      )}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        value={msgBody}
                        onChange={(e) => setMsgBody(e.target.value)}
                        placeholder={`Send ${msgType} via GoHighLevel...`}
                        className="flex-1 px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Send</span>
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2 max-h-[260px] overflow-y-auto">
                    {ghlConversations.length === 0 ? (
                      <p className="text-xs text-[#E0E0E0]/60 py-4 text-center">No recent conversations.</p>
                    ) : (
                      ghlConversations.map((conv, i) => (
                        <div key={String(conv.id || i)} className="rounded-lg border border-white/10 bg-[var(--bg)] px-3 py-2 text-xs">
                          <div className="flex items-center justify-between text-[#E0E0E0] font-medium">
                            <span>{String(conv.contactName || conv.fullName || conv.contactId || 'Contact')}</span>
                            <span className="font-mono-tabular text-[11px] text-[#00B8D4]">
                              {String(conv.type || '')}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#E0E0E0]/70 truncate mt-0.5">
                            {String(conv.lastMessageBody || '')}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2 max-h-[380px] overflow-y-auto">
                  {!ghlConfig?.recentWebhooks?.length ? (
                    <p className="text-xs text-[#E0E0E0]/60 py-6 text-center">
                      No verified webhooks logged yet. Send events to the Webhook URL with your generated secret header.
                    </p>
                  ) : (
                    ghlConfig.recentWebhooks.map((w) => (
                      <div key={w.id} className="rounded-lg border border-white/10 bg-[var(--bg)] p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#00B8D4]">{w.eventType}</span>
                          <span className="font-mono-tabular text-[11px] text-[#E0E0E0]/55">
                            {new Date(w.receivedAt).toLocaleString()}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono-tabular text-[#E0E0E0]/75 whitespace-pre-wrap break-all">
                          {w.payloadPreview}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: SECURITY ENGAGEMENTS & FINDINGS VAULT */}
      {section === 'engagements' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Engagement List + Create Form */}
          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={handleCreateEngagement}
              className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-3.5"
            >
              <h2 className="text-sm font-semibold text-[#E0E0E0] flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-[#00B8D4]" />
                <span>New Client Security Engagement</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={engClientName}
                  onChange={(e) => setEngClientName(e.target.value)}
                  placeholder="Client / Organization name"
                  className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                />
                <input
                  type="number"
                  min="0"
                  value={engContractValue}
                  onChange={(e) => setEngContractValue(e.target.value)}
                  placeholder="Contract value ($)"
                  className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={engContactId}
                  onChange={(e) => setEngContactId(e.target.value)}
                  placeholder="Linked GHL Contact ID (optional)"
                  className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                />
                <input
                  type="text"
                  value={engOpportunityId}
                  onChange={(e) => setEngOpportunityId(e.target.value)}
                  placeholder="Linked GHL Deal ID (optional)"
                  className="px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                />
              </div>
              <textarea
                rows={2}
                value={engScope}
                onChange={(e) => setEngScope(e.target.value)}
                placeholder="Authorized targets, domains, repos & ScopeSentry boundaries..."
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0] resize-y"
              />

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#B39DDB]">Bind Security Plugins ({engPlugins.length})</span>
                  <input
                    type="text"
                    value={pluginPickerQuery}
                    onChange={(e) => setPluginPickerQuery(e.target.value)}
                    placeholder="Filter 43 plugins..."
                    className="px-2 py-1 rounded bg-[var(--bg)] border border-white/15 text-[11px] text-[#E0E0E0] w-36"
                  />
                </div>
                <div className="max-h-32 overflow-y-auto grid grid-cols-2 gap-1.5 pe-1">
                  {filteredPickerPlugins.map((pl) => {
                    const selected = engPlugins.includes(pl.id);
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() =>
                          setEngPlugins((prev) =>
                            selected ? prev.filter((id) => id !== pl.id) : [...prev, pl.id]
                          )
                        }
                        className={`text-start px-2 py-1.5 rounded border text-[11px] truncate cursor-pointer ${
                          selected
                            ? 'border-[#00B8D4] bg-[#00B8D4]/15 text-[#00B8D4]'
                            : 'border-white/10 bg-[var(--bg)] text-[#E0E0E0]/70 hover:border-white/25'
                        }`}
                      >
                        {pl.nameEn}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2 px-4 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
              >
                Create Authorized Engagement
              </button>
            </form>

            <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#B39DDB]">Active Engagements ({engagements.length})</h3>
                {loadingEngagements && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00B8D4]" />}
              </div>
              {engagements.length === 0 ? (
                <p className="text-xs text-[#E0E0E0]/60 py-4 text-center">No client engagements saved yet.</p>
              ) : (
                <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
                  {engagements.map((eng) => {
                    const active = eng.id === selectedEngagementId;
                    return (
                      <div
                        key={eng.id}
                        onClick={() => setSelectedEngagementId(eng.id)}
                        className={`rounded-lg border p-3 cursor-pointer transition-colors ${
                          active
                            ? 'border-[#00B8D4] bg-[#00B8D4]/10'
                            : 'border-white/10 bg-[var(--bg)] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#E0E0E0] truncate">{eng.clientName}</span>
                          <span className="font-mono-tabular text-[#00B8D4]">
                            ${eng.contractValue.toLocaleString()}
                          </span>
                        </div>
                        <div className="flex items-center justify-between mt-1 text-[11px] font-mono-tabular text-[#B39DDB]">
                          <span>{eng.status} · {eng.pluginIds.length} plugins</span>
                          <span>{eng.openFindingsCount} open / {eng.findingsCount} findings</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Selected Engagement Findings & Report */}
          <div className="lg:col-span-7 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
            {!selectedEngagement ? (
              <div className="py-16 text-center text-xs text-[#E0E0E0]/65 space-y-2">
                <ShieldAlert className="w-8 h-8 text-[#00B8D4] mx-auto" />
                <p>Select or create an authorized client engagement to manage findings, evidence, and reports.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                  <div className="space-y-1">
                    <h2 className="font-display text-lg font-bold text-[#E0E0E0]">{selectedEngagement.clientName}</h2>
                    <p className="text-xs text-[#B39DDB]">
                      {selectedEngagement.scope || 'Authorized scope logged in ARTEX protected vault.'}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {selectedEngagement.pluginIds.map((pid) => (
                        <span
                          key={pid}
                          className="text-[11px] font-mono-tabular px-2 py-0.5 rounded border border-white/15 bg-[var(--bg)] text-[#00B8D4]"
                        >
                          {pid}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={selectedEngagement.status}
                      onChange={(e) =>
                        void handleUpdateEngagementStatus(
                          selectedEngagement.id,
                          e.target.value as EngagementRecord['status']
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0]"
                    >
                      <option value="scoping">Scoping</option>
                      <option value="active">Active Testing</option>
                      <option value="retesting">Retesting</option>
                      <option value="completed">Completed</option>
                      <option value="archived">Archived</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleGenerateReport}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#00B8D4] bg-[#00B8D4]/15 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Report (.md)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteEngagement(selectedEngagement.id)}
                      className="p-1.5 rounded-lg border border-white/15 text-[#E0E0E0]/60 hover:text-[#FF80AB] cursor-pointer"
                      aria-label="Delete engagement"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="rounded-lg border border-[#00B8D4]/25 bg-[#00B8D4]/5 px-3 py-2 text-[11px] text-[#B39DDB]">
                  Protected Delivery Vault: Detailed vulnerability evidence stays isolated inside ARTEX&apos;s database and backups—never synced to marketing CRM notes.
                </div>

                {/* Add Finding Form */}
                <form onSubmit={handleCreateFinding} className="rounded-lg border border-white/10 bg-[var(--bg)] p-3.5 space-y-2.5">
                  <div className="text-xs font-semibold text-[#E0E0E0]">Log Verified Security Finding</div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      required
                      value={findingTitle}
                      onChange={(e) => setFindingTitle(e.target.value)}
                      placeholder="Finding title (e.g. Broken Object Level Auth)"
                      className="sm:col-span-2 px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                    />
                    <select
                      value={findingSeverity}
                      onChange={(e) => setFindingSeverity(e.target.value as FindingRecord['severity'])}
                      className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                    >
                      <option value="critical">Critical</option>
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                      <option value="info">Info</option>
                    </select>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="10"
                      value={findingCvss}
                      onChange={(e) => setFindingCvss(e.target.value)}
                      placeholder="CVSS"
                      className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                    />
                  </div>
                  <input
                    type="text"
                    value={findingAsset}
                    onChange={(e) => setFindingAsset(e.target.value)}
                    placeholder="Affected endpoint, service, or file path"
                    className="w-full px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0]"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <textarea
                      rows={2}
                      value={findingEvidence}
                      onChange={(e) => setFindingEvidence(e.target.value)}
                      placeholder="Technical evidence & reproduction steps..."
                      className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                    />
                    <textarea
                      rows={2}
                      value={findingRemediation}
                      onChange={(e) => setFindingRemediation(e.target.value)}
                      placeholder="Recommended remediation & patch guidance..."
                      className="px-2.5 py-1.5 rounded bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Finding</span>
                  </button>
                </form>

                {/* Findings List */}
                <div className="space-y-2.5 max-h-[340px] overflow-y-auto">
                  {findings.length === 0 ? (
                    <p className="text-xs text-[#E0E0E0]/60 py-4 text-center">No findings recorded for this engagement yet.</p>
                  ) : (
                    findings.map((f) => (
                      <div key={f.id} className="rounded-lg border border-white/10 bg-[var(--bg)] p-3 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold uppercase ${SEVERITY_STYLES[f.severity]}`}>
                              {f.severity} · {f.cvssScore}
                            </span>
                            <span className="font-semibold text-[#E0E0E0] truncate">{f.title}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <select
                              value={f.status}
                              onChange={(e) =>
                                void handleUpdateFindingStatus(f.id, e.target.value as FindingRecord['status'])
                              }
                              className="px-2 py-1 rounded bg-[var(--surface)] border border-white/15 text-[11px] text-[#E0E0E0]"
                            >
                              <option value="open">Open</option>
                              <option value="in_progress">In Progress</option>
                              <option value="fixed">Fixed</option>
                              <option value="verified">Retest Verified</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => void handleDeleteFinding(f.id)}
                              className="text-[#E0E0E0]/50 hover:text-[#FF80AB] cursor-pointer"
                              aria-label="Delete finding"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {f.asset && (
                          <div className="font-mono-tabular text-[11px] text-[#00B8D4]">{f.asset}</div>
                        )}
                        {f.evidence && <p className="text-[11px] text-[#E0E0E0]/80 whitespace-pre-wrap">{f.evidence}</p>}
                        {f.remediation && (
                          <p className="text-[11px] text-[#4ADE80]/90 whitespace-pre-wrap">
                            Fix: {f.remediation}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {reportPreview && (
                  <div className="rounded-lg border border-[#00B8D4]/40 bg-[var(--bg)] p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono-tabular text-[#00B8D4]">{reportPreview.filename}</span>
                      <button
                        type="button"
                        onClick={() => copyText(reportPreview.markdown, 'Markdown Report')}
                        className="text-[#E0E0E0] hover:text-[#00B8D4] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Markdown</span>
                      </button>
                    </div>
                    <div className="max-h-40 overflow-y-auto text-[11px] font-mono-tabular text-[#E0E0E0]/80 whitespace-pre-wrap">
                      {reportPreview.markdown}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* SECTION 2A: REVENUE & RECURRING BILLING */}
      {section === 'revenue' && (
        <RevenueAndBillingPanel
          token={token}
          readiness={readiness}
          invoices={opsInvoices}
          subscriptions={opsSubscriptions}
          engagements={engagements}
          onRefresh={async () => {
            await loadBusinessOps();
            notifyWorkspaceUpdated('business');
          }}
          onError={(msg) => setError(msg)}
          onNotice={(msg) => setNotice(msg)}
        />
      )}

      {/* SECTION 2B: CONTRACTS & SHA-256 E-SIGNATURE */}
      {section === 'contracts' && (
        <ContractsAndESignPanel
          token={token}
          readiness={readiness}
          contracts={opsContracts}
          engagements={engagements}
          onRefresh={async () => {
            await loadBusinessOps();
            notifyWorkspaceUpdated('business');
          }}
          onError={(msg) => setError(msg)}
          onNotice={(msg) => setNotice(msg)}
        />
      )}

      {/* SECTION 2C: EXTERNAL COMMUNICATIONS & BACKGROUND SCHEDULER */}
      {section === 'comms' && (
        <CommsAndSchedulerPanel
          token={token}
          readiness={readiness}
          commLogs={opsCommLogs}
          jobs={opsJobs}
          runs={opsJobRuns}
          agents={opsAgents}
          workflows={opsWorkflows}
          onRefresh={async () => {
            await loadBusinessOps();
            notifyWorkspaceUpdated('business');
          }}
          onError={(msg) => setError(msg)}
          onNotice={(msg) => setNotice(msg)}
        />
      )}

      {/* SECTION 2C-2: ARTEX AI TELEPHONY AGENT (TWILIO + MODULAR VOICE) */}
      {section === 'telephony' && (
        <TelephonyPanel
          token={token}
          onNotice={(msg) => setNotice(msg)}
          onError={(msg) => setError(msg)}
          onOpenCommsSettings={() => setSection('comms')}
        />
      )}

      {/* SECTION 2D: SAAS REVENUE MODEL, UNIT ECONOMICS & GTM EXECUTION */}
      {section === 'model' && (
        <RevenueModelPanel
          token={token}
          readiness={readiness}
          invoices={opsInvoices}
          subscriptions={opsSubscriptions}
          ghlConfigured={Boolean(ghlConfig?.configured)}
          onRefreshOps={async () => {
            await loadBusinessOps();
            notifyWorkspaceUpdated('business');
          }}
          onRefreshEngagements={async () => {
            await loadEngagements();
            notifyWorkspaceUpdated('business');
          }}
          onNavigateSection={(sec) => setSection(sec)}
          onError={(msg) => setError(msg)}
          onNotice={(msg) => setNotice(msg)}
        />
      )}

      {/* SECTION 3: LOCAL OLLAMA CONNECTOR (127.0.0.1:11435) */}
      {section === 'ollama' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-[#E0E0E0]">Local Ollama Connector Bridge</h2>
                <p className="text-[11px] font-mono-tabular text-[#B39DDB]">
                  Bridge: http://127.0.0.1:11435 → Ollama: http://127.0.0.1:11434 · Offline Only
                </p>
              </div>
              <button
                type="button"
                onClick={() => void checkOllamaBridge()}
                disabled={testingOllama}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#00B8D4]/40 bg-[#00B8D4]/10 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
              >
                {testingOllama ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                <span>Test Bridge Auth</span>
              </button>
            </div>

            <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-3.5 space-y-2 text-xs">
              <div className="font-semibold text-[#E0E0E0]">1. Download & Run Local Bridge (Node.js 20+)</div>
              <p className="text-[11px] text-[#B39DDB]">
                Uses already-installed local models (<code className="text-[#00B8D4]">qwen2.5:0.5b</code>, <code className="text-[#00B8D4]">llama3.2:3b</code>, etc.) immediately or downloads <code className="text-[#00B8D4]">qwen2.5:0.5b</code> if none are installed, keeps it loaded (<code className="text-[#00B8D4]">keep_alive: -1</code>), generates a private token in <code className="text-[#E0E0E0]">~/.artex-ollama/access.token</code>, and never falls back to a cloud model.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={downloadOllamaBridgeScript}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download artex-ollama-bridge.mjs</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyText('node artex-ollama-bridge.mjs', 'run command')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 bg-[var(--surface)] text-xs font-mono-tabular text-[#E0E0E0] hover:border-[#00B8D4] cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>node artex-ollama-bridge.mjs</span>
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#E0E0E0]">2. Enter Private Local Access Token</span>
                <span className="text-[11px] font-mono-tabular text-[#B39DDB]">
                  {serverHasBridgeToken ? `Server saved (${serverBridgeTokenPreview})` : 'Not saved on server'}
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  dir="ltr"
                  value={ollamaTokenInput}
                  onChange={(e) => setOllamaTokenInput(e.target.value)}
                  placeholder={
                    serverHasBridgeToken
                      ? `Token stored securely (${serverBridgeTokenPreview}) — paste to update`
                      : 'Paste 64-char hex token from ~/.artex-ollama/access.token'
                  }
                  className="flex-1 px-3 py-2 rounded-lg bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
                />
                <button
                  type="button"
                  disabled={testingOllama}
                  onClick={async () => {
                    const clean = ollamaTokenInput.trim();
                    if (!clean) {
                      setError('Paste your bridge access token first.');
                      return;
                    }
                    setError(null);
                    ARTEXLocalOllama.setToken(clean);
                    try {
                      const saved = await apiRequest<{
                        hasBridgeToken?: boolean;
                        bridgeTokenPreview?: string;
                      }>('/providers/ollama/config', token, {
                        method: 'PUT',
                        body: JSON.stringify({
                          baseUrl: directEndpointInput.trim(),
                          model: directModelSelect.trim() || ARTEXLocalOllama.getPreferredModel(),
                          bridgeToken: clean,
                        }),
                      });
                      setServerHasBridgeToken(Boolean(saved?.hasBridgeToken));
                      setServerBridgeTokenPreview(saved?.bridgeTokenPreview || '');
                      setNotice('Saved bridge token securely and verified connection.');
                      notifyWorkspaceUpdated('admin');
                    } catch (err) {
                      setError((err as Error).message);
                    }
                    await checkOllamaBridge(clean);
                  }}
                  className="px-3.5 py-2 rounded-lg border border-[#00B8D4] bg-[#00B8D4]/15 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer disabled:opacity-50"
                >
                  Save &amp; Verify Token
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#E0E0E0]/85 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={bridgeEnabled}
                  onChange={(e) => {
                    setBridgeEnabled(e.target.checked);
                    setLocalOllamaBridgeEnabled(e.target.checked);
                  }}
                  className="accent-[#00B8D4]"
                />
                <span>
                  Prefer Browser-Local Bridge / Localhost (11435 / 11434) when reachable
                </span>
              </label>
            </div>
          </div>

          <div className="lg:col-span-6 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-sm font-semibold text-[#E0E0E0]">Local Runtime Diagnostics (5-Stage Verification)</h2>
              <span
                className={`text-xs font-mono-tabular font-semibold ${
                  ollamaHealth.configured
                    ? 'text-[#4ADE80]'
                    : ollamaHealth.reachable
                      ? 'text-[#FDE047]'
                      : 'text-[#FF80AB]'
                }`}
              >
                {ollamaHealth.configured
                  ? 'Configured · Bridge & Model Ready'
                  : ollamaHealth.reachable
                    ? 'Bridge Reachable · Check Steps'
                    : 'Bridge Not Reachable'}
              </span>
            </div>

            {ollamaHealth.steps && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[11px]">
                {[
                  { k: 'tokenSaved', label: 'Token Saved', ok: ollamaHealth.steps.tokenSaved },
                  { k: 'bridgeReachable', label: 'Bridge Online', ok: ollamaHealth.steps.bridgeReachable },
                  { k: 'authenticationSuccessful', label: 'Auth Passed', ok: ollamaHealth.steps.authenticationSuccessful },
                  { k: 'ollamaReachable', label: 'Ollama Online', ok: ollamaHealth.steps.ollamaReachable },
                  { k: 'qwenInstalled', label: 'qwen2.5:0.5b', ok: ollamaHealth.steps.qwenInstalled },
                ].map((s) => (
                  <div
                    key={s.k}
                    className={`rounded-lg border px-2 py-1.5 ${
                      s.ok
                        ? 'border-[#4ADE80]/40 bg-[#4ADE80]/10 text-[#4ADE80]'
                        : 'border-white/10 bg-[var(--bg)] text-[#E0E0E0]/60'
                    }`}
                  >
                    <div className="font-mono-tabular font-semibold">{s.ok ? 'PASS' : 'FAIL'}</div>
                    <div className="truncate">{s.label}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-3">
                <div className="text-[#B39DDB]">Active Model</div>
                <div className="font-mono-tabular font-semibold text-[#E0E0E0] mt-0.5">
                  {ollamaHealth.defaultModel}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-3">
                <div className="text-[#B39DDB]">Installed Models</div>
                <div className="font-mono-tabular text-[#00B8D4] mt-0.5 truncate">
                  {ollamaHealth.models.length > 0 ? ollamaHealth.models.join(', ') : 'Save token & check bridge'}
                </div>
              </div>
            </div>

            {ollamaHealth.error && (
              <div className="rounded-lg border border-[#8A003C] bg-[#8A003C]/15 p-3 text-xs text-[#FF80AB]">
                {ollamaHealth.error}
              </div>
            )}

            <form onSubmit={handleRunOllamaTestPrompt} className="space-y-2.5 border-t border-white/10 pt-4">
              <label className="block text-xs text-[#B39DDB]">Offline Inference Test (Zero Cloud Fallback)</label>
              <textarea
                rows={2}
                value={ollamaTestPrompt}
                onChange={(e) => setOllamaTestPrompt(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
              />
              <button
                type="submit"
                disabled={runningOllamaPrompt}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
              >
                {runningOllamaPrompt ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Run Local Bridge Chat</span>
              </button>
              {ollamaTestReply && (
                <div className="rounded-lg border border-[#00B8D4]/30 bg-[var(--bg)] p-3 text-xs text-[#E0E0E0] whitespace-pre-wrap">
                  {ollamaTestReply}
                </div>
              )}
            </form>
          </div>

          {/* Direct Local & Remote Ollama Provider (/api/v1/providers/ollama) */}
          <div className="lg:col-span-12 bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-[#E0E0E0]">
                  Ollama Endpoint &amp; Model Configuration ({directOllama?.model || directModelSelect || 'qwen2.5:0.5b'})
                </h2>
                <p className="text-[11px] font-mono-tabular text-[#B39DDB]">
                  Endpoint: {directOllama?.baseUrl || 'http://127.0.0.1:11434'} · Mode: {directOllama?.source === 'browser-direct' ? 'Browser Direct Localhost' : 'Server / Tunnel'} · No API key required
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void checkDirectOllama()}
                  disabled={checkingDirectOllama}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#00B8D4]/40 bg-[#00B8D4]/10 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                >
                  {checkingDirectOllama ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span>Check Live Status</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handlePullDirectOllama()}
                  disabled={pullingDirectOllama}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-2)] text-white text-xs font-medium hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
                >
                  {pullingDirectOllama ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  <span>Pull {directModelSelect || directOllama?.model || 'qwen2.5:0.5b'}</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveOllamaConfig} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end rounded-lg border border-white/10 bg-[var(--bg)] p-3.5 text-xs">
              <div className="md:col-span-4">
                <label className="block text-[11px] text-[#B39DDB] mb-1">Default Ollama Model (Quinn / Llama)</label>
                <select
                  value={directModelSelect}
                  onChange={(e) => setDirectModelSelect(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--surface)] border border-white/15 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
                >
                  <option value="qwen2.5:0.5b">qwen2.5:0.5b (Quinn · Ultra-fast Local)</option>
                  <option value="llama3.2:3b">llama3.2:3b (Llama 3.2 · Balanced)</option>
                  {directOllama?.models
                    ?.filter((m) => m !== 'qwen2.5:0.5b' && m !== 'llama3.2:3b')
                    .map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                </select>
              </div>
              <div className="md:col-span-6">
                <label className="block text-[11px] text-[#B39DDB] mb-1">
                  Server / Tunnel Ollama URL (for Agents, Workflows &amp; Cloud Run)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={directEndpointInput}
                  onChange={(e) => setDirectEndpointInput(e.target.value)}
                  placeholder="https://your-ollama-tunnel.example.com (leave blank for 127.0.0.1:11434)"
                  className="w-full px-3 py-2 rounded-lg bg-[var(--surface)] border border-white/15 text-xs font-mono-tabular text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={savingOllamaConfig}
                  className="w-full px-3 py-2 rounded-lg border border-[#00B8D4] bg-[#00B8D4]/15 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer"
                >
                  {savingOllamaConfig ? 'Saving...' : 'Save Endpoint'}
                </button>
              </div>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-3">
                <div className="text-[#B39DDB]">Connection</div>
                <div className={`font-mono-tabular font-semibold mt-0.5 ${directOllama?.connected ? 'text-[#4ADE80]' : 'text-[#FF80AB]'}`}>
                  {directOllama?.connected ? (directOllama.source === 'browser-direct' ? 'Connected (Browser)' : 'Connected') : 'Unreachable'}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-3">
                <div className="text-[#B39DDB]">Target Model</div>
                <div className="font-mono-tabular font-semibold text-[#E0E0E0] mt-0.5">
                  {directOllama?.model || directModelSelect || 'qwen2.5:0.5b'}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-3">
                <div className="text-[#B39DDB]">Readiness</div>
                <div className={`font-mono-tabular font-semibold mt-0.5 ${directOllama?.ready ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}`}>
                  {directOllama?.ready ? 'Ready' : directOllama?.connected ? 'Pull Model Needed' : 'Offline'}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-[var(--bg)] p-3">
                <div className="text-[#B39DDB]">Detected Models</div>
                <div className="font-mono-tabular text-[#00B8D4] mt-0.5 truncate">
                  {directOllama?.models && directOllama.models.length > 0
                    ? directOllama.models.join(', ')
                    : 'None detected'}
                </div>
              </div>
            </div>

            <form onSubmit={handleRunDirectOllamaChat} className="space-y-2.5 border-t border-white/10 pt-4">
              <label className="block text-xs text-[#B39DDB]">
                Direct Ollama Chat Test ({directOllama?.source === 'browser-direct' ? 'Browser Localhost 127.0.0.1:11434' : '/api/v1/providers/ollama/chat'})
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={directChatPrompt}
                  onChange={(e) => setDirectChatPrompt(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
                />
                <button
                  type="submit"
                  disabled={runningDirectChat}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-[#00B8D4] bg-[#00B8D4]/15 text-xs font-medium text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {runningDirectChat ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Run Direct Ollama Chat</span>
                </button>
              </div>
              {directChatReply && (
                <div className="rounded-lg border border-[#00B8D4]/30 bg-[var(--bg)] p-3 text-xs text-[#E0E0E0] whitespace-pre-wrap">
                  {directChatReply}
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* SECTION 4: 36-ENDPOINT GHL CHECKLIST & 5-PILLAR BUSINESS ECOSYSTEM */}
      {section === 'checklist' && (
        <div className="space-y-6">
          <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-[#E0E0E0]">
                  36-Endpoint GoHighLevel API v2 Integration Checklist
                </h2>
                <p className="text-xs text-[#B39DDB]">
                  Track endpoint rollout across all 6 GHL functional areas ({checklistDoneCount} / {GHL_CORE_CHECKLIST.length} reviewed).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from(new Set(GHL_CORE_CHECKLIST.map((c) => c.group))).map((group) => {
                const items = GHL_CORE_CHECKLIST.filter((c) => c.group === group);
                return (
                  <div key={group} className="rounded-lg border border-white/10 bg-[var(--bg)] p-3.5 space-y-2">
                    <div className="text-xs font-semibold text-[#00B8D4] border-b border-white/10 pb-1.5">
                      {group} ({items.length})
                    </div>
                    <div className="space-y-1.5">
                      {items.map((item) => {
                        const checked = Boolean(ghlConfig?.checklist?.[item.key]?.checked);
                        return (
                          <label
                            key={item.key}
                            className="flex items-start justify-between gap-2 text-xs cursor-pointer hover:bg-white/[0.03] p-1 rounded"
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => void handleToggleChecklist(item.key, e.target.checked)}
                                className="mt-0.5 accent-[#00B8D4]"
                              />
                              <div className="min-w-0">
                                <div className="text-[#E0E0E0] font-medium flex items-center gap-1.5">
                                  <span>{item.label}</span>
                                  {checked && <Check className="w-3 h-3 text-[#4ADE80]" />}
                                </div>
                                <div className="text-[10px] font-mono-tabular text-[#E0E0E0]/55 truncate">
                                  {item.apiPath}
                                </div>
                              </div>
                            </div>
                            {item.liveSupported && (
                              <span className="shrink-0 text-[10px] font-mono-tabular text-[#4ADE80]">
                                Live
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-[var(--surface)] border border-white/10 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-[#E0E0E0]">
                  Complete ARTEX AI Business Environment (5 Pillars · {BUSINESS_ENVIRONMENT_CAPABILITIES.length} Modules)
                </h2>
                <p className="text-xs text-[#B39DDB]">
                  GoHighLevel handles acquisition &amp; CRM; ARTEX handles cybersecurity delivery, AI orchestration &amp; protected vaults.
                </p>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#B39DDB] absolute start-2.5 top-2.5" />
                <input
                  type="text"
                  value={ecosystemSearch}
                  onChange={(e) => setEcosystemSearch(e.target.value)}
                  placeholder="Filter modules..."
                  className="ps-8 pe-3 py-1.5 rounded-lg bg-[var(--bg)] border border-white/15 text-xs text-[#E0E0E0] focus:outline-none focus:border-[#00B8D4]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Array.from(new Set(BUSINESS_ENVIRONMENT_CAPABILITIES.map((c) => c.pillar))).map((pillar) => {
                const q = ecosystemSearch.trim().toLowerCase();
                const items = BUSINESS_ENVIRONMENT_CAPABILITIES.filter(
                  (c) =>
                    c.pillar === pillar &&
                    (!q ||
                      c.name.toLowerCase().includes(q) ||
                      c.purpose.toLowerCase().includes(q) ||
                      c.source.toLowerCase().includes(q))
                );
                if (items.length === 0) return null;
                return (
                  <div key={pillar} className="rounded-lg border border-white/10 bg-[var(--bg)] p-4 space-y-2.5">
                    <div className="text-xs font-semibold text-[#00B8D4] border-b border-white/10 pb-1.5">
                      {pillar}
                    </div>
                    <div className="space-y-2">
                      {items.map((cap) => (
                        <div key={cap.id} className="flex items-start justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="font-medium text-[#E0E0E0]">{cap.name}</div>
                            <div className="text-[11px] text-[#E0E0E0]/65">{cap.purpose}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] font-mono-tabular text-[#B39DDB]">
                              {cap.source}
                            </span>
                            {cap.artexTarget && (
                              <button
                                type="button"
                                onClick={() => onNavigateTab(cap.artexTarget!)}
                                className="px-2 py-0.5 rounded border border-[#00B8D4]/40 text-[10px] text-[#00B8D4] hover:bg-[#00B8D4] hover:text-[#141417] cursor-pointer"
                              >
                                Open
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
