# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

### Documentation

- Synced `README.md`, `docs/FIRESTORE_INDEXES.md`, `DESIGN.MD`, and `SKILLS.MD` with the current repository contents and verified test/lint results (`npm test`: 7 passed across 3 files; `npm run lint`: passed).
- Updated Node.js prerequisites in `README.md` to reflect Vite 8 (`^20.19.0 || >=22.12.0`) and Vitest 5 (`^22.12.0 || ^24.0.0 || >=26.0.0`) engine requirements, and removed the unused Playwright reference.
- Clarified `README.md` developer commands to include `preview`, `format:check`, and `clean`, and documented that document management stores external URLs rather than binary file uploads.
- Audited `docs/FIRESTORE_INDEXES.md` against actual queries in `src/App.tsx`, separating the single required `trips` composite index from unused/optional index examples and clarifying that `messages` is a subcollection ordered by a single field.
- Expanded `DESIGN.MD` with typography tokens and CSS utility classes from `src/index.css`.
- Corrected `SKILLS.MD` to accurately describe `geminiService.ts` retry/timeout behavior, `CreateTripModal` input wiring, and `APP_CONFIG` values.
- Documented known current MVP limitations and drift in `README.md` (invite routing/join rules, client-side payment writes, `participants` create rule, browser-side Gemini call, static itinerary/deadline placeholders, missing `participantIds` in `firebase-blueprint.json`, duplicate `VITE_FIREBASE_*` lines in `.env.example`, and placeholder `<title>` in `index.html`).

## [1.6.0] - 2026-05-06

### Upgraded & Security Hardened

- **Dependency Audit**: Eliminated vulnerability advisories reported at the time across transitive dependencies (`vite`, `esbuild`, `qs`, `@grpc/grpc-js`, `body-parser`, `protobufjs`, `ws`, `nanoid`, etc.).
- **Vite & Tooling Upgrades**: Upgraded Vite, ESLint, TypeScript, and devDependencies to compatible stable releases.
- **Zero Build Warnings**: Fixed Rollup static/dynamic import conflict by moving Firestore transaction helpers to top-level imports, and updated `vite.config.ts` to `import.meta.dirname`.

### Added & Improved Features

- **Real-Time Document Management**: Implemented real-time external document link creation, categorized display (`flight`, `hotel`, `excursion`, `general`), and deletion controls adhering to `firestore.rules` and `firebase-blueprint.json`.
- **Task Deletion**: Added task deletion capabilities for task creators and trip administrators.
- **AI Model Upgrade**: Updated Gemini integration to `gemini-2.0-flash` with fallback environment variable support.
- **Automated Test Suite**: Added Vitest unit tests covering `cn()`, `normalizeData()`, and mocked `getTripRecommendations()` (`src/lib/utils.test.ts`, `src/lib/firebase.test.ts`, `src/services/geminiService.test.ts`).
- **Design Specifications**: Added `DESIGN.MD` and `SKILLS.MD` documentation files.

## [1.5.0] - 2026-05-06

### Added

- **Zero-Trust Visibility**: Implemented server-side trip filtering using `participantIds` array to ensure users only see missions they are authorized to access.
- **Concurrency Safety**: Hardened the `joinTrip` transaction logic with atomic check-then-act patterns to prevent duplicate memberships and overselling group capacity.
- **Server-Side Ordering**: Migrated message history sorting to the Firestore query layer for improved performance and temporal consistency.
- **Indexing Strategy**: Documented Firestore composite index requirements in `docs/FIRESTORE_INDEXES.md`.
- **Operational Reliability**: Added proactive date validation for task creation and a "Skip AI" manual entry fallback for the trip creation flow.
- **Security & Sanitization**: Enhanced prompt injection protection for Gemini recommendations and implemented more restrictive Firestore rules for participant identity verification.
- **Structured Observability**: Added transaction-level console logging to help diagnose failures in the joining process.

## [1.4.0] - 2026-05-06

### Fixed & Hardened

- **Security**: Migrated Gemini API key to standard Vite environment variables (`VITE_GEMINI_API_KEY`) and removed `define` config exposure.
- **Scalability**: Implemented denormalized `participantCount` on Trip documents to optimize capacity checking and transaction performance.
- **Data Consistency**: Standardized database creation/updates to use Firestore's `serverTimestamp()` instead of heterogeneous client-side clocks.
- **Robustness**: Enhanced `normalizeData` with recursive deep-normalization support for nested Firestore documents.
- **Resilience**: Added retry logic and timeout controller setup for the Gemini recommendation service.
- **Reliability**: Hardened `AuthContext` with error handling to prevent hanging loading states during Firestore sync failures.
- **Safety**: Added `isValid` date checks for UI-rendered mission objectives.
- **Architecture**: Centralized application parameters (budget/group limits, insurance pricing, retry attempts) into `src/constants.ts`.

## [1.3.0] - 2026-05-06

### Added

- **Mission Checklist**: New task management system for trip objectives with real-time sync.
- **Capacity-Aware Joining**: "Join Initiative" functionality using Firestore transactions to enforce `groupSize` limits.
- **Admin Lock State**: Ability for trip creators to "Finalize Bookings," locking the mission state and preventing new joins.
- **Standardized Data Layer**: Added `normalizeData` utility to cross-convert Firestore Timestamps and epoch numbers.
- **Centralized Error Handling**: Standardized Firestore error shapes for better debugging and UI feedback.
- **Environment Variable Secrets**: Added support for Firebase configuration via `VITE_FIREBASE_*` environment variables.

### Improved

- **AI Resilience**: Updated Gemini integration with `gemini-flash-latest` alias (later changed to `gemini-2.0-flash` in 1.6.0), 15s timeout setup, and input sanitization.
- **Security Hardening**: Enforced strict integer bounds on `groupSize` (1-50) and immutable field protection in Firestore rules.
- **UI Consistency**: Enhanced trip headers with capacity status and synchronized date formatting across views.

## [1.2.0] - 2026-05-06

### Added

- "View Policy Details" link to Insurance Upsell Modal and Banners.
- Editorial-grade UI design system (visible grids, atmosphere backgrounds, micro-labels).
- Toast notification system for success and error states.
- Staggered entrance animations for Dashboard and Chat.
- Lazy initialization for Gemini AI service.

### Fixed

- Fixed duplicate `vite` dependency in `package.json`.
- Fixed message synchronization logic using Firestore `serverTimestamp`.
- Improved typesafety across the application.
- Optimized Firestore queries for message threads.
- Replaced `alert` and `window.location` with modern equivalents.

## [1.1.0] - 2026-05-06

### Added

- **Trip Insurance Upsell**: Integrated a "Protection" flow allowing users to opt for trip insurance during the payment phase.
- **Participant Insurance Staking**: Firestore schema updated to track insurance status per participant.

## [0.9.0] - 2026-05-06

### Added

- **Gemini AI Integration**: Implemented `geminiService` to provide smart destination recommendations during trip creation.
- **Real-time Coordination**: Added trip-specific group chat functionality.
- **Document Management**: UI for sharing and viewing trip document links like boarding passes.

## [0.8.0] - 2026-05-06

### Added

- **Firebase Infrastructure**: Provisioned Firestore and Auth.
- **Core UI**: Implemented Dashboard, Trip Discovery, and detailed Trip view with motion animations.
- **Security Rules**: Deployed hardened Firestore rules following ABAC principles.

## [0.5.0] - 2026-05-06

### Added

- Initial project scaffolding with React, Vite, and Tailwind CSS.
