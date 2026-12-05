# ARTEX AI — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Verified Ownership Gate**: Every document under `/users/{userId}` and its subcollections (`agents`, `memories`, `workflows`, `tasks`, `conversations`, `messages`, `documents`, `backups`) belongs strictly to `userId` (`ownerUid == request.auth.uid == userId`) and requires `request.auth.token.email_verified == true`.
2. **PII Isolation**: `/users/{userId}` holds user email and workspace profile. Only the verified owner (`request.auth.uid == userId`) or verified bootstrapped admin (`damoneward38@gmail.com`) may `get` or write it. Blanket `list` on `/users` is denied.
3. **Master Gate Relational Integrity**: Subcollections under `/users/{userId}/*` require `exists(/databases/$(database)/documents/users/$(userId))` and `get(/databases/$(database)/documents/users/$(userId)).data.ownerUid == request.auth.uid`. Messages under `/users/{userId}/conversations/{conversationId}/messages/{messageId}` additionally require the parent conversation document to exist and belong to `request.auth.uid`, with `incoming().conversationId == conversationId`.
4. **Temporal Integrity**: All `createdAt` fields must equal `request.time` on creation and remain immutable forever (`incoming().createdAt == existing().createdAt`). All `updatedAt` fields must equal `request.time` on creation and update.
5. **Terminal State Locking**: Tasks reaching `completed` or `failed` cannot be mutated by non-admin clients (`!(existing().status in ['completed', 'failed']) || isAdmin()`).
6. **Strict Schema & Bounds**: Every key list is validated with `hasAll` + `hasOnly` on `create` and `affectedKeys().hasOnly(...)` on `update`; every string has `.size()` bounds; arrays (`pluginIds`, `steps`) have bounded lengths and element type checks; path IDs satisfy `^[a-zA-Z0-9_\-]+$` up to 128 chars.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Admin Email Spoof**: `{ auth: { uid: "attacker", token: { email: "damoneward38@gmail.com", email_verified: false } } }` attempting `get /users/victim` -> **PERMISSION_DENIED**.
2. **Cross-Tenant Agent Injection**: Authenticated user `uidA` attempting `create /users/uidB/agents/agent1` with `ownerUid: "uidA"` -> **PERMISSION_DENIED**.
3. **Shadow Ghost Field on Profile**: Verified owner attempting `create /users/uidA` including extra key `{ isAdmin: true, ownerUid: "uidA", ... }` -> **PERMISSION_DENIED**.
4. **Immortal Owner Hijack**: Verified owner attempting `update /users/uidA/agents/agent1` modifying `ownerUid` or `createdAt` -> **PERMISSION_DENIED**.
5. **Forged Client Timestamp**: Verified owner attempting `create /users/uidA/memories/mem1` with client `Date` for `createdAt` instead of `request.time` -> **PERMISSION_DENIED**.
6. **Terminal Task Rollback**: Verified owner attempting `update /users/uidA/tasks/task1` where `existing().status == "completed"` back to `status: "queued"` -> **PERMISSION_DENIED**.
7. **Orphan Message Write**: Verified owner attempting `create /users/uidA/conversations/missingConv/messages/m1` where parent conversation does not exist -> **PERMISSION_DENIED**.
8. **Path Poisoning ID**: Verified owner attempting `create /users/uidA/agents/bad..id$1` (or 300-char ID) -> **PERMISSION_DENIED**.
9. **Oversized String Exhaustion (Denial of Wallet)**: Verified owner attempting `create /users/uidA/documents/doc1` with 2MB `textContent` exceeding `250000` bytes -> **PERMISSION_DENIED**.
10. **Array Type Poisoning**: Verified owner attempting `create /users/uidA/agents/a1` with `pluginIds: [12345]` or `steps: ["not-a-map"]` -> **PERMISSION_DENIED**.
11. **PII Blanket Read / Unscoped List**: Verified user `uidA` attempting `list /users` or `get /users/uidB` -> **PERMISSION_DENIED**.
12. **Unscoped Update Action Bypass**: Verified owner attempting `update /users/uidA/workflows/wf1` altering immutable `id` or adding unknown field `approved: true` -> **PERMISSION_DENIED**.
