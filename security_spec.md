# KYA Security Specification & Dirty Dozen Payloads

## Data Invariants
1. Every document owned by a user carries an immutable `ownerId` matching `request.auth.uid` on create and `existing().ownerId` on update.
2. Users cannot self-assign `admin` or `security_officer` roles on `users/{userId}` creation or escalate `role` via profile updates.
3. All document IDs match `^[a-zA-Z0-9_-]+$` and length `<= 128`.
4. `auditLogs/{logId}` and `agents/{agentId}/versions/{versionId}` are strictly append-only (no client `update` or `delete`).
5. `publicCredentials/{credentialId}` allows single-document `get` without PII and strictly denies `list` queries to prevent scraping.
6. `credentials/{credentialId}` in terminal state `revoked` cannot be re-activated by a non-admin client.
7. All `create` timestamps match `request.time` and all `update` `updatedAt` timestamps match `request.time`.
8. `email_verified == true` is required for all authenticated write operations.
9. Shadow fields (e.g., `isAdmin: true`, `ghostFlag: true`) are rejected by strict `hasOnly()` checks.
10. All bounded arrays enforce `.size()` ceilings (`capabilities <= 20`, `permissions <= 20`, `findings <= 30`, `scopes <= 10`, `events <= 10`).

## Dirty Dozen Malicious Payloads (Expected: PERMISSION_DENIED)
1. Cross-tenant read on `/users/victim_uid` by another signed-in user.
2. Privilege escalation create on `/users/u1` with `{ role: "admin" }`.
3. Shadow field injection on `/agents/a1` create with `{ isVerifiedOverride: true }`.
4. Spoofed `ownerId` on `/agents/a1` create where `ownerId != request.auth.uid`.
5. Oversized `id` path poisoning (`1500` chars) on `/agents/<junk>`.
6. Client-spoofed `createdAt` timestamp not equal to `request.time`.
7. Blanket `list` query on `/publicCredentials` attempting to enumerate all issued credentials.
8. Tampering update on `/auditLogs/l1` attempting to rewrite `recordHash`.
9. Deletion attempt on `/auditLogs/l1`.
10. Reactivating a revoked credential `/credentials/c1` from `status: "revoked"` to `status: "active"`.
11. Unverified email spoof trying to write `/agents/a2` with `email_verified: false`.
12. Unbounded array injection with 50 items into `/agents/a1.capabilities`.
