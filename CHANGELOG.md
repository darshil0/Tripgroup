# Changelog

All notable changes to this project will be documented in this file.

## [2.1.0] - 2026-12-22

### Added

- **Full Trip Summary Export (`src/lib/exportTrip.ts`, `src/components/ExportTripModal.tsx`)**: Added an **Export** button in the trip header opening a preview modal with counts of included records and an optional AI recap toggle. Downloads either a print-ready editorial **PDF** dossier (dynamically loaded via `jsPDF` with pagination, KPI strip, spend bars, and normalized Latin-1 text) or a unified RFC-4180 **CSV** workbook with spreadsheet formula-injection neutralization.
- **Bookings & Confirmations (`src/components/trip/BookingsTab.tsx`)**: Added reservation cards for flights, hotels, trains, car rentals, and activities with provider info, date/times, location, cost, notes, type filters, and monospaced confirmation codes with one-click copy feedback.
- **Shared Packing List & AI Starter Generator (`src/components/trip/PackingTab.tsx`)**: Added categorized packing items (`clothing`, `toiletries`, `documents`, `electronics`, `gear`, `other`) with progress bar, quantity, member assignment, filters (`All`, `Unpacked`, `Packed`, `Mine`), and AI starter suggestions with single-add or batch **Save all**.
- **New AI Endpoints (`server.ts`, `src/services/geminiService.ts`)**: Added authenticated, rate-limited `POST /api/ai/packing` and `POST /api/ai/summary` routes using `gemini-helium` (`ai.interactions.create`, `store: false`, structured JSON schemas, strict output sanitization, and `502` parse guards).
- **Member Removal & Leave-Trip Controls (`src/components/TripDetail.tsx`, `firestore.rules`)**: Added inline-confirmed admin removal for non-admin travelers and non-admin self-leave controls using atomic `writeBatch` updates across `trips`, `participants`, and `invites` (when present and consistent).
- **Flexible Expense Splitting, Spend Chart & CSV Export (`src/lib/expenses.ts`, `src/components/trip/ExpensesTab.tsx`)**: Added **equal**, **exact dollar**, and **percentage** split modes (with live remaining-balance validation, largest-remainder penny rounding, and even-distribution quick fill), a pure-SVG category spend donut chart with progress bars, and formula-safe expense ledger CSV download.
- **Overview Activity Feed, AI Recap Card & Unread Tab Indicators (`src/components/TripDetail.tsx`)**: Synthesized a clickable recent-activity feed client-side from live listeners (zero extra DB reads), added an AI trip recap card on Overview, and added per-trip/per-user unread tab dots stored in `localStorage`.

### Changed & Hardened

- **Zero-Trust Firestore Rules & Blueprint (`firestore.rules`, `firebase-blueprint.json`)**: Added `packing` and `bookings` collections, extended `expenses` with `splitType` and `splitValues`, added atomic non-admin leave-trip and invite decrement rules, enforced active-participant status validation (`isActiveParticipantDoc`), prevented admin force-enrollment, validated cross-member IDs against `participantIds`, and verified invite-to-trip field consistency.
- **Expanded Tests (`src/lib/planning.test.ts`, `src/services/geminiService.test.ts`)**: Added coverage for exact/percentage splits, category totals, expenses CSV escaping, unified trip summary CSV export, `getSuggestedPacking`, and `getTripSummary` (5 test files, 27 tests passing).

## [2.0.1] - 2026-12-22

### Security & Hardening

- **Authenticated AI Routes & Rate Limiting (`serverAuth.ts`, `server.ts`, `src/services/geminiService.ts`)**: Added RS256 Firebase ID token verification against cached Google public certificates (`aud`, `iss`, `sub`, `exp`, `iat`, `auth_time`) and per-user rate limiting (20 requests/minute) on `/api/ai/recommendations` and `/api/ai/itinerary`. Updated client calls to send `Authorization: Bearer <idToken>` and fail cleanly when signed out.
- **Hardened Firestore Rules (`firestore.rules`)**: Verified `invites/{code}.active == true` on trip joins, `trips/{tripId}.inviteCode == inviteCode` on invite count increments, `groupSize >= participantCount` and consistent member counts on admin/join updates, removed owner `status` edits on `participants/{userId}`, and validated poll vote values as non-empty strings (max 40 characters).
- **Dependency Overrides (`package.json`)**: Added same-major overrides for `proxy-addr`, `body-parser`, `ws`, `protobufjs`, `browserslist`, `baseline-browser-mapping`, `source-map-js`, `@grpc/grpc-js`, `websocket-driver`, `@babel/core`, and `@babel/core>semver`. `bun audit` now reports 0 vulnerabilities across 499 packages.

### Fixed

- **Existing Members on Invite Links (`src/components/JoinTripView.tsx`)**: Current trip members opening a reset, full, or closed invite link now see an **Open trip** button instead of a disabled join action.
- **Concurrent Poll Voting (`src/components/trip/PollsTab.tsx`)**: Switched from full-map replacement to atomic field-path updates (`votes.<uid>`) and validated the selected option exists.
- **Async Listener Recovery (`src/App.tsx`, `src/components/TripDetail.tsx`)**: Caught `onSnapshot` errors into component state with inline recovery banners and reload actions rather than throwing uncaught inside async callbacks.
- **Sign-In Error Handling (`src/App.tsx`, `src/components/JoinTripView.tsx`)**: Handled rejected Google sign-in popup promises gracefully and surfaced `authError` on the invite screen.
- **Validation & Edge Cases**: Validated expense and trip dates (`isValid(parseISO(...))`), guarded empty participant lists in `ExpensesTab`, clamped finite budgets in `CreateTripModal`, validated settlement inputs, preserved `$0` cost estimates when editing itinerary items, reset AI modal state from the empty-state button, handled missing legacy invite docs and cancelled trips in `TripSettingsModal`, added JSON `404` handling for unknown `/api/*` paths, wrapped AI `JSON.parse` with clean `502` responses, and added loading/unavailable screens for direct `/trips/:tripId` routes.
- **Formatting & Tests**: Added `.aistudio` to `.prettierignore`, formatted all repository files, added `serverAuth.test.ts`, expanded `src/services/geminiService.test.ts` (5 test files, 20 tests passing), and documented findings and verification traces in `walkthrough.md`.

## [2.0.0] - 2026-12-22

### Added

- **Full-Stack Server & Gemini Interactions API Proxy (`server.ts`)**: Added an Express server hosting Vite middleware in development and exposing `/api/ai/recommendations` and `/api/ai/itinerary` using `@google/genai` (`^2.4.0`) and `gemini-helium` (`ai.interactions.create`, `store: false`, structured JSON schemas, exponential backoff retries).
- **Working Invite Flow (`/join/:inviteCode`)**: Added `JoinTripView`, secret invite code generation (`src/lib/security.ts`), minimal `/invites/{inviteCode}` preview docs, and atomic `writeBatch` joining with admin link reset support.
- **Day-by-Day Itinerary Builder (`ItineraryTab`)**: Added CRUD for trip stops grouped by day, in-trip AI itinerary drafting with one-click save, and `.ics` calendar export (`src/lib/calendar.ts`).
- **Group Voting Polls (`PollsTab`)**: Added date, destination, and general polls with atomic per-user voting, live percentage bars, close/reopen, and delete controls.
- **Manual Expense Splitting & Settlements (`ExpensesTab`)**: Added shared expense CRUD with equal splits, live per-member balance calculations, minimal suggested settlement matching (`src/lib/expenses.ts`), and recorded manual settlement history.
- **Enhanced Tasks (`TasksTab`)**: Added task editing, priority levels (`low`, `medium`, `high`), assignees, due dates, and filter controls (`All`, `Open`, `Done`, `Mine`).
- **Trip Settings & Live Countdown**: Added `TripSettingsModal` for editing trip name, destination, start/end dates, budget, group limit, status, and invite links, plus dynamic departure countdown (`src/lib/countdown.ts`).
- **Modular Frontend & UI Primitives**: Split monolithic `App.tsx` into focused components (`ErrorBoundary`, `Modal`, `Toast`, `CreateTripModal`, `TripSettingsModal`, `JoinTripView`, `TripDetail`, and `src/components/trip/*`) while preserving the dark editorial aesthetic.
- **Unit Tests**: Added `src/lib/planning.test.ts` covering expense splitting, settlements, countdown, `.ics` export, and security helpers; updated `src/services/geminiService.test.ts` for the `/api/ai/*` client.

### Changed & Hardened

- **Firestore Security Rules & Blueprint**: Updated `firebase-blueprint.json` and `firestore.rules` for all 11 collections with strict schema checks, `email_verified` gating on writes, owner-only `/users/{userId}` reads, secret-code invite joins, per-UID poll vote isolation, and `https?://` validation on document links. Enabled `@firebase/eslint-plugin-security-rules` in `eslint.config.js`.
- **Metadata & Environment**: Updated `metadata.json` (`MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`), `index.html` title/meta tags, `.env.example`, and `package.json` scripts (`dev` via `tsx server.ts`, `start` via `node server.ts`).
- **Removed Simulated Payments**: Replaced the old client-side `Pay Now` toggle with the honest manual expense ledger and settlement tracker.

## [1.6.0] - 2026-05-06

### Upgraded & Security Hardened

- **Dependency Audit**: Eliminated vulnerability advisories reported at the time across transitive dependencies.
- **Vite & Tooling Upgrades**: Upgraded Vite, ESLint, TypeScript, and devDependencies to compatible stable releases.
- **Zero Build Warnings**: Moved Firestore transaction helpers to top-level imports and updated `vite.config.ts` to `import.meta.dirname`.

### Added & Improved Features

- **Real-Time Document Management**: Added categorized external document links (`flight`, `hotel`, `excursion`, `general`) with deletion controls.
- **Task Deletion**: Added task deletion for task creators and trip administrators.
- **Automated Test Suite**: Added initial Vitest unit tests (`cn`, `normalizeData`, and mocked Gemini service).
- **Design Specifications**: Added `DESIGN.MD` and `SKILLS.MD`.

## [1.5.0] - 2026-05-06

### Added

- Zero-trust `participantIds` trip filtering, transactional joining, server-side message ordering, and `docs/FIRESTORE_INDEXES.md`.

## [1.4.0] - 2026-05-06

### Fixed & Hardened

- Centralized `src/constants.ts`, standardized `serverTimestamp()`, recursive `normalizeData`, and `AuthContext` error handling.

## [1.3.0] - 2026-05-06

### Added

- Mission checklist, capacity checks, admin finalize state, `normalizeData`, and centralized Firestore error formatting.

## [1.2.0] - 2026-05-06

### Added

- Editorial dark design system, toast notifications, motion animations, and insurance policy link.

## [0.5.0] - 2026-05-06

### Added

- Initial project scaffolding with React, Vite, and Tailwind CSS.
