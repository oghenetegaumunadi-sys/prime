# Firestore Security Specification

## Data Invariants
1. Every document in `/meetings/{meetingId}` belongs strictly to a single authenticated, email-verified owner (`userId == request.auth.uid`).
2. Every document in `/meetings/{meetingId}/segments/{segmentId}` belongs strictly to the authenticated, email-verified owner of the parent meeting (`userId == request.auth.uid`, `meetingId == meetingId`, verified via `exists` + `get` on `/meetings/{meetingId}` during creation).
3. `meetingId` and `segmentId` must match `^[a-zA-Z0-9_-]+$` and be at most 128 characters.
4. `userId` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. Once a meeting reaches `status == 'completed'`, it is terminal-locked against further client updates.
6. Every string and list property has strict type and upper-bound `.size()` enforcement (`participants` max 20 items, `actionItems` max 15 items up to 300 chars, `keyDecisions` max 30 items up to 300 chars, `topics` max 20 items up to 100 chars, segment `text` up to 8000 chars); no shadow fields are permitted (`keys().hasOnly(...)`).
7. List queries are enforced directly in rules (`resource.data.userId == request.auth.uid`), never delegated to the client and without `get()` calls inside `allow list`.

## Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated `list` or `get` on `/meetings` or `/meetings/{meetingId}/segments`.
2. Authenticated `list` without `where('userId', '==', uid)` trying to read another user's meetings or transcript segments.
3. `create` with `userId` set to another user's UID (Identity Spoofing).
4. `create` with `email_verified: false` token (Email Spoofing).
5. `create` with oversized `meetingId` or `segmentId` (> 128 chars or invalid characters).
6. `create` with extra ghost field `isAdmin: true` (Shadow Field Injection).
7. `create` with client-forged `createdAt` timestamp not equal to `request.time`.
8. `create` with `title` > 200 chars, `summary` > 4000 chars, or segment `text` > 8000 chars (Resource Poisoning).
9. `create` with `participants` array > 20 items, `actionItems` array > 15 items, or `keyDecisions` > 30 items (Unbounded Array).
10. `update` trying to mutate `userId` or `createdAt` (Immortal Field Mutation).
11. `update` on a meeting whose existing `status` is `'completed'` (Terminal State Bypass).
12. `create` on `/meetings/{meetingId}/segments/{segmentId}` when the parent meeting does not exist or belongs to another user.
