# VisualStage Security Specification

## 1. Data Invariants
1. **Verified Identity**: Every authenticated read/write requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **PII Isolation**: User profiles containing `email` (`/users/{userId}`) are readable only by the document owner (`userId == request.auth.uid`) or a verified admin (`isAdmin()`).
3. **Self-Role Escalation Block**: Non-admin users can only create `/users/{userId}` with `role == 'creator'` and `accountStatus == 'active'`, and cannot mutate `role` or `accountStatus` on update.
4. **Master Gate Parent Lock**: All subcollections under `/users/{userId}` (`/skills`, `/analyses`, `/productions`, `/securityEvents`) check parent `/users/{userId}` existence and ensure `accountStatus != 'locked'` during mutations (unless executed by an admin).
5. **Immutable Audit Trail**: `/users/{userId}/securityEvents/{eventId}` entries cannot be updated by clients (`allow update: if false`), and timestamps (`createdAt`) must equal `request.time`.
6. **Terminal Export State**: Once a `VideoProductionRecord` transitions to `status == 'exported'`, non-admin owners cannot regress or mutate it.
7. **Strict Validation Synchronicity**: Every string field enforces `.size()` limits matching `firebase-blueprint.json`, every document ID matches `^[a-zA-Z0-9_\-]+$`, and no ghost fields pass `hasOnly()`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unverified Email Admin Spoof**: `email: "dineshregmi064@gmail.com"`, `email_verified: false` creating `/users/{uid}` with `role: "admin"`.
2. **Self-Assigned Admin Role**: Standard user creating `/users/{uid}` with `role: "admin"`.
3. **Role Escalation Update**: Standard user updating `/users/{uid}` with `{ "role": "admin", "updatedAt": request.time }`.
4. **Shadow Ghost Field Injection**: Creating `/users/{uid}/skills/{id}` with extra field `isApproved: true`.
5. **Cross-Owner Skill Write**: User A creating `/users/userB/skills/sk1` with `ownerId: "userA"` or `ownerId: "userB"`.
6. **1MB Poisoned Document ID**: Creating `/users/{uid}/skills/` with an ID containing spaces/slashes or >128 chars.
7. **Client Timestamp Forgery**: Creating `/users/{uid}/analyses/{id}` with a backdated `createdAt` instead of `request.time`.
8. **Cross-User PII Read / List**: User A querying `/users` or reading `/users/userB` without `isAdmin()`.
9. **Locked Account Subcollection Write**: User with `accountStatus == 'locked'` attempting to create a new skill or production.
10. **Audit Log Tampering**: Owner attempting `update` or `delete` on `/users/{uid}/securityEvents/{eventId}`.
11. **Invalid Hex Color / Type Poisoning**: Creating `CreatorSkill` with `visualAccent: "javascript:alert(1)"` failing `^#[0-9a-fA-F]{6}$`.
12. **Terminal Production Mutation**: Non-admin user modifying a `VideoProductionRecord` after `status == 'exported'`.
