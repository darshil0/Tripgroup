# Firestore Composite Indexes

This document tracks Firestore index requirements against the actual queries in `src/`. Because this repository does not currently contain a `firebase.json` or `firestore.indexes.json` file, composite indexes must be created manually in the Firebase Console (or via the direct link printed in the browser console when a query reports a missing index).

## Required by Current Queries

Only **one** composite index is required for the queries currently implemented in `src/App.tsx`:

| Collection | Properties to Index                                         | Query Scope | Used By                               |
| :--------- | :---------------------------------------------------------- | :---------- | :------------------------------------ |
| `trips`    | `participantIds` (Array Contains), `createdAt` (Descending) | Collection  | `Dashboard` (`src/App.tsx`, line 183) |

Query:

```ts
query(
  collection(db, 'trips'),
  where('participantIds', 'array-contains', user.uid),
  orderBy('createdAt', 'desc')
);
```

## Queries Covered by Automatic Single-Field Indexes

The remaining Firestore listeners in `src/App.tsx` do not require composite indexes:

- `trips/{tripId}/participants` — unfiltered collection read (no `where` or `orderBy`).
- `trips/{tripId}/messages` — subcollection read ordered solely by `createdAt` ascending (automatic single-field index).
- `trips/{tripId}/tasks` — unfiltered collection read, sorted client-side by `createdAt`.
- `trips/{tripId}/documents` — unfiltered collection read, sorted client-side by `createdAt`.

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
