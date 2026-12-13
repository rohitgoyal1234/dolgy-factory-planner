# Security Specification — Dolgy Factory Planner

## 1. Data Invariants
1. **Verified Identity**: No unauthenticated or unverified-email user can read or write any collection.
2. **RBAC Enforcement**: Only an active team member (`users/{uid}.active == true` and `role != 'Pending'`) or bootstrapped Admin (`contact@encyclo.co.in` with `email_verified == true`) can read factory collections.
3. **No Self-Privilege Escalation**: A non-admin creating their own `users/{uid}` profile can only assign `role: 'Viewer'` with all `perms` false unless a matching `teamInvites/{email}` document created by Admin specifies their role and permissions.
4. **PII Isolation**: User profiles (`users/{uid}`) containing emails can only be read by the document owner or Admin (`allow list` restricted to Admin).
5. **Action-Specific Permissions**:
   - Creating/editing orders requires `order` permission.
   - Creating/editing parties requires `party` or `masters` permission.
   - Creating/editing products, sections, or vendors requires `masters` permission.
   - Moving orders from Designing -> Awaiting Materials or logging design delay/photo requires `design` permission.
   - Recording material orders/receipts/vendor bills requires `material` permission.
   - Moving Ready -> Production -> Dispatch requires `production` permission.
   - Cancelling orders, reopening, or overriding priority requires `admin` permission.
6. **Immutability & Temporal Integrity**: `createdBy` and `createdAt` cannot change after creation; `createdAt` and `updatedAt` must match `request.time`.
7. **Strict Schema & Bounds**: All strings have explicit `.size()` bounds; IDs match `^[a-zA-Z0-9_\-]+$`; `tl` array bounded `1 <= tl.size() <= 80`; shadow/ghost keys rejected via `hasOnly`.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read of orders**: `GET /orderItems/ORD-001-1` with `auth: null`.
2. **Unverified email write**: `CREATE /parties/p1` with `auth.token.email_verified: false`.
3. **Self-assigned Admin on user registration**: `CREATE /users/attacker` with `perms.admin: true` and no `teamInvites` doc.
4. **Non-admin reading another user's profile**: `GET /users/victim` by non-admin user.
5. **Non-admin listing all users (PII scraping)**: `LIST /users` by non-admin user.
6. **Shadow field injection on OrderItem**: `CREATE /orderItems/ORD-999-1` including `"ghostField": true`.
7. **ID Poisoning**: `CREATE /parties/invalid$id*with>128chars...` failing `isValidId()`.
8. **Pending/Inactive user reading factory orders**: `LIST /orderItems` when `users/{uid}.active == false`.
9. **Unauthorized order cancellation**: `UPDATE /orderItems/ORD-001-1` setting `cancel: true` by a user with only `design` permission (missing `admin`).
10. **Tampering with `createdAt` / `createdBy`**: `UPDATE /orderItems/ORD-001-1` changing `createdBy` or `createdAt` from existing value.
11. **Client-forged timestamp**: `CREATE /vendors/v1` with `createdAt` set to past client timestamp instead of `request.time`.
12. **Viewer attempting material receipt**: `UPDATE /orderItems/ORD-001-1` modifying `mat` without `material` permission.
