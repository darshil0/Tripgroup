---
name: Tripgroup Workflows & AI
description: Server-side Gemini Interactions API workflows, configuration, and Firestore patterns in Tripgroup.
version: 2.0.0
owner: Engineering
tags:
  - gemini
  - interactions-api
  - firebase
  - group-travel
---

# Tripgroup Workflows & Reference

## 1. Server-Side Gemini Endpoints (`server.ts`)

Both AI features run exclusively on the Express backend using `@google/genai` (`^2.4.0`) and `ai.interactions.create` with `model: 'gemini-helium'`, `store: false`, and `httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }`. The API key is read from `process.env.GEMINI_API_KEY` (configured via **Settings > Secrets**).

- **`POST /api/ai/recommendations`**: Suggests 3 destinations matching `groupSize`, `budgetPerPerson`, and `preferences`. Returns `{ recommendations: Recommendation[] }`.
- **`POST /api/ai/itinerary`**: Generates structured day-by-day stops (`dayNumber`, `time`, `title`, `location`, `category`, `notes`, `costEstimate`) for a destination and travel style. Returns `{ items: SuggestedItineraryItem[] }`.
- **Client Wrapper (`src/services/geminiService.ts`)**: Typed `fetch` helpers with `AbortController` timeouts and clean server error propagation.
- **Retries**: Exponential backoff (`400ms * 2^attempt`, up to 2 retries) for transient errors; missing-key or quota errors return clear HTTP responses instead of mock data.

## 2. Shared Configuration (`src/constants.ts`)

- `INSURANCE_PRICE`: `45` (reference estimate shown on Overview)
- `MIN_GROUP_SIZE` / `MAX_GROUP_SIZE`: `1`–`50`
- `GEMINI_TIMEOUT`: `15000`
- `RETRY_ATTEMPTS`: `2`

## 3. Firestore Rules & Atomic Workflows

- **Schema & Rules**: Synchronized between `firebase-blueprint.json` and `firestore.rules`, validated with `@firebase/eslint-plugin-security-rules`.
- **Private Profiles**: `/users/{userId}` reads are restricted strictly to the profile owner.
- **Secret Invite Joining**: Trip creation writes `/trips/{tripId}`, `/trips/{tripId}/participants/{adminUid}`, and `/invites/{inviteCode}` in one `writeBatch`. Invited users preview `/invites/{inviteCode}` on `/join/:inviteCode` and join in one atomic `writeBatch` verified by `lastJoinInviteCode == existing().inviteCode` and `existsAfter(...)`.
- **Per-UID Poll Voting**: `polls/{pollId}` updates check `incoming().votes.diff(existing().votes).affectedKeys().hasOnly([request.auth.uid])`.
- **Manual Expense Ledger**: Balances and minimal transfers are computed client-side in `src/lib/expenses.ts` from `/trips/{tripId}/expenses` and `/trips/{tripId}/settlements`.
