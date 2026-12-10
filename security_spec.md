# MP RCC ERP Security Specification

## 1. Data Invariants
1. **Verified Identity**: Every read and write operation requires an authenticated Firebase user with `request.auth.token.email_verified == true`.
2. **RBAC Enforcement**:
   - `Admin` (`erprcc1107@gmail.com` or `users/{uid}.role == 'admin'`): Full read/write/delete, user role management, company settings, financial year management, backup/restore.
   - `Accountant` (`users/{uid}.role == 'accountant'`): Read all org records; create/update transactions (sales, purchases, receipts, payments, expenses, transfers, ledger entries, masters) and reconcile bank entries. Cannot modify user roles, company settings, or delete audit logs.
   - `Viewer` (`users/{uid}.role == 'viewer'`): Read-only access to active company records (`orgId` validated ID); cannot create, update, or delete accounting documents.
3. **Self-Role Escalation Block**: Non-admin users creating their own `/users/{uid}` document can only set `role == 'viewer'` (unless their verified email is the bootstrapped admin email `erprcc1107@gmail.com`), and cannot alter `role` or `active` on update.
4. **Multi-Company Org Scoping on List Queries**: Every `allow list` explicitly evaluates `resource.data.orgId` (`isValidOrgId(existing())` for multi-company accounting data, and `isDefaultOrg(existing())` for workspace-level `users`/`access_invites`) alongside role checks; no blanket `isSignedIn()` list rules exist.
5. **Relational Integrity**: `sale_items` require an existing or atomic-batch `sales` document (`exists()` or `existsAfter()`), and `purchase_items` require an existing or atomic-batch `purchases` document.
6. **Immutable Audit Trail**: `audit_logs` are append-only (`allow update, delete: if false`), with `userId == request.auth.uid` and `createdAt == request.time`.
7. **Temporal & Schema Integrity**: Every entity validates exact key allowlists (`hasAll` + `hasOnly`), string `.size()` bounds, `createdAt == request.time` on create, `updatedAt == request.time` on update, and immutable `orgId`/`createdAt`/`createdBy`.
8. **Email-Invited Access Integrity**: Users claiming an elevated role via `/access_invites/{inviteId}` MUST have `email_verified == true` matching the invite's `email` (case-insensitive) and `active == true`, and can only claim the exact `role` specified on the invite. Only Admins can create, update, delete, or list `/access_invites`.
9. **Backup Settings Isolation**: `/backup_settings` read/write is restricted to `Accountant` and `Admin` roles only (Viewers cannot read Drive email metadata or modify backup folder configuration).
10. **Undo Change History Isolation & Bounding**: `/change_history` read/write/prune is restricted to `Accountant` and `Admin` roles only (Viewers cannot read user emails or revert data). `ops` is strictly bounded (`1..250` map items).
11. **Per-Company Password Hashing**: Optional per-company passwords are stored strictly as salted PBKDF2-SHA256 hashes (`passwordHash`) on `/company/{companyId}`, never plaintext.
12. **Cross-Computer Attachment Storage**: `/attachments` and `/attachment_chunks` enforce strict `orgId`, size/chunk bounds (`<= 6 MB` total, `<= 25` chunks), immutable create-once payloads (`allow update: if false`), and parent-existence validation (`exists`/`existsAfter`) on chunks.

## 2. The "Dirty Dozen" Payloads (Rejected with PERMISSION_DENIED)
1. **Unauthenticated Read**: `get /sales/sale-1` with `auth: null`.
2. **Unverified Email Write**: `create /customers/cust-1` with `email_verified: false`.
3. **Self-Privilege Escalation on Signup**: Non-admin user creates `/users/{uid}` with `role: "admin"` without a matching active invite.
4. **Role Tampering on Profile Update**: Accountant updates `/users/{uid}` changing `role` to `"admin"`.
5. **Viewer Mutation Attempt**: Viewer tries `create /sales/sale-1` or `get /backup_settings/default`.
6. **Shadow Ghost Field**: Accountant creates `/customers/cust-1` with extra field `isVerified: true`.
7. **ID Poisoning**: Creating `/projects/<1500-char-id>` or invalid characters `proj$1`.
8. **String Overflow (DoW)**: Creating `/expenses/exp-1` with `narration` > 400 characters.
9. **Orphaned Sale Item**: Creating `/sale_items/si-1` referencing a non-existent `saleId`.
10. **Audit Log Tampering**: Admin or Accountant attempting `update` or `delete` on `/audit_logs/log-1`.
11. **Timestamp Forgery**: Creating `/receipts/rec-1` with a backdated `createdAt` instead of `request.time`.
12. **Cross-User Invite Spoofing / List Leak**: Non-admin user listing `/access_invites` or claiming an invite issued for a different email address.
