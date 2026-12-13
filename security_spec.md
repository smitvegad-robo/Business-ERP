# Priya Electricals — Security & Firestore Specification

## 1. Data & Access Invariants

1. **Zero-Trust Default Deny**: Root rule `match /{document=**}` strictly enforces `allow read, write: if false;`.
2. **Authenticated Membership Master Gate**: No user may read or write `customers`, `bills`, `reminders`, or `complaints` under `/organizations/{orgId}` unless they are signed in via an admin-provisioned Firebase Authentication account (`request.auth != null`) AND hold an active membership document at `/organizations/{orgId}/members/{request.auth.uid}`.
3. **PII Isolation**: `/users/{userId}` stores private email and workspace pointers and is strictly readable/writable only by `request.auth.uid == userId` (`allow list: if false;`).
4. **Role-Based Admin Guard**: `staff` members cannot modify organization billing settings, invite/revoke teammates, promote themselves to `admin`, restore backups, or delete records. Administrative operations require `isOrgAdmin(orgId)` (verified membership with `role == 'admin'`, `request.auth.token.admin == true` with membership, or bootstrap owner).
5. **Referential & Immutable Audit Fields**: `orgId`, `createdBy`, `ownerId`, and `createdAt` are strictly immutable after document creation. `reminders` must reference an existing `billId` in the same `orgId`.
6. **Terminal State Protection**: Once a bill is marked `void` or a complaint is `closed`, non-admin members cannot mutate financial or closure fields.
7. **Volumetric, Numeric & Timestamp Integrity**: All strings are strictly length-bounded, `items` arrays are bounded `1..50`, document IDs match `^[a-zA-Z0-9_\-]+$`, financial amounts are bounded `0..1,000,000,000` with `amountPaid <= totalAmount + 0.01` and `balanceDue <= totalAmount + 0.01`, and `createdAt`/`updatedAt` must equal `request.time`.
8. **Client-Side Hardening**:
   - Email & Password (`signInWithEmailAndPassword`) is the primary sign-in flow with zero public self-registration, uniform generic error messages, and client-side rate limiting after 5 consecutive failed attempts.
   - All cached ERP state in memory and browser storage is purged immediately on logout or session expiration.
   - Strict Content Security Policy (`index.html`), centralized text/filename/URL sanitization (`src/utils/security.ts`), and zero raw HTML injection sinks.
   - Admin-only offline backup export (plain JSON or PBKDF2-SHA256 + AES-256-GCM encrypted JSON) and validated restore.

## 2. Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/organizations/org_1/bills/bill_1`.
2. **Cross-Tenant Read**: Verified member of `org_A` attempts to `get` or `list` `/organizations/org_B/bills` or `/organizations/org_B/complaints`.
3. **Shadow Field Injection**: Valid member creates a bill or complaint with extra ghost field `isApproved: true`.
4. **Role Self-Escalation**: `staff` member updates `/organizations/org_1/members/{ownUid}` to `{ role: "admin" }`.
5. **Identity Spoofing on Create**: Member `uid_A` creates a bill or complaint setting `createdBy: "uid_B"`.
6. **ID Poisoning**: Attacker attempts to create `/organizations/org_1/bills/` with a 200-character invalid ID containing slashes or spaces.
7. **Unbounded Array / Numeric Overflow**: Attacker submits a bill with 51 line items, negative totals, `amountPaid > totalAmount`, or amounts exceeding `1,000,000,000`.
8. **Timestamp Forgery**: Member creates a bill with client-supplied `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
9. **Immutable Field Tampering**: Member updates an existing document trying to change `orgId`, `createdBy`, or `createdAt`.
10. **Terminal State Bypass**: `staff` member attempts to edit `totalAmount` on a `void` bill or create a pre-closed complaint with forged `amountReceived`.
11. **Orphan Reminder Creation**: Member creates a reminder with a non-existent `billId: "fake_bill_999"`.
12. **PII Cross-User Read**: Verified user `uid_A` attempts `get` on `/users/uid_B` or blanket `list` on `/users`.
