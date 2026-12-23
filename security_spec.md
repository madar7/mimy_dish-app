# FoodFuse Firestore Security Specification

## Data Invariants
1. Default-deny catch-all closes every unmapped collection or subcollection path.
2. `users/{userId}` holds PII (`email`) and is readable/writable strictly by the owning verified UID (`request.auth.uid == userId`) or a verified admin. Clients can only create their own profile with `role == 'customer'` and can never escalate `role`.
3. `feature_checks/{reportId}` belongs strictly to `ownerUid == request.auth.uid`. Every `list` query evaluates `resource.data.ownerUid == request.auth.uid` (or `isAdmin()`). Once `status == 'archived'`, non-admins cannot update the report.
4. `feature_checks/{reportId}/items/{itemId}` inherits ownership via `get()` on the parent `/feature_checks/{reportId}` document (Master Gate) and requires parent existence.
5. `admins/{uid}` is read-only for the matching user and never writable by client SDKs.
6. Every timestamp (`createdAt`, `updatedAt`) is validated against `request.time`; `createdAt` and owner IDs are immutable after creation.

## Dirty Dozen Adversarial Payloads
1. **Unauthenticated read of `/users/alice`**: Expected `PERMISSION_DENIED`.
2. **Cross-user PII read (`/users/bob` as `alice`)**: Expected `PERMISSION_DENIED`.
3. **Self-assigned admin role (`{ uid: 'alice', role: 'admin', ... }`)**: Expected `PERMISSION_DENIED`.
4. **Shadow field injection on profile create (`{ ..., isVerified: true }`)**: Expected `PERMISSION_DENIED`.
5. **Unverified email write (`email_verified: false` matching admin email)**: Expected `PERMISSION_DENIED`.
6. **Spoofed `ownerUid` on `/feature_checks/rep_1` (`ownerUid: 'victim'`)**: Expected `PERMISSION_DENIED`.
7. **Oversized document ID poisoning (`reportId` length > 128 or invalid chars)**: Expected `PERMISSION_DENIED`.
8. **Forged client timestamp (`createdAt: '2020-01-01T00:00:00Z'`)**: Expected `PERMISSION_DENIED`.
9. **Mutation of immutable `ownerUid` or `createdAt` on update**: Expected `PERMISSION_DENIED`.
10. **Update of terminal archived report by non-admin (`existing.status == 'archived'`)**: Expected `PERMISSION_DENIED`.
11. **Value poisoning (`totalChecks: 'invalid'` or `summary` length > 400)**: Expected `PERMISSION_DENIED`.
12. **Client write to `/admins/alice` (`{ enabled: true }`)**: Expected `PERMISSION_DENIED`.
