import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { apiRequest } from './api';
import {
  auth,
  db,
  FIREBASE_CONSOLE_UPGRADE_URL,
  handleFirestoreError,
  isQuotaExceededError,
  OperationType,
} from './firebase';

export interface WorkspaceBackupAgent {
  id: string;
  name: string;
  role: string;
  provider: string;
  model: string;
  pluginIds: string[];
  enabled: boolean;
  createdAt: string;
}

export interface WorkspaceBackupMemory {
  id: string;
  scope: 'private' | 'shared';
  content: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface WorkspaceBackupWorkflowStep {
  type: 'agent_task';
  agentId: string;
  title: string;
  description: string;
}

export interface WorkspaceBackupWorkflow {
  id: string;
  name: string;
  steps: WorkspaceBackupWorkflowStep[];
  enabled: boolean;
  createdAt: string;
}

export interface WorkspaceBackupTask {
  id: string;
  agentId: string;
  title: string;
  description: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  result: string;
  error: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceBackupMessage {
  id: string;
  conversationId: string;
  role: string;
  content: string;
  provider: string;
  model: string;
  createdAt: string;
}

export interface WorkspaceBackupConversation {
  id: string;
  title: string;
  createdAt: string;
  messages: WorkspaceBackupMessage[];
}

export interface WorkspaceBackupDocument {
  id: string;
  conversationId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  textContent: string;
  base64Data?: string;
  createdAt: string;
}

export interface NativeHubBackupBundle {
  organizations: Array<Record<string, unknown>>;
  contacts: Array<Record<string, unknown>>;
  pipelines: Array<Record<string, unknown>>;
  deals: Array<Record<string, unknown>>;
  products: Array<Record<string, unknown>>;
  invoices: Array<Record<string, unknown>>;
  recurringPlans: Array<Record<string, unknown>>;
  contracts: Array<Record<string, unknown>>;
  engagements: Array<Record<string, unknown>>;
  findings: Array<Record<string, unknown>>;
  communications: Array<Record<string, unknown>>;
  schedulerJobs: Array<Record<string, unknown>>;
  integrationSettings: Array<Record<string, unknown>>;
}

export interface WorkspaceBackupBundle {
  version: 1;
  exportedAt: string;
  organization: {
    name: string;
    plan: string;
    brandVoice: string;
  };
  agents: WorkspaceBackupAgent[];
  memories: WorkspaceBackupMemory[];
  workflows: WorkspaceBackupWorkflow[];
  tasks: WorkspaceBackupTask[];
  conversations: WorkspaceBackupConversation[];
  documents: WorkspaceBackupDocument[];
  engagements?: Array<Record<string, unknown>>;
  findings?: Array<Record<string, unknown>>;
  invoices?: Array<Record<string, unknown>>;
  subscriptions?: Array<Record<string, unknown>>;
  contracts?: Array<Record<string, unknown>>;
  scheduledJobs?: Array<Record<string, unknown>>;
  revenueModel?: Record<string, unknown>;
  nativeHub?: NativeHubBackupBundle;
}

type BusinessRecordType =
  | 'engagement'
  | 'finding'
  | 'invoice'
  | 'subscription'
  | 'contract'
  | 'scheduled_job'
  | 'revenue_model'
  | 'bh_organization'
  | 'bh_contact'
  | 'bh_pipeline'
  | 'bh_deal'
  | 'bh_product'
  | 'bh_invoice'
  | 'bh_recurring'
  | 'bh_contract'
  | 'bh_engagement'
  | 'bh_finding'
  | 'bh_comm'
  | 'bh_job'
  | 'bh_integration';

interface NormalizedBusinessRecord {
  docId: string;
  recordType: BusinessRecordType;
  title: string;
  status: string;
  payload: Record<string, unknown>;
  originalCreatedAt: string;
  originalUpdatedAt: string;
}

const VALID_PLANS = new Set([
  'free',
  'core-essential',
  'core-integrations',
  'core-enterprise',
  'api-only',
  'white-label',
]);
const VALID_PROVIDERS = new Set(['gemini', 'openai', 'anthropic', 'ollama']);
const VALID_STATUSES = new Set(['queued', 'running', 'completed', 'failed']);
const VALID_ROLES = new Set(['user', 'assistant', 'system']);

const LOCAL_MIRROR_PREFIX = 'artex_workspace_mirror_v1:';
const LOCAL_DELETED_PREFIX = 'artex_workspace_deleted_v1:';

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
const utf8Decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: false }) : null;

function emptyNativeHub(): NativeHubBackupBundle {
  return {
    organizations: [],
    contacts: [],
    pipelines: [],
    deals: [],
    products: [],
    invoices: [],
    recurringPlans: [],
    contracts: [],
    engagements: [],
    findings: [],
    communications: [],
    schedulerJobs: [],
    integrationSettings: [],
  };
}

function safeId(raw: string): string {
  return (
    String(raw || 'item')
      .replace(/[^a-zA-Z0-9_\-]/g, '_')
      .slice(0, 128) || 'item'
  );
}

function clampStr(raw: unknown, maxBytes: number, fallback = ''): string {
  const s = typeof raw === 'string' ? raw : raw == null ? fallback : String(raw);
  if (maxBytes <= 0 || !s) return '';
  if (!utf8Encoder || !utf8Decoder) {
    return s.slice(0, maxBytes);
  }
  const encoded = utf8Encoder.encode(s);
  if (encoded.byteLength <= maxBytes) return s;
  return utf8Decoder.decode(encoded.subarray(0, maxBytes)).replace(/\uFFFD+$/g, '');
}

function clampMetadataMap(raw: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 25);
  for (const [k, v] of entries) {
    const key = clampStr(k, 64).trim();
    if (!key) continue;
    if (typeof v === 'string') out[key] = clampStr(v, 500);
    else if (typeof v === 'number' && Number.isFinite(v)) out[key] = v;
    else if (typeof v === 'boolean') out[key] = v;
    else out[key] = clampStr(JSON.stringify(v), 500);
  }
  return out;
}

function sanitizeFirestoreValue(val: unknown, depth = 0): unknown {
  if (val === null) return null;
  if (val === undefined) return null;
  if (typeof val === 'string') return val.slice(0, 60_000);
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'boolean') return val;
  if (depth >= 5) return clampStr(JSON.stringify(val), 4000);
  if (Array.isArray(val)) {
    return val
      .slice(0, 60)
      .map((item) => sanitizeFirestoreValue(item, depth + 1))
      .filter((item) => item !== undefined);
  }
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>).slice(0, 42)) {
      if (!k || v === undefined) continue;
      out[k.slice(0, 80)] = sanitizeFirestoreValue(v, depth + 1);
    }
    return out;
  }
  return String(val);
}

function sanitizePayloadMap(raw: Record<string, unknown>): Record<string, unknown> {
  const clean = sanitizeFirestoreValue(raw, 0);
  if (clean && typeof clean === 'object' && !Array.isArray(clean)) {
    return clean as Record<string, unknown>;
  }
  return {};
}

function stableHash(value: unknown): string {
  return JSON.stringify(value);
}

export function countBusinessRecordsInBundle(bundle: WorkspaceBackupBundle | null | undefined): number {
  if (!bundle) return 0;
  const nh = bundle.nativeHub;
  const nativeCount = nh
    ? (nh.organizations?.length || 0) +
      (nh.contacts?.length || 0) +
      (nh.pipelines?.length || 0) +
      (nh.deals?.length || 0) +
      (nh.products?.length || 0) +
      (nh.invoices?.length || 0) +
      (nh.recurringPlans?.length || 0) +
      (nh.contracts?.length || 0) +
      (nh.engagements?.length || 0) +
      (nh.findings?.length || 0) +
      (nh.communications?.length || 0) +
      (nh.schedulerJobs?.length || 0) +
      (nh.integrationSettings?.length || 0)
    : 0;

  return (
    (bundle.engagements?.length || 0) +
    (bundle.findings?.length || 0) +
    (bundle.invoices?.length || 0) +
    (bundle.subscriptions?.length || 0) +
    (bundle.contracts?.length || 0) +
    (bundle.scheduledJobs?.length || 0) +
    (bundle.revenueModel ? 1 : 0) +
    nativeCount
  );
}

function flattenBusinessRecordsFromBundle(
  bundle: WorkspaceBackupBundle,
  fallbackIso: string
): NormalizedBusinessRecord[] {
  const records: NormalizedBusinessRecord[] = [];
  const pushItem = (
    prefix: string,
    recordType: BusinessRecordType,
    rawItem: Record<string, unknown>,
    rawId: unknown,
    rawTitle: unknown,
    rawStatus: unknown,
    rawCreatedAt: unknown,
    rawUpdatedAt: unknown
  ) => {
    const idPart = safeId(String(rawId || records.length + 1));
    const docId = safeId(`${prefix}_${idPart}`);
    const createdAt = clampStr(rawCreatedAt, 64, fallbackIso) || fallbackIso;
    const updatedAt = clampStr(rawUpdatedAt, 64, createdAt) || createdAt;
    records.push({
      docId,
      recordType,
      title: clampStr(rawTitle, 240, prefix),
      status: clampStr(rawStatus, 64, 'active'),
      payload: sanitizePayloadMap(rawItem),
      originalCreatedAt: createdAt,
      originalUpdatedAt: updatedAt,
    });
  };

  for (const item of bundle.engagements || []) {
    pushItem('eng', 'engagement', item, item.id, item.clientName || item.scope, item.status, item.createdAt, item.updatedAt);
  }
  for (const item of bundle.findings || []) {
    pushItem('fnd', 'finding', item, item.id, item.title, item.status, item.createdAt, item.updatedAt);
  }
  for (const item of bundle.invoices || []) {
    pushItem('inv', 'invoice', item, item.id, item.title || item.clientName, item.status, item.createdAt, item.updatedAt);
  }
  for (const item of bundle.subscriptions || []) {
    pushItem('sub', 'subscription', item, item.id, item.planName || item.clientName, item.status, item.createdAt, item.updatedAt);
  }
  for (const item of bundle.contracts || []) {
    pushItem('ctr', 'contract', item, item.id, item.title, item.status, item.createdAt, item.updatedAt);
  }
  for (const item of bundle.scheduledJobs || []) {
    pushItem('job', 'scheduled_job', item, item.id, item.name, item.lastStatus || 'scheduled', item.createdAt, item.updatedAt);
  }
  if (bundle.revenueModel && typeof bundle.revenueModel === 'object') {
    pushItem(
      'rev',
      'revenue_model',
      bundle.revenueModel,
      'model_default',
      'Revenue Model',
      'active',
      fallbackIso,
      fallbackIso
    );
  }

  const nh = bundle.nativeHub;
  if (nh) {
    for (const item of nh.organizations || []) {
      pushItem('bh_org', 'bh_organization', item, item.id, item.name, 'active', item.created_at, item.updated_at);
    }
    for (const item of nh.contacts || []) {
      const fullName = [item.first_name, item.last_name].filter(Boolean).join(' ') || item.email || item.company;
      pushItem('bh_cnt', 'bh_contact', item, item.id, fullName, item.status, item.created_at, item.updated_at);
    }
    for (const item of nh.pipelines || []) {
      pushItem('bh_pip', 'bh_pipeline', item, item.id, item.name, item.is_default ? 'default' : 'active', item.created_at, item.created_at);
    }
    for (const item of nh.deals || []) {
      pushItem('bh_deal', 'bh_deal', item, item.id, item.name, item.status, item.created_at, item.updated_at);
    }
    for (const item of nh.products || []) {
      pushItem('bh_prod', 'bh_product', item, item.id, item.name, item.active === false ? 'inactive' : 'active', item.created_at, item.created_at);
    }
    for (const item of nh.invoices || []) {
      pushItem('bh_inv', 'bh_invoice', item, item.id, item.invoice_number, item.status, item.created_at, item.updated_at);
    }
    for (const item of nh.recurringPlans || []) {
      pushItem('bh_rec', 'bh_recurring', item, item.id, item.name, item.status, item.created_at, item.created_at);
    }
    for (const item of nh.contracts || []) {
      pushItem('bh_ctr', 'bh_contract', item, item.id, item.title, item.status, item.created_at, item.completed_at || item.created_at);
    }
    for (const item of nh.engagements || []) {
      pushItem('bh_eng', 'bh_engagement', item, item.id, item.title, item.status, item.created_at, item.completed_at || item.created_at);
    }
    for (const item of nh.findings || []) {
      pushItem('bh_fnd', 'bh_finding', item, item.id, item.title, item.status, item.created_at, item.updated_at);
    }
    for (const item of nh.communications || []) {
      pushItem('bh_comm', 'bh_comm', item, item.id, item.subject || item.channel, item.status, item.created_at, item.created_at);
    }
    for (const item of nh.schedulerJobs || []) {
      pushItem('bh_job', 'bh_job', item, item.id, item.name, item.enabled ? 'enabled' : 'disabled', item.created_at, item.last_run_at || item.created_at);
    }
    for (const item of nh.integrationSettings || []) {
      pushItem('bh_int', 'bh_integration', item, item.provider || item.id, item.provider, item.enabled ? 'enabled' : 'optional', item.updated_at, item.updated_at);
    }
  }

  return records.slice(0, 380);
}

interface UidSyncState {
  hydrated: boolean;
  existingPaths: Set<string>;
  hashes: Map<string, string>;
  remoteTaskStatus: Map<string, string>;
  knownIds: {
    agents: Set<string>;
    memories: Set<string>;
    workflows: Set<string>;
    tasks: Set<string>;
    conversations: Set<string>;
    documents: Set<string>;
    businessRecords: Set<string>;
  };
}

const syncRegistry = new Map<string, UidSyncState>();

function getUidState(uid: string): UidSyncState {
  let state = syncRegistry.get(uid);
  if (!state) {
    state = {
      hydrated: false,
      existingPaths: new Set<string>(),
      hashes: new Map<string, string>(),
      remoteTaskStatus: new Map<string, string>(),
      knownIds: {
        agents: new Set(),
        memories: new Set(),
        workflows: new Set(),
        tasks: new Set(),
        conversations: new Set(),
        documents: new Set(),
        businessRecords: new Set(),
      },
    };
    syncRegistry.set(uid, state);
  }
  return state;
}

export function resetCloudSyncCache(uid?: string) {
  if (uid) {
    syncRegistry.delete(uid);
  } else {
    syncRegistry.clear();
  }
}

type MirrorDeleteCategory = 'conversations' | 'documents' | 'agents' | 'memories' | 'workflows' | 'tasks';

interface LocalDeletedIdsMap {
  conversations: string[];
  documents: string[];
  agents: string[];
  memories: string[];
  workflows: string[];
  tasks: string[];
}

function loadLocalDeletedMap(userId: string): LocalDeletedIdsMap {
  const empty: LocalDeletedIdsMap = {
    conversations: [],
    documents: [],
    agents: [],
    memories: [],
    workflows: [],
    tasks: [],
  };
  if (typeof window === 'undefined' || !userId) return empty;
  try {
    const raw = window.localStorage.getItem(`${LOCAL_DELETED_PREFIX}${userId}`);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<LocalDeletedIdsMap>;
    return {
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
      documents: Array.isArray(parsed.documents) ? parsed.documents : [],
      agents: Array.isArray(parsed.agents) ? parsed.agents : [],
      memories: Array.isArray(parsed.memories) ? parsed.memories : [],
      workflows: Array.isArray(parsed.workflows) ? parsed.workflows : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
    };
  } catch {
    return empty;
  }
}

export function markLocalMirrorDeleted(
  userId: string | null | undefined,
  category: MirrorDeleteCategory,
  id: string
) {
  if (typeof window === 'undefined' || !userId || !id) return;
  try {
    const deleted = loadLocalDeletedMap(userId);
    const next = new Set(deleted[category]);
    next.add(id);
    deleted[category] = Array.from(next).slice(-300);
    window.localStorage.setItem(`${LOCAL_DELETED_PREFIX}${userId}`, JSON.stringify(deleted));

    const mirror = loadLocalBackupMirror(userId);
    if (mirror) {
      if (category === 'conversations') {
        mirror.conversations = mirror.conversations.filter((c) => c.id !== id);
      } else if (category === 'documents') {
        mirror.documents = mirror.documents.filter((d) => d.id !== id);
      } else if (category === 'agents') {
        mirror.agents = mirror.agents.filter((a) => a.id !== id);
      } else if (category === 'memories') {
        mirror.memories = mirror.memories.filter((m) => m.id !== id);
      } else if (category === 'workflows') {
        mirror.workflows = mirror.workflows.filter((w) => w.id !== id);
      } else if (category === 'tasks') {
        mirror.tasks = mirror.tasks.filter((t) => t.id !== id);
      }
      saveLocalBackupMirror(userId, mirror);
    }
  } catch {
    // Ignore storage errors
  }
}

export function saveLocalBackupMirror(userId: string, bundle: WorkspaceBackupBundle) {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const trimmedDocs = bundle.documents.map((d) => ({
      ...d,
      textContent: clampStr(d.textContent, 80_000),
      base64Data: d.base64Data && d.base64Data.length <= 120_000 ? d.base64Data : '',
    }));
    const compact: WorkspaceBackupBundle = {
      ...bundle,
      documents: trimmedDocs,
    };
    let serialized = JSON.stringify(compact);
    if (serialized.length >= 3_800_000) {
      compact.documents = trimmedDocs.map((d) => ({
        ...d,
        textContent: clampStr(d.textContent, 20_000),
        base64Data: '',
      }));
      serialized = JSON.stringify(compact);
    }
    if (serialized.length < 4_200_000) {
      window.localStorage.setItem(`${LOCAL_MIRROR_PREFIX}${userId}`, serialized);
    }
  } catch {
    // Ignore localStorage quota limits
  }
}

export function loadLocalBackupMirror(userId: string): WorkspaceBackupBundle | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    const raw = window.localStorage.getItem(`${LOCAL_MIRROR_PREFIX}${userId}`);
    if (!raw) return null;
    return JSON.parse(raw) as WorkspaceBackupBundle;
  } catch {
    return null;
  }
}

function buildMissingMirrorRestoreBundle(
  current: WorkspaceBackupBundle,
  mirror: WorkspaceBackupBundle,
  deleted: LocalDeletedIdsMap
): { bundle: WorkspaceBackupBundle; missingCount: number } {
  const deletedConvs = new Set(deleted.conversations);
  const deletedDocs = new Set(deleted.documents);
  const deletedAgents = new Set(deleted.agents);
  const deletedMemories = new Set(deleted.memories);
  const deletedWorkflows = new Set(deleted.workflows);
  const deletedTasks = new Set(deleted.tasks);

  const curAgentIds = new Set(current.agents.map((a) => a.id));
  const curMemIds = new Set(current.memories.map((m) => m.id));
  const curWfIds = new Set(current.workflows.map((w) => w.id));
  const curTaskIds = new Set(current.tasks.map((t) => t.id));
  const curConvMap = new Map(current.conversations.map((c) => [c.id, c]));
  const curDocIds = new Set(current.documents.map((d) => d.id));

  const missingAgents = (mirror.agents || []).filter((a) => !curAgentIds.has(a.id) && !deletedAgents.has(a.id));
  const missingMemories = (mirror.memories || []).filter((m) => !curMemIds.has(m.id) && !deletedMemories.has(m.id));
  const missingWorkflows = (mirror.workflows || []).filter((w) => !curWfIds.has(w.id) && !deletedWorkflows.has(w.id));
  const missingTasks = (mirror.tasks || []).filter((t) => !curTaskIds.has(t.id) && !deletedTasks.has(t.id));
  const missingDocs = (mirror.documents || []).filter((d) => !curDocIds.has(d.id) && !deletedDocs.has(d.id));

  const missingConvs: WorkspaceBackupConversation[] = [];
  for (const mc of mirror.conversations || []) {
    if (deletedConvs.has(mc.id)) continue;
    const existingConv = curConvMap.get(mc.id);
    if (!existingConv) {
      missingConvs.push(mc);
    } else {
      const existingMsgIds = new Set((existingConv.messages || []).map((m) => m.id));
      const missingMsgs = (mc.messages || []).filter((m) => !existingMsgIds.has(m.id));
      if (missingMsgs.length > 0) {
        missingConvs.push({ ...mc, messages: missingMsgs });
      }
    }
  }

  const filterMissingArr = (
    mirrorArr: Array<Record<string, unknown>> | undefined,
    curArr: Array<Record<string, unknown>> | undefined
  ) => {
    const curIds = new Set((curArr || []).map((item) => String(item.id || '')).filter(Boolean));
    return (mirrorArr || []).filter((item) => {
      const id = String(item.id || '');
      return id && !curIds.has(id);
    });
  };

  const missingEngagements = filterMissingArr(mirror.engagements, current.engagements);
  const missingFindings = filterMissingArr(mirror.findings, current.findings);
  const missingInvoices = filterMissingArr(mirror.invoices, current.invoices);
  const missingSubscriptions = filterMissingArr(mirror.subscriptions, current.subscriptions);
  const missingContracts = filterMissingArr(mirror.contracts, current.contracts);
  const missingJobs = filterMissingArr(mirror.scheduledJobs, current.scheduledJobs);

  const curNh = current.nativeHub || emptyNativeHub();
  const mirNh = mirror.nativeHub || emptyNativeHub();
  const missingNativeHub: NativeHubBackupBundle = {
    organizations: filterMissingArr(mirNh.organizations, curNh.organizations),
    contacts: filterMissingArr(mirNh.contacts, curNh.contacts),
    pipelines: filterMissingArr(mirNh.pipelines, curNh.pipelines),
    deals: filterMissingArr(mirNh.deals, curNh.deals),
    products: filterMissingArr(mirNh.products, curNh.products),
    invoices: filterMissingArr(mirNh.invoices, curNh.invoices),
    recurringPlans: filterMissingArr(mirNh.recurringPlans, curNh.recurringPlans),
    contracts: filterMissingArr(mirNh.contracts, curNh.contracts),
    engagements: filterMissingArr(mirNh.engagements, curNh.engagements),
    findings: filterMissingArr(mirNh.findings, curNh.findings),
    communications: filterMissingArr(mirNh.communications, curNh.communications),
    schedulerJobs: filterMissingArr(mirNh.schedulerJobs, curNh.schedulerJobs),
    integrationSettings: filterMissingArr(mirNh.integrationSettings, curNh.integrationSettings),
  };

  const missingNativeCount =
    missingNativeHub.organizations.length +
    missingNativeHub.contacts.length +
    missingNativeHub.pipelines.length +
    missingNativeHub.deals.length +
    missingNativeHub.products.length +
    missingNativeHub.invoices.length +
    missingNativeHub.recurringPlans.length +
    missingNativeHub.contracts.length +
    missingNativeHub.engagements.length +
    missingNativeHub.findings.length +
    missingNativeHub.communications.length +
    missingNativeHub.schedulerJobs.length +
    missingNativeHub.integrationSettings.length;

  const missingMsgCount = missingConvs.reduce((sum, c) => sum + (c.messages?.length || 0), 0);
  const missingCount =
    missingAgents.length +
    missingMemories.length +
    missingWorkflows.length +
    missingTasks.length +
    missingConvs.length +
    missingMsgCount +
    missingDocs.length +
    missingEngagements.length +
    missingFindings.length +
    missingInvoices.length +
    missingSubscriptions.length +
    missingContracts.length +
    missingJobs.length +
    missingNativeCount;

  return {
    missingCount,
    bundle: {
      version: 1,
      exportedAt: new Date().toISOString(),
      organization: mirror.organization || current.organization,
      agents: missingAgents,
      memories: missingMemories,
      workflows: missingWorkflows,
      tasks: missingTasks,
      conversations: missingConvs,
      documents: missingDocs,
      engagements: missingEngagements,
      findings: missingFindings,
      invoices: missingInvoices,
      subscriptions: missingSubscriptions,
      contracts: missingContracts,
      scheduledJobs: missingJobs,
      ...(mirror.revenueModel && !current.revenueModel ? { revenueModel: mirror.revenueModel } : {}),
      nativeHub: missingNativeHub,
    },
  };
}

export async function exportServerWorkspace(token: string): Promise<WorkspaceBackupBundle> {
  return apiRequest<WorkspaceBackupBundle>('/workspace/backup/export', token);
}

export async function restoreServerWorkspace(
  token: string,
  bundle: WorkspaceBackupBundle
): Promise<{
  restored: {
    agents: number;
    memories: number;
    workflows: number;
    tasks: number;
    conversations: number;
    messages: number;
    documents: number;
    engagements?: number;
    findings?: number;
    invoices?: number;
    subscriptions?: number;
    contracts?: number;
    scheduledJobs?: number;
    nativeHubRecords?: number;
  };
}> {
  return apiRequest('/workspace/backup/restore', token, {
    method: 'POST',
    body: JSON.stringify(bundle),
  });
}

async function ensureUserProfileDoc(
  uid: string,
  email: string,
  org: WorkspaceBackupBundle['organization'],
  lastSyncedAt: string,
  state: UidSyncState
) {
  const path = `users/${uid}`;
  const docRef = doc(db, 'users', uid);
  const profileCore = {
    ownerUid: uid,
    email: clampStr(email || 'user@example.com', 254) || 'user@example.com',
    orgName: clampStr(org.name || 'ARTEX Workspace', 120) || 'ARTEX Workspace',
    plan: VALID_PLANS.has(org.plan) ? org.plan : 'free',
    brandVoice: clampStr(org.brandVoice || '', 4000),
  };
  const hash = stableHash(profileCore);
  if (state.existingPaths.has(path) && state.hashes.get(path) === hash) {
    return;
  }

  try {
    const snap = state.existingPaths.has(path)
      ? { exists: () => true }
      : await getDoc(docRef);

    if (snap.exists()) {
      await updateDoc(docRef, {
        email: profileCore.email,
        orgName: profileCore.orgName,
        plan: profileCore.plan,
        brandVoice: profileCore.brandVoice,
        lastSyncedAt: clampStr(lastSyncedAt, 64),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        ...profileCore,
        lastSyncedAt: clampStr(lastSyncedAt, 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    state.existingPaths.add(path);
    state.hashes.set(path, hash);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function pullCloudWorkspaceBundle(
  uid: string,
  state: UidSyncState
): Promise<WorkspaceBackupBundle | null> {
  const rootPath = `users/${uid}`;
  let rootData: Record<string, unknown> | null = null;
  try {
    const rootSnap = await getDoc(doc(db, 'users', uid));
    if (!rootSnap.exists()) {
      return null;
    }
    state.existingPaths.add(rootPath);
    rootData = rootSnap.data() as Record<string, unknown>;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, rootPath);
  }

  const listOwned = async (sub: string, maxRows = 100) => {
    const subPath = `users/${uid}/${sub}`;
    try {
      const q = query(
        collection(db, 'users', uid, sub),
        where('ownerUid', '==', uid),
        limit(maxRows)
      );
      const snap = await getDocs(q);
      snap.docs.forEach((d) => {
        state.existingPaths.add(`${subPath}/${d.id}`);
      });
      return snap.docs.map((d) => d.data() as Record<string, unknown>);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, subPath);
    }
  };

  const [agentDocs, memoryDocs, workflowDocs, taskDocs, convDocs, docDocs, bizDocs] =
    await Promise.all([
      listOwned('agents', 200),
      listOwned('memories', 200),
      listOwned('workflows', 100),
      listOwned('tasks', 200),
      listOwned('conversations', 200),
      listOwned('documents', 200),
      listOwned('businessRecords', 400),
    ]);

  const conversations: WorkspaceBackupConversation[] = [];
  for (const c of convDocs) {
    const convId = safeId(String(c.id || ''));
    const msgPath = `users/${uid}/conversations/${convId}/messages`;
    let msgRows: Array<Record<string, unknown>> = [];
    try {
      const mq = query(
        collection(db, 'users', uid, 'conversations', convId, 'messages'),
        where('ownerUid', '==', uid),
        limit(500)
      );
      const mSnap = await getDocs(mq);
      mSnap.docs.forEach((md) => {
        state.existingPaths.add(`${msgPath}/${md.id}`);
      });
      msgRows = mSnap.docs.map((md) => md.data() as Record<string, unknown>);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, msgPath);
    }

    conversations.push({
      id: convId,
      title: clampStr(c.title, 200, 'Conversation'),
      createdAt: clampStr(c.originalCreatedAt, 64, new Date().toISOString()),
      messages: msgRows
        .map((m) => ({
          id: safeId(String(m.id || '')),
          conversationId: convId,
          role: VALID_ROLES.has(String(m.role)) ? String(m.role) : 'assistant',
          content: clampStr(m.content, 50000),
          provider: clampStr(m.provider, 40, 'gemini'),
          model: clampStr(m.model, 120, ''),
          createdAt: clampStr(m.originalCreatedAt, 64, new Date().toISOString()),
        }))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    });
  }

  for (const t of taskDocs) {
    const tid = safeId(String(t.id || ''));
    if (tid) state.remoteTaskStatus.set(tid, String(t.status || 'queued'));
  }

  const engagements: Array<Record<string, unknown>> = [];
  const findings: Array<Record<string, unknown>> = [];
  const invoices: Array<Record<string, unknown>> = [];
  const subscriptions: Array<Record<string, unknown>> = [];
  const contracts: Array<Record<string, unknown>> = [];
  const scheduledJobs: Array<Record<string, unknown>> = [];
  let revenueModel: Record<string, unknown> | undefined;
  const nativeHub = emptyNativeHub();

  for (const rec of bizDocs) {
    const rType = String(rec.recordType || '') as BusinessRecordType;
    const payload =
      rec.payload && typeof rec.payload === 'object' && !Array.isArray(rec.payload)
        ? (rec.payload as Record<string, unknown>)
        : null;
    if (!payload) continue;

    switch (rType) {
      case 'engagement':
        engagements.push(payload);
        break;
      case 'finding':
        findings.push(payload);
        break;
      case 'invoice':
        invoices.push(payload);
        break;
      case 'subscription':
        subscriptions.push(payload);
        break;
      case 'contract':
        contracts.push(payload);
        break;
      case 'scheduled_job':
        scheduledJobs.push(payload);
        break;
      case 'revenue_model':
        revenueModel = payload;
        break;
      case 'bh_organization':
        nativeHub.organizations.push(payload);
        break;
      case 'bh_contact':
        nativeHub.contacts.push(payload);
        break;
      case 'bh_pipeline':
        nativeHub.pipelines.push(payload);
        break;
      case 'bh_deal':
        nativeHub.deals.push(payload);
        break;
      case 'bh_product':
        nativeHub.products.push(payload);
        break;
      case 'bh_invoice':
        nativeHub.invoices.push(payload);
        break;
      case 'bh_recurring':
        nativeHub.recurringPlans.push(payload);
        break;
      case 'bh_contract':
        nativeHub.contracts.push(payload);
        break;
      case 'bh_engagement':
        nativeHub.engagements.push(payload);
        break;
      case 'bh_finding':
        nativeHub.findings.push(payload);
        break;
      case 'bh_comm':
        nativeHub.communications.push(payload);
        break;
      case 'bh_job':
        nativeHub.schedulerJobs.push(payload);
        break;
      case 'bh_integration':
        nativeHub.integrationSettings.push(payload);
        break;
    }
  }

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    organization: {
      name: clampStr(rootData?.orgName, 120, 'ARTEX Workspace'),
      plan: VALID_PLANS.has(String(rootData?.plan)) ? String(rootData?.plan) : 'free',
      brandVoice: clampStr(rootData?.brandVoice, 4000, ''),
    },
    agents: agentDocs.map((a) => ({
      id: safeId(String(a.id || '')),
      name: clampStr(a.name, 120, 'Agent'),
      role: clampStr(a.role, 2500, 'Assistant'),
      provider: VALID_PROVIDERS.has(String(a.provider)) ? String(a.provider) : 'gemini',
      model: clampStr(a.model, 120, 'gemini-4-hydrogen'),
      pluginIds: Array.isArray(a.pluginIds)
        ? a.pluginIds.filter((p): p is string => typeof p === 'string').slice(0, 45)
        : [],
      enabled: Boolean(a.enabled),
      createdAt: clampStr(a.originalCreatedAt, 64, new Date().toISOString()),
    })),
    memories: memoryDocs.map((m) => ({
      id: safeId(String(m.id || '')),
      scope: m.scope === 'shared' ? 'shared' : 'private',
      content: clampStr(m.content, 25000),
      metadata:
        m.metadataMap && typeof m.metadataMap === 'object' && !Array.isArray(m.metadataMap)
          ? (m.metadataMap as Record<string, unknown>)
          : {},
      createdAt: clampStr(m.originalCreatedAt, 64, new Date().toISOString()),
    })),
    workflows: workflowDocs.map((w) => ({
      id: safeId(String(w.id || '')),
      name: clampStr(w.name, 120, 'Workflow'),
      steps: Array.isArray(w.steps)
        ? (w.steps as WorkspaceBackupWorkflowStep[]).slice(0, 30)
        : [],
      enabled: Boolean(w.enabled),
      createdAt: clampStr(w.originalCreatedAt, 64, new Date().toISOString()),
    })),
    tasks: taskDocs.map((t) => ({
      id: safeId(String(t.id || '')),
      agentId: clampStr(t.agentId, 128),
      title: clampStr(t.title, 200, 'Task'),
      description: clampStr(t.description, 15000),
      status: (VALID_STATUSES.has(String(t.status))
        ? String(t.status)
        : 'queued') as WorkspaceBackupTask['status'],
      result: clampStr(t.result, 50000),
      error: clampStr(t.error, 5000),
      createdAt: clampStr(t.originalCreatedAt, 64, new Date().toISOString()),
      updatedAt: clampStr(t.originalUpdatedAt, 64, new Date().toISOString()),
    })),
    conversations,
    documents: docDocs.map((d) => ({
      id: safeId(String(d.id || '')),
      conversationId: clampStr(d.conversationId, 128),
      filename: clampStr(d.filename, 220, 'document.txt'),
      mimeType: clampStr(d.mimeType, 120, 'text/plain'),
      sizeBytes: typeof d.sizeBytes === 'number' ? Math.max(0, Math.min(52428800, Math.round(d.sizeBytes))) : 0,
      textContent: clampStr(d.textContent, 250000),
      base64Data: clampStr(d.base64Data, 450000),
      createdAt: clampStr(d.originalCreatedAt, 64, new Date().toISOString()),
    })),
    engagements,
    findings,
    invoices,
    subscriptions,
    contracts,
    scheduledJobs,
    ...(revenueModel ? { revenueModel } : {}),
    nativeHub,
  };
}

function buildFirestoreErrorJson(
  error: unknown,
  operationType: OperationType,
  path: string | null
): string {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const errInfo = {
    error: isQuotaExceededError(error)
      ? `${rawMessage} (Daily free-tier quota resets at midnight Pacific; upgrade here: ${FIREBASE_CONSOLE_UPGRADE_URL})`
      : rawMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  const serialized = JSON.stringify(errInfo);
  console.error('Firestore Error: ', serialized);
  return serialized;
}

async function pushWorkspaceToCloud(
  uid: string,
  email: string,
  bundle: WorkspaceBackupBundle,
  state: UidSyncState,
  syncDeletions: boolean
) {
  const syncTimestamp = new Date().toISOString();
  let firstErrorJson: string | null = null;
  const recordItemError = (error: unknown, op: OperationType, path: string) => {
    const serialized = buildFirestoreErrorJson(error, op, path);
    if (isQuotaExceededError(error)) {
      throw new Error(serialized);
    }
    if (!firstErrorJson) {
      firstErrorJson = serialized;
    }
  };

  await ensureUserProfileDoc(uid, email, bundle.organization, syncTimestamp, state);

  // 1. Agents
  const currentAgentIds = new Set<string>();
  for (const agent of bundle.agents.slice(0, 100)) {
    const id = safeId(agent.id);
    currentAgentIds.add(id);
    const path = `users/${uid}/agents/${id}`;
    const mutable = {
      name: clampStr(agent.name, 120, 'Agent') || 'Agent',
      role: clampStr(agent.role, 2500, 'Assistant') || 'Assistant',
      provider: VALID_PROVIDERS.has(agent.provider) ? agent.provider : 'gemini',
      model: clampStr(agent.model, 120, 'gemini-4-hydrogen') || 'gemini-4-hydrogen',
      pluginIds: (Array.isArray(agent.pluginIds) ? agent.pluginIds : [])
        .map((p) => clampStr(p, 64))
        .filter(Boolean)
        .slice(0, 45),
      enabled: Boolean(agent.enabled),
    };
    const hash = stableHash(mutable);
    if (state.existingPaths.has(path) && state.hashes.get(path) === hash) continue;

    try {
      const ref = doc(db, 'users', uid, 'agents', id);
      const exists = state.existingPaths.has(path) || (await getDoc(ref)).exists();
      if (exists) {
        state.existingPaths.add(path);
        await updateDoc(ref, { ...mutable, updatedAt: serverTimestamp() });
      } else {
        await setDoc(ref, {
          ownerUid: uid,
          id,
          ...mutable,
          originalCreatedAt: clampStr(agent.createdAt, 64, syncTimestamp) || syncTimestamp,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        state.existingPaths.add(path);
      }
      state.hashes.set(path, hash);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
  if (syncDeletions) {
    for (const oldId of state.knownIds.agents) {
      if (!currentAgentIds.has(oldId)) {
        const delPath = `users/${uid}/agents/${oldId}`;
        try {
          await deleteDoc(doc(db, 'users', uid, 'agents', oldId));
          state.existingPaths.delete(delPath);
          state.hashes.delete(delPath);
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, delPath);
        }
      }
    }
  }
  state.knownIds.agents = currentAgentIds;

  // 2. Memories
  const currentMemoryIds = new Set<string>();
  for (const mem of bundle.memories.slice(0, 100)) {
    const id = safeId(mem.id);
    const content = clampStr(mem.content, 25000);
    if (!content.trim()) continue;
    currentMemoryIds.add(id);
    const path = `users/${uid}/memories/${id}`;
    const mutable = {
      scope: mem.scope === 'shared' ? 'shared' : 'private',
      content,
      metadataMap: clampMetadataMap(mem.metadata),
    };
    const hash = stableHash(mutable);
    if (state.existingPaths.has(path) && state.hashes.get(path) === hash) continue;

    try {
      const ref = doc(db, 'users', uid, 'memories', id);
      const exists = state.existingPaths.has(path) || (await getDoc(ref)).exists();
      if (exists) {
        state.existingPaths.add(path);
        await updateDoc(ref, { ...mutable, updatedAt: serverTimestamp() });
      } else {
        await setDoc(ref, {
          ownerUid: uid,
          id,
          ...mutable,
          originalCreatedAt: clampStr(mem.createdAt, 64, syncTimestamp) || syncTimestamp,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        state.existingPaths.add(path);
      }
      state.hashes.set(path, hash);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
  if (syncDeletions) {
    for (const oldId of state.knownIds.memories) {
      if (!currentMemoryIds.has(oldId)) {
        const delPath = `users/${uid}/memories/${oldId}`;
        try {
          await deleteDoc(doc(db, 'users', uid, 'memories', oldId));
          state.existingPaths.delete(delPath);
          state.hashes.delete(delPath);
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, delPath);
        }
      }
    }
  }
  state.knownIds.memories = currentMemoryIds;

  // 3. Workflows
  const currentWorkflowIds = new Set<string>();
  for (const wf of bundle.workflows.slice(0, 100)) {
    const steps = (Array.isArray(wf.steps) ? wf.steps : []).slice(0, 30).map((s) => ({
      type: 'agent_task',
      agentId: clampStr(s.agentId, 128),
      title: clampStr(s.title, 160, 'Step'),
      description: clampStr(s.description, 12000),
    }));
    if (steps.length === 0) continue;
    const id = safeId(wf.id);
    currentWorkflowIds.add(id);
    const path = `users/${uid}/workflows/${id}`;
    const mutable = {
      name: clampStr(wf.name, 120, 'Workflow') || 'Workflow',
      steps,
      enabled: Boolean(wf.enabled),
    };
    const hash = stableHash(mutable);
    if (state.existingPaths.has(path) && state.hashes.get(path) === hash) continue;

    try {
      const ref = doc(db, 'users', uid, 'workflows', id);
      const exists = state.existingPaths.has(path) || (await getDoc(ref)).exists();
      if (exists) {
        state.existingPaths.add(path);
        await updateDoc(ref, { ...mutable, updatedAt: serverTimestamp() });
      } else {
        await setDoc(ref, {
          ownerUid: uid,
          id,
          ...mutable,
          originalCreatedAt: clampStr(wf.createdAt, 64, syncTimestamp) || syncTimestamp,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        state.existingPaths.add(path);
      }
      state.hashes.set(path, hash);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
  if (syncDeletions) {
    for (const oldId of state.knownIds.workflows) {
      if (!currentWorkflowIds.has(oldId)) {
        const delPath = `users/${uid}/workflows/${oldId}`;
        try {
          await deleteDoc(doc(db, 'users', uid, 'workflows', oldId));
          state.existingPaths.delete(delPath);
          state.hashes.delete(delPath);
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, delPath);
        }
      }
    }
  }
  state.knownIds.workflows = currentWorkflowIds;

  // 4. Tasks
  const currentTaskIds = new Set<string>();
  for (const t of bundle.tasks.slice(0, 100)) {
    const id = safeId(t.id);
    currentTaskIds.add(id);
    const path = `users/${uid}/tasks/${id}`;
    const status = (VALID_STATUSES.has(t.status) ? t.status : 'queued') as WorkspaceBackupTask['status'];
    const hash = stableHash({
      title: t.title,
      description: t.description,
      status,
      result: t.result,
      error: t.error,
    });
    if (state.existingPaths.has(path) && state.hashes.get(path) === hash) continue;

    const remoteStatus = state.remoteTaskStatus.get(id);
    const isAdminUser = email.toLowerCase() === 'damoneward38@gmail.com';
    if (
      state.existingPaths.has(path) &&
      (remoteStatus === 'completed' || remoteStatus === 'failed') &&
      !isAdminUser
    ) {
      continue;
    }

    try {
      const ref = doc(db, 'users', uid, 'tasks', id);
      let exists = state.existingPaths.has(path);
      if (!exists) {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          exists = true;
          state.existingPaths.add(path);
          const remoteSt = String(snap.data()?.status || '');
          if (remoteSt) state.remoteTaskStatus.set(id, remoteSt);
        }
      }
      if (exists) {
        const latestRemote = state.remoteTaskStatus.get(id);
        if ((latestRemote === 'completed' || latestRemote === 'failed') && !isAdminUser) {
          continue;
        }
        await updateDoc(ref, {
          status,
          result: clampStr(t.result, 50000),
          error: clampStr(t.error, 5000),
          originalUpdatedAt: clampStr(t.updatedAt, 64, syncTimestamp) || syncTimestamp,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerUid: uid,
          id,
          agentId: clampStr(t.agentId, 128),
          title: clampStr(t.title, 200, 'Task') || 'Task',
          description: clampStr(t.description, 15000),
          status,
          result: clampStr(t.result, 50000),
          error: clampStr(t.error, 5000),
          originalCreatedAt: clampStr(t.createdAt, 64, syncTimestamp) || syncTimestamp,
          originalUpdatedAt: clampStr(t.updatedAt, 64, syncTimestamp) || syncTimestamp,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        state.existingPaths.add(path);
      }
      state.remoteTaskStatus.set(id, status);
      state.hashes.set(path, hash);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
  if (syncDeletions) {
    for (const oldId of state.knownIds.tasks) {
      if (!currentTaskIds.has(oldId)) {
        const delPath = `users/${uid}/tasks/${oldId}`;
        try {
          await deleteDoc(doc(db, 'users', uid, 'tasks', oldId));
          state.existingPaths.delete(delPath);
          state.hashes.delete(delPath);
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, delPath);
        }
      }
    }
  }
  state.knownIds.tasks = currentTaskIds;

  // 5. Conversations + Messages
  const currentConvIds = new Set<string>();
  for (const conv of bundle.conversations.slice(0, 200)) {
    const convId = safeId(conv.id);
    currentConvIds.add(convId);
    const convPath = `users/${uid}/conversations/${convId}`;
    const convMutable = {
      title: clampStr(conv.title, 200, 'Conversation') || 'Conversation',
    };
    const convHash = stableHash(convMutable);
    let convReady = state.existingPaths.has(convPath);

    if (!convReady || state.hashes.get(convPath) !== convHash) {
      try {
        const convRef = doc(db, 'users', uid, 'conversations', convId);
        const convExists = convReady || (await getDoc(convRef)).exists();
        if (convExists) {
          state.existingPaths.add(convPath);
          await updateDoc(convRef, { ...convMutable, updatedAt: serverTimestamp() });
        } else {
          await setDoc(convRef, {
            ownerUid: uid,
            id: convId,
            ...convMutable,
            originalCreatedAt: clampStr(conv.createdAt, 64, syncTimestamp) || syncTimestamp,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          state.existingPaths.add(convPath);
        }
        state.hashes.set(convPath, convHash);
        convReady = true;
      } catch (error) {
        recordItemError(error, OperationType.WRITE, convPath);
      }
    }

    if (!convReady) continue;

    for (const msg of conv.messages.slice(-200)) {
      const msgId = safeId(msg.id);
      const content = clampStr(msg.content, 50000);
      if (!content.trim()) continue;
      const msgPath = `users/${uid}/conversations/${convId}/messages/${msgId}`;
      if (state.existingPaths.has(msgPath)) continue;

      try {
        const msgRef = doc(db, 'users', uid, 'conversations', convId, 'messages', msgId);
        const existingMsg = await getDoc(msgRef);
        if (existingMsg.exists()) {
          state.existingPaths.add(msgPath);
          continue;
        }
        await setDoc(msgRef, {
          ownerUid: uid,
          id: msgId,
          conversationId: convId,
          role: VALID_ROLES.has(msg.role) ? msg.role : 'assistant',
          content,
          provider: clampStr(msg.provider, 40),
          model: clampStr(msg.model, 120),
          originalCreatedAt: clampStr(msg.createdAt, 64, syncTimestamp) || syncTimestamp,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        state.existingPaths.add(msgPath);
      } catch (error) {
        recordItemError(error, OperationType.CREATE, msgPath);
      }
    }
  }
  if (syncDeletions) {
    for (const oldId of state.knownIds.conversations) {
      if (!currentConvIds.has(oldId)) {
        const delPath = `users/${uid}/conversations/${oldId}`;
        try {
          await deleteDoc(doc(db, 'users', uid, 'conversations', oldId));
          state.existingPaths.delete(delPath);
          state.hashes.delete(delPath);
        } catch (error) {
          recordItemError(error, OperationType.DELETE, delPath);
        }
      }
    }
  }
  state.knownIds.conversations = currentConvIds;

  // 6. Documents
  const currentDocIds = new Set<string>();
  for (const d of bundle.documents.slice(0, 200)) {
    const id = safeId(d.id);
    currentDocIds.add(id);
    const path = `users/${uid}/documents/${id}`;
    const mutable = {
      conversationId: clampStr(d.conversationId, 128),
      filename: clampStr(d.filename, 220, 'document.txt') || 'document.txt',
      mimeType: clampStr(d.mimeType, 120, 'text/plain') || 'text/plain',
      sizeBytes: Math.max(0, Math.min(52428800, Math.round(Number(d.sizeBytes) || 0))),
      textContent: clampStr(d.textContent, 250000),
      base64Data: clampStr(d.base64Data || '', 450000),
    };
    const hash = stableHash(mutable);
    if (state.existingPaths.has(path) && state.hashes.get(path) === hash) continue;

    try {
      const ref = doc(db, 'users', uid, 'documents', id);
      const exists = state.existingPaths.has(path) || (await getDoc(ref)).exists();
      if (exists) {
        state.existingPaths.add(path);
        await updateDoc(ref, { ...mutable, updatedAt: serverTimestamp() });
      } else {
        await setDoc(ref, {
          ownerUid: uid,
          id,
          ...mutable,
          originalCreatedAt: clampStr(d.createdAt, 64, syncTimestamp) || syncTimestamp,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        state.existingPaths.add(path);
      }
      state.hashes.set(path, hash);
    } catch (error) {
      recordItemError(error, OperationType.WRITE, path);
    }
  }
  if (syncDeletions) {
    for (const oldId of state.knownIds.documents) {
      if (!currentDocIds.has(oldId)) {
        const delPath = `users/${uid}/documents/${oldId}`;
        try {
          await deleteDoc(doc(db, 'users', uid, 'documents', oldId));
          state.existingPaths.delete(delPath);
          state.hashes.delete(delPath);
        } catch (error) {
          recordItemError(error, OperationType.DELETE, delPath);
        }
      }
    }
  }
  state.knownIds.documents = currentDocIds;

  // 7. Business Ops, Revenue Model & Native Business Hub records
  const businessItems = flattenBusinessRecordsFromBundle(bundle, syncTimestamp);
  const currentBizIds = new Set<string>();
  for (const item of businessItems) {
    currentBizIds.add(item.docId);
    const path = `users/${uid}/businessRecords/${item.docId}`;
    const mutable = {
      title: item.title,
      status: item.status,
      payload: item.payload,
      originalUpdatedAt: item.originalUpdatedAt,
    };
    const hash = stableHash(mutable);
    if (state.existingPaths.has(path) && state.hashes.get(path) === hash) continue;

    try {
      const ref = doc(db, 'users', uid, 'businessRecords', item.docId);
      const exists = state.existingPaths.has(path) || (await getDoc(ref)).exists();
      if (exists) {
        state.existingPaths.add(path);
        await updateDoc(ref, { ...mutable, updatedAt: serverTimestamp() });
      } else {
        await setDoc(ref, {
          ownerUid: uid,
          id: item.docId,
          recordType: item.recordType,
          ...mutable,
          originalCreatedAt: item.originalCreatedAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        state.existingPaths.add(path);
      }
      state.hashes.set(path, hash);
    } catch (error) {
      recordItemError(error, OperationType.WRITE, path);
    }
  }
  if (syncDeletions) {
    for (const oldId of state.knownIds.businessRecords) {
      if (!currentBizIds.has(oldId)) {
        const delPath = `users/${uid}/businessRecords/${oldId}`;
        try {
          await deleteDoc(doc(db, 'users', uid, 'businessRecords', oldId));
          state.existingPaths.delete(delPath);
          state.hashes.delete(delPath);
        } catch (error) {
          recordItemError(error, OperationType.DELETE, delPath);
        }
      }
    }
  }
  state.knownIds.businessRecords = currentBizIds;

  if (firstErrorJson) {
    throw new Error(firstErrorJson);
  }
}

export async function recordCloudBackupSnapshot(label = 'manual-sync') {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const uid = user.uid;
  const backupId = `bk_${Date.now()}`;
  const path = `users/${uid}/backups/${backupId}`;
  const state = getUidState(uid);
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'users', uid, 'backups', backupId), {
      ownerUid: uid,
      id: backupId,
      label: clampStr(label, 120, 'manual-sync'),
      counts: {
        agents: state.knownIds.agents.size,
        memories: state.knownIds.memories.size,
        workflows: state.knownIds.workflows.size,
        tasks: state.knownIds.tasks.size,
        conversations: state.knownIds.conversations.size,
        documents: state.knownIds.documents.size,
        businessRecords: state.knownIds.businessRecords.size,
      },
      originalCreatedAt: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function hydrateAndSyncWorkspace(options: {
  token: string;
  userId: string;
  forceCloudPull?: boolean;
}): Promise<{
  syncedAt: string;
  restoredCount: number;
  counts: {
    agents: number;
    memories: number;
    workflows: number;
    tasks: number;
    conversations: number;
    documents: number;
    businessRecords: number;
  };
  cloudActive: boolean;
}> {
  let localBundle = await exportServerWorkspace(options.token);
  let restoredCount = 0;

  // Recover any records stored in the browser mirror before overwriting it (survives container rebuilds even without Google sign-in)
  const existingMirror = loadLocalBackupMirror(options.userId);
  if (existingMirror) {
    const deletedMap = loadLocalDeletedMap(options.userId);
    const { bundle: missingMirrorBundle, missingCount } = buildMissingMirrorRestoreBundle(
      localBundle,
      existingMirror,
      deletedMap
    );
    if (missingCount > 0) {
      const mirrorRestore = await restoreServerWorkspace(options.token, missingMirrorBundle);
      const mirrorRestoredTotal =
        mirrorRestore.restored.agents +
        mirrorRestore.restored.memories +
        mirrorRestore.restored.workflows +
        mirrorRestore.restored.tasks +
        mirrorRestore.restored.conversations +
        mirrorRestore.restored.messages +
        mirrorRestore.restored.documents +
        (mirrorRestore.restored.engagements || 0) +
        (mirrorRestore.restored.findings || 0) +
        (mirrorRestore.restored.invoices || 0) +
        (mirrorRestore.restored.subscriptions || 0) +
        (mirrorRestore.restored.contracts || 0) +
        (mirrorRestore.restored.scheduledJobs || 0) +
        (mirrorRestore.restored.nativeHubRecords || 0);
      if (mirrorRestoredTotal > 0) {
        restoredCount += mirrorRestoredTotal;
        localBundle = await exportServerWorkspace(options.token);
      }
    }
  }

  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) {
    saveLocalBackupMirror(options.userId, localBundle);
    return {
      syncedAt: new Date().toISOString(),
      restoredCount,
      counts: {
        agents: localBundle.agents.length,
        memories: localBundle.memories.length,
        workflows: localBundle.workflows.length,
        tasks: localBundle.tasks.length,
        conversations: localBundle.conversations.length,
        documents: localBundle.documents.length,
        businessRecords: countBusinessRecordsInBundle(localBundle),
      },
      cloudActive: false,
    };
  }

  const state = getUidState(fbUser.uid);

  if (!state.hydrated || options.forceCloudPull) {
    const cloudBundle = await pullCloudWorkspaceBundle(fbUser.uid, state);
    if (cloudBundle) {
      const res = await restoreServerWorkspace(options.token, cloudBundle);
      const cloudRestored =
        res.restored.agents +
        res.restored.memories +
        res.restored.workflows +
        res.restored.tasks +
        res.restored.conversations +
        res.restored.messages +
        res.restored.documents +
        (res.restored.engagements || 0) +
        (res.restored.findings || 0) +
        (res.restored.invoices || 0) +
        (res.restored.subscriptions || 0) +
        (res.restored.contracts || 0) +
        (res.restored.scheduledJobs || 0) +
        (res.restored.nativeHubRecords || 0);
      restoredCount += cloudRestored;
    }
    const mergedBundle = restoredCount > 0 ? await exportServerWorkspace(options.token) : localBundle;
    saveLocalBackupMirror(options.userId, mergedBundle);
    await pushWorkspaceToCloud(
      fbUser.uid,
      fbUser.email || '',
      mergedBundle,
      state,
      false
    );
    state.hydrated = true;
    return {
      syncedAt: new Date().toISOString(),
      restoredCount,
      counts: {
        agents: mergedBundle.agents.length,
        memories: mergedBundle.memories.length,
        workflows: mergedBundle.workflows.length,
        tasks: mergedBundle.tasks.length,
        conversations: mergedBundle.conversations.length,
        documents: mergedBundle.documents.length,
        businessRecords: countBusinessRecordsInBundle(mergedBundle),
      },
      cloudActive: true,
    };
  }

  saveLocalBackupMirror(options.userId, localBundle);
  await pushWorkspaceToCloud(
    fbUser.uid,
    fbUser.email || '',
    localBundle,
    state,
    true
  );

  return {
    syncedAt: new Date().toISOString(),
    restoredCount,
    counts: {
      agents: localBundle.agents.length,
      memories: localBundle.memories.length,
      workflows: localBundle.workflows.length,
      tasks: localBundle.tasks.length,
      conversations: localBundle.conversations.length,
      documents: localBundle.documents.length,
      businessRecords: countBusinessRecordsInBundle(localBundle),
    },
    cloudActive: true,
  };
}
