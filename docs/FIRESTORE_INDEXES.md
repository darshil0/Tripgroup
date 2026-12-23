# Firestore Composite Indexes

This document tracks Firestore index requirements against the actual queries in `src/`. Because this repository does not currently contain a `firebase.json` or `firestore.indexes.json` file, composite indexes must be created manually in the Firebase Console (or via the direct link printed in the browser console when a query reports a missing index).

## Required by Current Queries

Only **one** composite index is required for the queries currently implemented in `src/`:

| Collection | Properties to Index                                         | Query Scope | Used By                     |
| :--------- | :---------------------------------------------------------- | :---------- | :-------------------------- |
| `trips`    | `participantIds` (Array Contains), `createdAt` (Descending) | Collection  | `Dashboard` (`src/App.tsx`) |

Query:

```ts
query(
  collection(db, 'trips'),
  where('participantIds', 'array-contains', user.uid),
  orderBy('createdAt', 'desc'),
  limit(50)
);
```

## Queries Covered by Automatic Single-Field Indexes

The remaining Firestore listeners in `src/components/TripDetail.tsx` and document lookups in `src/components/JoinTripView.tsx` / `src/components/TripSettingsModal.tsx` do not require composite indexes:

- `users/{userId}` — direct document lookup (`getDoc`).
- `invites/{inviteCode}` — direct document lookup (`getDoc`; `list` disabled).
- `trips/{tripId}` — direct document listener (`onSnapshot`).
- `trips/{tripId}/participants` — unfiltered collection read (`limit(50)`).
- `trips/{tripId}/itinerary` — unfiltered collection read (`limit(200)`), grouped and sorted client-side.
- `trips/{tripId}/bookings` — unfiltered collection read (`limit(100)`), filtered and sorted client-side by `startDateTime`.
- `trips/{tripId}/packing` — unfiltered collection read (`limit(200)`), grouped and filtered client-side by category and packed state.
- `trips/{tripId}/polls` — unfiltered collection read (`limit(50)`), sorted client-side by `createdAt`.
- `trips/{tripId}/expenses` — unfiltered collection read (`limit(200)`), sorted client-side by `date`.
- `trips/{tripId}/settlements` — unfiltered collection read (`limit(200)`), sorted client-side by `createdAt`.
- `trips/{tripId}/tasks` — unfiltered collection read (`limit(200)`), sorted client-side by completion, priority, and `createdAt`.
- `trips/{tripId}/messages` — subcollection read ordered solely by `createdAt` ascending (`limit(200)`, automatic single-field index).
- `trips/{tripId}/documents` — unfiltered collection read (`limit(100)`), sorted client-side by `createdAt`.

## Unused / Optional Future Indexes

Previously listed indexes that are **not** used by any current query in `src/`:

| Collection / Group | Properties to Index                             | Query Scope      | Notes                                                                                                                                    |
| :----------------- | :---------------------------------------------- | :--------------- | :--------------------------------------------------------------------------------------------------------------------------------------- |
| `trips`            | `status` (Ascending), `createdAt` (Descending)  | Collection       | Needed only if filtering trips by `status` while ordering by `createdAt`.                                                                |
| `trips`            | `adminId` (Ascending), `createdAt` (Descending) | Collection       | Needed only if adding an admin-only trip query ordered by `createdAt`.                                                                   |
| `participants`     | `role` (Ascending), `joinedAt` (Descending)     | Collection Group | Needed only if running cross-trip `collectionGroup('participants')` queries filtered by `role`.                                          |
| `messages`         | `tripId` (Ascending), `createdAt` (Ascending)   | Collection       | Not applicable to the current schema — `messages` is a subcollection under `trips/{tripId}` with no `tripId` field on message documents. |

---

**Tip:** If you encounter a "The query requires an index" error in the browser console during development, follow the link in the error message to create the exact index in the Firebase Console.
