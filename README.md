# Tripgroup

Tripgroup is a collaborative group holiday planning platform built with React, Vite, Express, Firebase (Auth + Firestore), and the Google Gemini Interactions API. It brings shared itineraries, voting polls, manual expense splitting, task checklists, group chat, document links, and invite-based trip joining into a dark editorial workspace.

## Key Features

- **Google Sign-In & Private Profiles**: Firebase Authentication (Google popup) with profile documents stored privately per user under `/users/{userId}`.
- **Server-Side AI Assistance**: Express API routes (`/api/ai/recommendations` and `/api/ai/itinerary`) protected by Firebase ID token verification and per-user rate limiting (20 requests/minute), powered by `@google/genai` (`gemini-helium`) via the Interactions API (`ai.interactions.create`). Suggests destinations during trip creation and drafts day-by-day itineraries inside trips.
- **Working Invite Links & Atomic Joins**: Each trip generates an unguessable invite code mapped to `/invites/{inviteCode}` with minimal preview metadata. Opening `/join/:inviteCode` previews the trip, shows an **Open trip** action for existing members, and joins new travelers via an atomic Firestore batch verified by security rules.
- **Day-by-Day Itinerary & Calendar Export**: Create, edit, and delete activities grouped by day, generate starter stops with AI, and export the trip schedule as an `.ics` calendar file.
- **Group Voting Polls**: Create polls for dates, destinations, or general plans. Each member casts or changes their own vote using atomic field-path updates (`votes.<uid>`), and creators or admins can close or delete polls.
- **Manual Expense Splitting & Settlement Tracker**: Log shared expenses with equal splits across selected travelers, view live per-member balances, see minimal suggested settlement transfers, and record completed manual reimbursements.
- **Enhanced Tasks Checklist**: Create, edit, complete, filter (`All`, `Open`, `Done`, `Mine`), and delete tasks with priority levels, due dates, and assignees.
- **Trip Settings & Live Countdown**: Admins can edit trip name, destination, dates, budget, group limit, and status, or reset the invite link (cancelled trips are clearly locked as read-only). The header shows a live countdown based on trip dates.
- **Group Chat & Safe Document Links**: Real-time message thread ordered server-side, plus categorized external document links (`flight`, `hotel`, `excursion`, `general`) validated to allow only `http://` and `https://` URLs.
- **Resilient Sync & Direct Route Handling**: Direct `/trips/:tripId` links show dedicated loading and unavailable states, and real-time listener errors surface inline recovery banners with reload actions.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS 4, Motion (`motion/react`), Lucide icons, `date-fns`
- **Server**: Express 4 (`server.ts`) serving Vite middleware in development and static `dist/` + `/api/*` routes in production
- **Database & Auth**: Firebase Firestore, Firebase Authentication (Google provider)
- **AI**: Google Gemini Interactions API (`@google/genai` `^2.4.0`, model `gemini-helium`)
- **Testing & Linting**: Vitest 5, React Testing Library, ESLint 10 with `@firebase/eslint-plugin-security-rules`, Prettier 3

## Project Structure

```text
server.ts                             # Express server + Vite dev middleware + /api/ai/* + JSON 404 fallback
serverAuth.ts                         # RS256 Firebase ID token verification & per-user rate limiting
serverAuth.test.ts                    # Unit tests for token verification and rate limiting
src/
├── App.tsx                           # Router shell (/, /trips/:tripId, /join/:inviteCode)
├── constants.ts                      # APP_CONFIG defaults
├── index.css                         # Tailwind v4 theme tokens and editorial styles
├── main.tsx                          # React entry point
├── types.ts                          # Shared TypeScript enums and interfaces
├── components/
│   ├── AuthContext.tsx               # Auth state, authReady gate, private profile sync
│   ├── CreateTripModal.tsx           # Trip creation with dates and AI destination ideas
│   ├── ErrorBoundary.tsx             # Graceful React error boundary
│   ├── JoinTripView.tsx              # /join/:inviteCode preview, existing-member check, atomic join
│   ├── Modal.tsx                     # Accessible modal dialog
│   ├── Toast.tsx                     # Toast notifications
│   ├── TripDetail.tsx                # Trip header, countdown, live listeners, error recovery, tabs
│   ├── TripSettingsModal.tsx         # Edit trip details/dates/status and rotate invite links
│   └── trip/
│       ├── ChatTab.tsx               # Group messaging
│       ├── DocumentsTab.tsx          # Safe external document links
│       ├── ExpensesTab.tsx           # Expense ledger, balances, and settlements
│       ├── ItineraryTab.tsx          # Day-by-day builder, AI draft helper, .ics export
│       ├── PollsTab.tsx              # Voting polls (atomic votes.<uid> field-path updates)
│       └── TasksTab.tsx              # Shared checklist with assignees and priorities
├── lib/
│   ├── calendar.ts                   # .ics export generator
│   ├── countdown.ts                  # Trip countdown calculator
│   ├── expenses.ts                   # Balance & minimal settlement matcher
│   ├── firebase.ts                   # Firebase init, normalizeData(), handleFirestoreError()
│   ├── security.ts                   # URL sanitizer, invite code generator, initials helper
│   ├── utils.ts                      # Tailwind class merge helper
│   └── *.test.ts                     # Unit tests (planning, firebase, utils)
└── services/
    ├── geminiService.ts              # Authenticated fetch wrapper for /api/ai/*
    └── geminiService.test.ts         # Mocked API client & auth-header tests
docs/
└── FIRESTORE_INDEXES.md              # Required Firestore composite indexes
firestore.rules                       # Hardened security rules (ESLint-verified)
firebase-blueprint.json               # Synchronized schema blueprint
DESIGN.MD                             # Design system specification
SKILLS.MD                             # AI and architecture reference
walkthrough.md                        # Latest audit & verification summary
```

## Getting Started

### Prerequisites

- **Node.js `^22.12.0` (or `>=24.0.0`) and npm**
- A Firebase project with Google Authentication and Cloud Firestore enabled
- `GEMINI_API_KEY` configured in **Settings > Secrets** (or `.env` locally)

### Environment Variables

See `.env.example`:

```env
GEMINI_API_KEY="MY_GEMINI_API_KEY"
APP_URL="MY_APP_URL"

# Optional Firebase overrides (falls back to firebase-applet-config.json)
VITE_FIREBASE_API_KEY=""
VITE_FIREBASE_AUTH_DOMAIN=""
VITE_FIREBASE_PROJECT_ID=""
VITE_FIREBASE_STORAGE_BUCKET=""
VITE_FIREBASE_MESSAGING_SENDER_ID=""
VITE_FIREBASE_APP_ID=""
VITE_FIREBASE_FIRESTORE_DATABASE_ID=""
```

### Commands

```bash
npm install         # Install dependencies
npm run dev         # Start full-stack dev server (tsx server.ts) on port 3000
npm run lint        # Type check (tsc --noEmit) + ESLint (including firestore.rules)
npm run test        # Run Vitest unit tests (5 files, 20 tests)
npm run format      # Format codebase with Prettier
npm run format:check # Verify Prettier formatting
npm run build       # Build frontend production bundle into dist/
npm run start       # Run production server (node server.ts)
```

## Firestore Collections & Security

Collections defined in `firebase-blueprint.json` and enforced by `firestore.rules`:

- `/users/{userId}` — Private user profiles (`get` restricted to owner; `list` disabled).
- `/invites/{inviteCode}` — Minimal non-PII trip preview keyed by unguessable code (`get` for signed-in users; `list` disabled).
- `/trips/{tripId}` — Trip record restricted to `adminId` and `participantIds`. Non-members may only join atomically by supplying the active matching `inviteCode` while the trip is in `planning` and below capacity, keeping `participantIds.size() == participantCount`. Admin updates enforce `groupSize >= participantCount` and block edits to cancelled trips.
- `/trips/{tripId}/participants/{userId}` — Member roster; joining forces `role: 'member'`, `status: 'joined'`, `paid: false`, `amountPaid: 0`. Owners can only edit `displayName`, `photoURL`, and `insuranceSelected`; `status` changes are admin-only.
- `/trips/{tripId}/itinerary/{itemId}` — Day-by-day activities.
- `/trips/{tripId}/polls/{pollId}` — Group polls (vote updates restricted strictly to the caller's own UID key in `votes`, with non-empty string validation up to 40 characters).
- `/trips/{tripId}/expenses/{expenseId}` — Shared expense ledger.
- `/trips/{tripId}/settlements/{settlementId}` — Recorded manual reimbursements.
- `/trips/{tripId}/tasks/{taskId}` — Checklist items with priority and optional assignee.
- `/trips/{tripId}/messages/{messageId}` — Group chat messages ordered by `createdAt` ascending.
- `/trips/{tripId}/documents/{docId}` — Categorized `http(s)` document links.

Note that this repository does not include `firebase.json` or `firestore.indexes.json`; create the required composite index listed in [docs/FIRESTORE_INDEXES.md](docs/FIRESTORE_INDEXES.md) in the Firebase Console if prompted.

## License

This project is licensed under the Apache-2.0 License.
