---
name: Tripgroup AI Workflows
description: AI workflow implementation, configuration, and data conventions in Tripgroup.
version: 1.1.0
owner: Engineering
tags:
  - gemini
  - ai-workflows
  - firebase
  - group-travel
---

# Tripgroup Workflows & Reference

This document summarizes the actual AI integration, configuration constants, and Firebase patterns implemented in this repository.

## 1. Destination Recommendation Engine

- **Service File**: `src/services/geminiService.ts`
- **Exported Function**: `getTripRecommendations(groupSize, budgetPerPerson, preferences, retries = 2)`
- **Model**: `gemini-2.0-flash` via `@google/genai` (`ai.models.generateContent`)
- **API Key Lookup**: Reads `import.meta.env.VITE_GEMINI_API_KEY || import.meta.env.GEMINI_API_KEY` in the browser (there is no backend proxy in the current codebase).
- **Output Schema**: JSON array matching `Recommendation`:
  `{ destination: string, description: string, estimatedCost: number, activities: string[] }`
- **Input Sanitization**: `sanitizeInput()` strips `[<>{}|[\]\\^`]`, removes `\b(system|user|assistant):\b` (case-insensitive), trims whitespace, and limits length to 300 characters.
- **UI Caller**: `CreateTripModal` in `src/App.tsx` currently passes `formData.destination || 'anywhere warm'` as the `preferences` argument (`formData.preferences` is initialized in state but not bound to an input).
- **Retries & Timeout Behavior**:
  - Retries immediately up to `retries` times (`APP_CONFIG.RETRY_ATTEMPTS = 2`, so up to 3 total attempts) — there is no exponential backoff.
  - Creates an `AbortController` with a 15-second timer, though `controller.signal` is not currently passed into `ai.models.generateContent()`.
  - On exhausted retries or missing API key, returns `[]` and the modal displays a manual fallback button (`Skip AI & Create`).

## 2. Shared Configuration (`src/constants.ts`)

```ts
export const APP_CONFIG = {
  INSURANCE_PRICE: 45,
  GEMINI_TIMEOUT: 15000,
  MAX_GROUP_SIZE: 50,
  MIN_GROUP_SIZE: 1,
  RETRY_ATTEMPTS: 2,
};
```

> Note: `src/services/geminiService.ts` hardcodes `15000` for its timeout timer rather than importing `APP_CONFIG.GEMINI_TIMEOUT`.

## 3. Firebase Access & Data Normalization

- **Initialization (`src/lib/firebase.ts`)**: Reads `VITE_FIREBASE_*` environment variables first and falls back to `firebase-applet-config.json`.
- **Timestamp Normalization**: `normalizeData<T>()` recursively converts Firestore `Timestamp` instances and `{ seconds, nanoseconds }` plain objects into epoch milliseconds.
- **Error Formatting**: `handleFirestoreError(error, operationType, path)` logs structured context (`authInfo`, `operationType`, `path`) and throws a standardized `Error`.
- **Trip Visibility (`firestore.rules`)**:
  - Trip `get` and `list` rules require `adminId == request.auth.uid` or `request.auth.uid in resource.data.participantIds`.
  - Subcollections (`participants`, `messages`, `documents`, `tasks`) require `isTripParticipant(tripId)` for reads.
- **Known Rule / Flow Gaps**:
  - Non-members cannot currently read or update a trip document to complete the client-side `joinTrip` transaction, and no `/join/:id` route exists in `src/App.tsx`.
  - `participants/{userId}` `allow create` does not restrict initial `role` or `paid` fields.

## 4. Financial Tracking & Insurance Upsell

- Tracks per-participant `paid`, `amountPaid`, and `insuranceSelected` fields in `/trips/{tripId}/participants/{userId}`.
- Adds `APP_CONFIG.INSURANCE_PRICE` (`$45`) to `amountPaid` when a user selects protection in `InsuranceUpsellModal`.
- **Current MVP Caveats**: Payment confirmation writes directly from the client without a payment processor/webhook, does not update `trip.paidAmount`, and displays a static deadline string (`22nd July, 2026`).
