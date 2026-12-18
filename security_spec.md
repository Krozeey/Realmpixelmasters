# Security Specification — Realm of Pixelmancers

## 1. Domain & Collections
- `/users/{userId}` (`UserProfile`): Private player account document holding `uid`, `email`, `bestFame`, `lastUsername`, `createdAt`, `updatedAt`.
- `/users/{userId}/characters/{characterId}` (`CharacterRecord`): Player's active saved characters (up to 6 slots). Permadeath deletes the character document.

## 2. Core Invariants
1. **Strict Ownership / PII Isolation**: Only `request.auth.uid == userId` may `get`, `create`, `update`, or `delete` their `/users/{userId}` profile or `/users/{userId}/characters/{characterId}`. No `allow list` on `/users` to prevent user enumeration/PII scraping.
2. **Scoped List on Characters**: `allow list` on `/users/{userId}/characters/{characterId}` enforces both `isOwner(userId)` and `resource.data.ownerId == request.auth.uid`.
3. **Immutable Ownership & Timestamps**: `uid`, `ownerId`, and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on both create and update.
4. **Strict Schema & Bounds Enforcement**:
   - All IDs pass `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, `1..64` chars).
   - `username` / `lastUsername` bounded `1..16` chars.
   - `classId` and `highestZone` restricted to explicit enum lists.
   - `level` in `1..20`; `hpPotions` & `mpPotions` in `0..6`; `inventoryIds` list of size `8`.
   - Every `create` verifies `keys().hasAll(...)` and `keys().hasOnly(...)`; every `update` validates `affectedKeys().hasOnly(...)` AND calls `isValid[Entity](incoming())`.
5. **Default Deny**: Root `match /{document=**}` explicitly denies all unmatched paths.

## 3. Dirty Dozen Security Test Matrix
- Unauthenticated read/write on `/users/{uid}` or `/users/{uid}/characters/{cid}` -> DENY
- Cross-user `get` / `list` / `write` / `delete` -> DENY
- `list` on `/users` -> DENY
- Shadow/ghost field injection on create or update -> DENY
- Forged `uid` or `ownerId` mismatch -> DENY
- Mutation of immutable `createdAt`, `uid`, or `ownerId` -> DENY
- Client-forged `createdAt` / `updatedAt` timestamp != `request.time` -> DENY
- Invalid `classId` / `highestZone` / out-of-range `level` (`21`) / oversized string (>1MB) -> DENY
- Invalid `characterId` containing path traversal or invalid chars -> DENY
