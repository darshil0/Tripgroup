# Tripgroup

Tripgroup is a group holiday planning and coordination web application built with React, Vite, Firebase (Auth + Firestore), and Google Gemini. It brings trip creation, group chat, shared checklists, document links, and payment-status tracking into a single dark editorial interface.

## Key Features

- **Google Sign-In & User Profiles**: Authenticates users with Firebase Auth (Google popup) and syncs profile documents to `users/{uid}` in Firestore.
- **AI-Assisted Destination Discovery**: Uses `@google/genai` (`gemini-2.0-flash`) in `src/services/geminiService.ts` to suggest 3 destinations with descriptions, estimated per-person costs, and activities, with a manual fallback when AI fails or returns no results.
- **Trip Dashboard & Management**: Real-time Firestore-backed list of trips scoped to the signed-in user via `participantIds`, plus trip status updates (`Finalize Bookings` sets status to `confirmed`).
- **Mission Checklist**: Real-time trip tasks with completion toggles, optional due dates (validated with `date-fns`), and deletion for the task creator or trip admin.
- **Group Coordination Chat**: Real-time message thread ordered server-side by `createdAt` ascending.
- **Document Links**: Real-time list of external document URLs categorized as `flight`, `hotel`, `excursion`, or `general`, with deletion for the uploader or trip admin. (Stores URLs only; does not upload binary files.)
- **Payment Status & Insurance Prompt**: Tracks per-participant `paid`, `amountPaid`, and `insuranceSelected` fields with a configurable insurance add-on price (`APP_CONFIG.INSURANCE_PRICE = 45`).

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS 4, Motion (`motion/react`), Lucide icons, `date-fns`
- **Backend & Auth**: Firebase Firestore, Firebase Authentication (Google provider)
- **AI Integration**: Google Gemini API via `@google/genai`
- **Testing & Tooling**: Vitest 5, React Testing Library, `jsdom`, ESLint 10, Prettier 3

## Project Structure

```text
src/
├── App.tsx                       # App shell, Landing, Dashboard, TripDetail, and modals
├── constants.ts                  # Shared APP_CONFIG limits, insurance price, and retry settings
├── index.css                     # Tailwind CSS v4 theme tokens and editorial utility classes
├── main.tsx                      # React entry point
├── types.ts                      # Enums and TypeScript interfaces
├── components/
│   └── AuthContext.tsx           # Firebase Auth provider and user profile sync
├── lib/
│   ├── firebase.ts               # Firebase init, normalizeData(), and handleFirestoreError()
│   ├── firebase.test.ts          # Unit tests for normalizeData()
│   ├── utils.ts                  # cn() Tailwind class merging helper
│   └── utils.test.ts             # Unit tests for cn()
├── services/
│   ├── geminiService.ts          # Gemini destination recommendations and input sanitization
│   └── geminiService.test.ts     # Unit test for getTripRecommendations() (mocked SDK)
└── test/
    └── setup.ts                  # Vitest setup (@testing-library/jest-dom)
docs/
└── FIRESTORE_INDEXES.md          # Firestore composite index guidance
DESIGN.MD                         # Design tokens, typography, and component patterns
SKILLS.MD                         # AI workflow and architecture reference
```

## Getting Started

### Prerequisites

- **Node.js `^22.12.0` (or `>=24.0.0`) and npm** (required by Vitest 5; Vite 8 requires `^20.19.0 || >=22.12.0`)
- A Firebase project with Google Authentication and Cloud Firestore enabled
- A Gemini API key for AI destination suggestions

### Environment Variables

Create a `.env` file based on `.env.example`:

```env
# Gemini API key used by the browser client (VITE_ prefix is required for Vite client access)
VITE_GEMINI_API_KEY="your_gemini_api_key"

# Optional Firebase config overrides (falls back to firebase-applet-config.json)
VITE_FIREBASE_API_KEY="your_firebase_api_key"
VITE_FIREBASE_AUTH_DOMAIN="your_auth_domain"
VITE_FIREBASE_PROJECT_ID="your_project_id"
VITE_FIREBASE_STORAGE_BUCKET="your_storage_bucket"
VITE_FIREBASE_MESSAGING_SENDER_ID="your_sender_id"
VITE_FIREBASE_APP_ID="your_app_id"
VITE_FIREBASE_FIRESTORE_DATABASE_ID="your_database_id"
```

> **Note:** `src/lib/firebase.ts` falls back to `firebase-applet-config.json` when `VITE_FIREBASE_*` variables are not set. Keep `GEMINI_API_KEY` and `APP_URL` from `.env.example` if your hosting environment expects them. Note that `.env.example` currently contains duplicate `VITE_FIREBASE_*` entries.

### Developer Commands

```bash
# Install dependencies
npm install

# Start development server on port 3000
npm run dev

# Run TypeScript type checking and ESLint
npm run lint

# Check code formatting with Prettier
npm run format:check

# Format codebase with Prettier
npm run format

# Run unit tests with Vitest (7 tests across 3 files)
npm test

# Build for production
npm run build

# Preview production build locally
npm run preview

# Remove dist/ build output
npm run clean
```

## Firestore Data Model & Indexes

Collections defined in `firestore.rules` and `firebase-blueprint.json`:

- `/users/{userId}` — User profile (`displayName`, `email`, `photoURL`, `createdAt`)
- `/trips/{tripId}` — Trip record including `adminId`, `participantIds`, `participantCount`, `groupSize`, `budget`, and `status`
- `/trips/{tripId}/participants/{userId}` — Trip members, roles, join status, and payment fields
- `/trips/{tripId}/messages/{messageId}` — Group chat messages ordered by `createdAt` ascending
- `/trips/{tripId}/tasks/{taskId}` — Shared checklist items (sorted client-side)
- `/trips/{tripId}/documents/{docId}` — External document links (sorted client-side)

See [docs/FIRESTORE_INDEXES.md](docs/FIRESTORE_INDEXES.md) for the composite index required by the Dashboard query. Note that there is currently no `firebase.json` or `firestore.indexes.json` in the repository, so indexes must be created in the Firebase Console.

## Documentation

- **`DESIGN.MD`**: Colors, fonts, CSS utility classes, and UI component conventions.
- **`SKILLS.MD`**: Gemini workflow behavior, `APP_CONFIG` values, and Firestore security/data conventions.
- **`CHANGELOG.md`**: Version history and recent documentation sync notes.
- **`docs/FIRESTORE_INDEXES.md`**: Composite index requirements verified against current queries.

## Security Model & Known Limitations

The current `firestore.rules` restricts trip `get` and `list` access to users matching `adminId` or listed in `participantIds`, and restricts subcollection reads (`participants`, `messages`, `documents`, `tasks`) to trip participants.

The repository is currently an MVP with the following known limitations:

- **Invite links & joining flow**: Invite buttons copy `${origin}/join/${tripId}`, but `src/App.tsx` has no `/join/:id` route, and `firestore.rules` prevents non-members from reading or updating trip documents during the client-side `joinTrip` transaction.
- **Simulated payments**: `handlePayment` writes `paid`, `amountPaid`, and `insuranceSelected` directly from the client without a payment processor or server webhook, and does not update the parent trip's `paidAmount`.
- **Participant creation rules**: In `firestore.rules`, `participants/{userId}` `allow create` lets any signed-in user with a trip ID write their own participant document without enforcing `role: 'member'` or `paid: false`.
- **Client-side Gemini calls**: `getTripRecommendations` calls the Gemini API directly from the browser using `VITE_GEMINI_API_KEY` (there is no server proxy in the current codebase).
- **Static placeholders**: The "Proposed Itinerary" section and the split-payment deadline text (`22nd July, 2026`) inside `TripDetail` are hardcoded UI placeholders.
- **AI timeout & retry behavior**: `getTripRecommendations` creates an `AbortController` (15s) but does not pass `controller.signal` to `ai.models.generateContent`, and retries occur immediately (without exponential backoff).
- **Schema drift**: `participantIds` is used in `src/types.ts`, `src/App.tsx`, and `firestore.rules`, but is not yet listed in `firebase-blueprint.json`. `index.html` also still has a placeholder `<title>`.
- **Formatting check**: Running `npm run format:check` checks `.aistudio/` artifacts unless excluded in `.prettierignore`.

## License

This project is licensed under the Apache-2.0 License.
