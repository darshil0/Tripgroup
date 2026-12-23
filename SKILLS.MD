---
name: Tripgroup Workflows & AI
description: Server-side Gemini Interactions API workflows, configuration, export utilities, and Firestore patterns in Tripgroup.
version: 2.1.0
owner: Engineering
tags:
  - gemini
  - interactions-api
  - firebase
  - group-travel
---

# Tripgroup Workflows & Reference

## 1. Server-Side Gemini Endpoints (`server.ts`, `serverAuth.ts`)

All four AI features run exclusively on the Express backend using `@google/genai` (`^2.4.0`) and `ai.interactions.create` with `model: 'gemini-helium'`, `store: false`, and `httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }`. The API key is read from `process.env.GEMINI_API_KEY` (configured via **Settings > Secrets**).

- **`POST /api/ai/recommendations`**: Suggests 3 destinations matching `groupSize`, `budgetPerPerson`, and `preferences`. Returns `{ recommendations: Recommendation[] }`.
- **`POST /api/ai/itinerary`**: Generates structured day-by-day stops (`dayNumber`, `time`, `title`, `location`, `category`, `notes`, `costEstimate`) for a destination and travel style. Returns `{ items: SuggestedItineraryItem[] }`.
- **`POST /api/ai/packing`**: Generates 12–18 non-duplicated shared packing suggestions (`name`, `category`, `quantity`), respecting existing items on the list. Returns `{ items: SuggestedPackingItem[] }`.
- **`POST /api/ai/summary`**: Summarizes live trip readiness stats (`headline`, `overview`, `highlights`, `reminders`, `budgetNote`) without inventing data. Returns `{ summary: TripSummaryResult }`.
- **Authentication & Rate Limiting (`serverAuth.ts`)**: All `/api/ai/*` routes require a valid Firebase ID token (`Authorization: Bearer <token>`), verified via Node `crypto` RS256 against cached Google public certificates (`aud`, `iss`, `sub`, `exp`, `iat`, `auth_time`) with a per-user sliding-window limit of 20 requests/minute. Unknown `/api/*` paths return JSON `404` before the Vite/SPA fallback.
- **Client Wrapper (`src/services/geminiService.ts`)**: Requires a signed-in `auth.currentUser`, attaches the Firebase ID token as a bearer header, applies `AbortController` timeouts (`25s` recommendations / `35s` itinerary / `30s` packing & summary), and propagates server error messages cleanly.
- **Retries & Parsing**: Exponential backoff (`400ms * 2^attempt`, up to 2 retries) for transient errors; malformed AI JSON returns HTTP `502`; missing-key or quota errors return clear HTTP responses instead of mock data.

## 2. Shared Configuration (`src/constants.ts`)

- `INSURANCE_PRICE`: `45` (reference estimate shown on Overview)
- `MIN_GROUP_SIZE` / `MAX_GROUP_SIZE`: `1`–`50`
- `GEMINI_TIMEOUT`: `15000`
- `RETRY_ATTEMPTS`: `2`

## 3. Export & Client Helpers (`src/lib/`)

- **Full Trip Export (`src/lib/exportTrip.ts`, `src/components/ExportTripModal.tsx`)**:
  - `downloadTripSummaryPdf(bundle)` dynamically imports `jspdf` to build a multi-page, print-ready dossier (dark header band, KPI strip, optional AI recap, balances, spend bars, itinerary, bookings, expenses/settlements, tasks, packing, polls, and docs) with Latin-1 character normalization.
  - `buildTripSummaryCsv(bundle)` / `downloadTripSummaryCsv(bundle)` produce a unified RFC-4180 CSV with spreadsheet formula-injection neutralization (prefixing leading `=`, `+`, `-`, `@`, `\t`, `\r` with `'`).
- **Expenses & Splits (`src/lib/expenses.ts`)**: Supports `equal`, `exact`, and `percentage` splits (`resolveExpenseSharesCents` using largest-remainder rounding for percentages), `calculateCategoryTotals`, minimal transfer matching, and formula-safe expense-ledger CSV export (`buildExpensesCsv` / `downloadExpensesCsv`).
- **Calendar & Countdown (`src/lib/calendar.ts`, `src/lib/countdown.ts`)**: Generates `.ics` itinerary exports and live trip phase countdown labels.
- **Unread Tab Tracking (`src/components/TripDetail.tsx`)**: Tracks per-tab last-seen timestamps in `localStorage` under `tripgroup_seen_<tripId>_<uid>`, comparing against each live collection's max `updatedAt || createdAt`.

## 4. Firestore Rules & Atomic Workflows

- **Schema & Rules**: Synchronized between `firebase-blueprint.json` and `firestore.rules` across 13 collections, validated with `@firebase/eslint-plugin-security-rules`.
- **Zero-Trust Participant Checks**: Subcollection reads/writes require `isActiveParticipantDoc` (`status == 'joined'`), preventing stale access for removed or declined members. Cross-member fields (`assigneeId`, `assignedToId`, `paidById`, `splitWithIds`, `fromUserId`, `toUserId`) are validated against `participantIds`.
- **Secret Invite Joining**: Trip creation writes `/trips/{tripId}`, `/trips/{tripId}/participants/{adminUid}`, and `/invites/{inviteCode}` in one `writeBatch`. Invited users preview `/invites/{inviteCode}` on `/join/:inviteCode` (existing members see an **Open trip** action) and join in one atomic `writeBatch` verified by `lastJoinInviteCode == existing().inviteCode`, `invites/{code}.active == true`, matching `trips/{tripId}.inviteCode`, `participantIds.size() == participantCount`, and `existsAfter(...)`.
- **Member Removal & Leave Trip**: Admin removal (non-admin targets) and non-admin self-leave run atomically via `writeBatch` — updating `trips/{tripId}` (`participantIds`, `participantCount`, `updatedAt`), deleting `participants/{uid}`, and updating `invites/{inviteCode}` after a `getDoc` check when present and matching the count invariant. Admins cannot force-enroll members (`existing().participantIds.hasAll(incoming().participantIds)`).
- **Per-UID Poll Voting**: Clients update only `votes.<uid>` via field-path notation (`updateDoc(pollRef, { [\`votes.${user.uid}\`]: optionId })`). Rules enforce `incoming().votes.diff(existing().votes).affectedKeys().hasOnly([request.auth.uid])` and non-empty string values up to 40 characters.
- **Cancelled Trips & Legacy Invites**: Cancelled trips are read-only; `TripSettingsModal` mirrors persisted `trip.*` metadata during invite rotation and checks `getDoc` before updating or deactivating invite preview docs.
