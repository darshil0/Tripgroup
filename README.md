# Tripgroup

Tripgroup is a collaborative group holiday planning platform built with React, Vite, Express, Firebase (Auth + Firestore), and the Google Gemini Interactions API. It brings shared itineraries, flight/hotel bookings, packing checklists, voting polls, unequal expense splitting with spend charts, task checklists, group chat, document links, invite-based joining, and PDF/CSV trip exports into a dark editorial workspace.

## Key Features

- **Google Sign-In & Private Profiles**: Firebase Authentication (Google popup) with profile documents stored privately per user under `/users/{userId}`.
- **Server-Side AI Assistance**: Express API routes (`/api/ai/recommendations`, `/api/ai/itinerary`, `/api/ai/packing`, and `/api/ai/summary`) protected by Firebase ID token verification and per-user rate limiting (20 requests/minute), powered by `@google/genai` (`gemini-helium`) via the Interactions API (`ai.interactions.create`). Suggests destinations, drafts day-by-day itineraries, generates packing starter lists, and produces trip readiness recaps.
- **Working Invite Links & Member Management**: Each trip generates an unguessable invite code mapped to `/invites/{inviteCode}` with minimal preview metadata. Opening `/join/:inviteCode` previews the trip, shows an **Open trip** action for existing members, and joins new travelers via an atomic Firestore batch. Admins can remove non-admin travelers, and non-admin travelers can leave a trip with inline confirmation (atomic batches updating trip counts, participant docs, and active invite previews).
- **Day-by-Day Itinerary & Calendar Export**: Create, edit, and delete activities grouped by day, generate starter stops with AI, and export the trip schedule as an `.ics` calendar file.
- **Bookings & Confirmation Codes**: Track flights, hotels, trains, car rentals, and activities with provider names, date/times, locations, costs, notes, type filters, and monospaced confirmation codes with one-click copy.
- **Shared Packing List & AI Starter Generator**: Group shared essentials by category (`clothing`, `toiletries`, `documents`, `electronics`, `gear`, `other`), assign owners, filter (`All`, `Unpacked`, `Packed`, `Mine`), track readiness progress, and generate non-duplicated starter items with AI.
- **Group Voting Polls**: Create polls for dates, destinations, or general plans. Each member casts or changes their own vote using atomic field-path updates (`votes.<uid>`), and creators or admins can close or delete polls.
- **Flexible Expense Splitting, Charts & CSV Export**: Log shared expenses with **equal**, **exact dollar amount**, or **percentage** splits (with live balance validation and largest-remainder penny rounding), view a category spend donut chart and horizontal bars, inspect per-member balances, record manual settlements, and export the expense ledger as formula-safe CSV.
- **Full Trip Summary Export (PDF & CSV)**: Open **Export** in any trip header to preview included item counts, optionally toggle the AI trip recap, and download either a print-ready editorial **PDF** dossier (dynamically loaded via `jsPDF`) or a unified, formula-safe **CSV** workbook covering the full trip.
- **Enhanced Tasks Checklist**: Create, edit, complete, filter (`All`, `Open`, `Done`, `Mine`), and delete tasks with priority levels, due dates, and assignees.
- **Overview Activity Feed & Unread Tab Indicators**: Client-side recent activity feed synthesized from live trip listeners (clickable to jump to the relevant tab), AI trip recap card, and per-trip/per-user unread tab dots persisted in `localStorage`.
- **Trip Settings & Live Countdown**: Admins can edit trip name, destination, dates, budget, group limit, and status, or reset the invite link (cancelled trips are clearly locked as read-only). The header shows a live countdown based on trip dates.
- **Group Chat & Safe Document Links**: Real-time message thread ordered server-side, plus categorized external document links (`flight`, `hotel`, `excursion`, `general`) validated to allow only `http://` and `https://` URLs.
- **Resilient Sync & Direct Route Handling**: Direct `/trips/:tripId` links show dedicated loading and unavailable states, and real-time listener errors surface inline recovery banners with reload actions.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS 4, Motion (`motion/react`), Lucide icons, `date-fns`, `jspdf` (dynamically imported for PDF export)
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
│   ├── ExportTripModal.tsx           # Preview modal for full trip PDF/CSV export
│   ├── JoinTripView.tsx              # /join/:inviteCode preview, existing-member check, atomic join
│   ├── Modal.tsx                     # Accessible modal dialog
│   ├── Toast.tsx                     # Toast notifications
│   ├── TripDetail.tsx                # Trip header, countdown, unread dots, activity feed, AI recap, member controls, 9 tabs
│   ├── TripSettingsModal.tsx         # Edit trip details/dates/status and rotate invite links
│   └── trip/
│       ├── BookingsTab.tsx           # Reservations & confirmation codes with copy button
│       ├── ChatTab.tsx               # Group messaging
│       ├── DocumentsTab.tsx          # Safe external document links
│       ├── ExpensesTab.tsx           # Equal/exact/percentage splits, SVG spend chart, settlements, CSV export
│       ├── ItineraryTab.tsx          # Day-by-day builder, AI draft helper, .ics export
│       ├── PackingTab.tsx            # Categorized checklist with AI starter generator
│       ├── PollsTab.tsx              # Voting polls (atomic votes.<uid> field-path updates)
│       └── TasksTab.tsx              # Shared checklist with assignees and priorities
├── lib/
│   ├── calendar.ts                   # .ics export generator
│   ├── countdown.ts                  # Trip countdown calculator
│   ├── expenses.ts                   # Equal/exact/percentage splits, category totals, settlements, expenses CSV
│   ├── exportTrip.ts                 # Unified trip summary CSV & print-ready jsPDF dossier exporter
│   ├── firebase.ts                   # Firebase init, normalizeData(), handleFirestoreError()
│   ├── security.ts                   # URL sanitizer, invite code generator, initials helper
│   ├── utils.ts                      # Tailwind class merge helper
│   └── *.test.ts                     # Unit tests (planning, export, firebase, utils)
└── services/
    ├── geminiService.ts              # Authenticated fetch wrapper for /api/ai/*
    └── geminiService.test.ts         # Mocked API client & auth-header tests
docs/
└── FIRESTORE_INDEXES.md              # Required Firestore composite indexes
firestore.rules                       # Zero-trust security rules (ESLint-verified)
firebase-blueprint.json               # Synchronized schema blueprint
DESIGN.MD                             # Design system specification
SKILLS.MD                             # AI and architecture reference
walkthrough.md                        # Audit & verification summary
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
npm run test        # Run Vitest unit tests (5 files, 27 tests)
npm run format      # Format codebase with Prettier
npm run format:check # Verify Prettier formatting
npm run build       # Build frontend production bundle into dist/
npm run start       # Run production server (node server.ts)
```

## Firestore Collections & Security

Collections defined in `firebase-blueprint.json` and enforced by `firestore.rules` (with zero-trust active-participant verification across subcollections):

- `/users/{userId}` — Private user profiles (`get` restricted to owner; `list` disabled).
- `/invites/{inviteCode}` — Minimal non-PII trip preview keyed by unguessable code (`get` for signed-in users; `list` disabled; atomic increment on join and decrement on member leave).
- `/trips/{tripId}` — Trip record restricted to `adminId` and `participantIds`. Non-members may only join atomically with the active matching `inviteCode` while in `planning` and below capacity. Non-admin members may leave atomically, removing their participant doc and decrementing counts; admins cannot force-enroll members and cannot edit cancelled trips.
- `/trips/{tripId}/participants/{userId}` — Member roster; joining forces `role: 'member'`, `status: 'joined'`, `paid: false`, `amountPaid: 0`. Admins can remove non-admin members and non-admin owners can self-delete when leaving atomically.
- `/trips/{tripId}/itinerary/{itemId}` — Day-by-day activities.
- `/trips/{tripId}/bookings/{bookingId}` — Flight, hotel, train, car, and activity reservations with confirmation codes.
- `/trips/{tripId}/packing/{itemId}` — Shared packing checklist items with quantity, category, packed status, and optional assignee (`in participantIds`).
- `/trips/{tripId}/polls/{pollId}` — Group polls (vote updates restricted strictly to the caller's own UID key in `votes`, with non-empty string validation up to 40 characters).
- `/trips/{tripId}/expenses/{expenseId}` — Shared expense ledger supporting `equal`, `exact`, and `percentage` splits (`splitType`, `splitValues`).
- `/trips/{tripId}/settlements/{settlementId}` — Recorded manual reimbursements.
- `/trips/{tripId}/tasks/{taskId}` — Checklist items with priority and optional assignee.
- `/trips/{tripId}/messages/{messageId}` — Group chat messages ordered by `createdAt` ascending.
- `/trips/{tripId}/documents/{docId}` — Categorized `http(s)` document links.

Note that this repository does not include `firebase.json` or `firestore.indexes.json`; create the required composite index listed in [docs/FIRESTORE_INDEXES.md](docs/FIRESTORE_INDEXES.md) in the Firebase Console if prompted.

## License

This project is licensed under the Apache-2.0 License.
