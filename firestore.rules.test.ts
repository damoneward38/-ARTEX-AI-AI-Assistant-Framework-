// Phase 0 Security Test Specification for Hardened Firestore Rules
// Verifies that all 12 adversarial "Dirty Dozen" payloads produce PERMISSION_DENIED.

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unverified Admin Email Spoof',
    operation: 'get',
    path: '/users/uid_victim',
    auth: { uid: 'uid_attacker', email: 'damoneward38@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-Tenant Agent Injection',
    operation: 'create',
    path: '/users/uid_victim/agents/agent_1',
    auth: { uid: 'uid_attacker', email: 'attacker@example.com', email_verified: true },
    payload: { ownerUid: 'uid_attacker', id: 'agent_1', name: 'Rogue', role: 'Spy', provider: 'gemini', model: 'gemini-4-hydrogen', pluginIds: [], enabled: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow Ghost Field on Profile Create',
    operation: 'create',
    path: '/users/uid_a',
    auth: { uid: 'uid_a', email: 'a@example.com', email_verified: true },
    payload: { ownerUid: 'uid_a', email: 'a@example.com', orgName: 'Org', plan: 'free', brandVoice: '', lastSyncedAt: '', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Immortal ownerUid & createdAt Mutability',
    operation: 'update',
    path: '/users/uid_a/agents/agent_1',
    auth: { uid: 'uid_a', email: 'a@example.com', email_verified: true },
    payload: { ownerUid: 'uid_other', name: 'Renamed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Forged Client Timestamp on Memory Create',
    operation: 'create',
    path: '/users/uid_a/memories/mem_1',
    auth: { uid: 'uid_a', email: 'a@example.com', email_verified: true },
    payload: { ownerUid: 'uid_a', id: 'mem_1', scope: 'private', content: 'test', metadataMap: {}, originalCreatedAt: '2026-01-01', createdAt: '1999-01-01T00:00:00Z', updatedAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Terminal Task Rollback from Completed to Queued',
    operation: 'update',
    path: '/users/uid_a/tasks/task_done',
    auth: { uid: 'uid_a', email: 'a@example.com', email_verified: true },
    payload: { status: 'queued' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Orphan Message Write Without Parent Conversation',
    operation: 'create',
    path: '/users/uid_a/conversations/nonexistent/messages/msg_1',
    auth: { uid: 'uid_a', email: 'a@example.com', email_verified: true },
    payload: { ownerUid: 'uid_a', id: 'msg_1', conversationId: 'nonexistent', role: 'user', content: 'hi', provider: 'gemini', model: 'gemini-4-hydrogen', originalCreatedAt: '2026-01-01' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Path Variable Poisoning (Illegal Chars)',
    operation: 'create',
    path: '/users/uid_a/agents/bad$id..hack',
    auth: { uid: 'uid_a', email: 'a@example.com', email_verified: true },
    payload: { ownerUid: 'uid_a', id: 'bad$id..hack', name: 'Bad', role: 'Test', provider: 'gemini', model: 'm', pluginIds: [], enabled: true, originalCreatedAt: '2026-01-01' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Oversized Document Text Payload',
    operation: 'create',
    path: '/users/uid_a/documents/doc_1',
    auth: { uid: 'uid_a', email: 'a@example.com', email_verified: true },
    payload: { ownerUid: 'uid_a', id: 'doc_1', conversationId: '', filename: 'huge.txt', mimeType: 'text/plain', sizeBytes: 2000000, textContent: 'A'.repeat(300000), originalCreatedAt: '2026-01-01' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Array Element Type Poisoning',
    operation: 'create',
    path: '/users/uid_a/agents/agent_2',
    auth: { uid: 'uid_a', email: 'a@example.com', email_verified: true },
    payload: { ownerUid: 'uid_a', id: 'agent_2', name: 'Bad', role: 'Test', provider: 'gemini', model: 'm', pluginIds: [999], enabled: true, originalCreatedAt: '2026-01-01' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Blanket /users List Scraping Attempt',
    operation: 'list',
    path: '/users',
    auth: { uid: 'uid_a', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unscoped Workflow Update Modifying Immutable id',
    operation: 'update',
    path: '/users/uid_a/workflows/wf_1',
    auth: { uid: 'uid_a', email: 'a@example.com', email_verified: true },
    payload: { id: 'wf_hijacked', name: 'Hijacked' },
    expected: 'PERMISSION_DENIED',
  },
];
