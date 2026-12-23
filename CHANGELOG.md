# Changelog

All notable changes to this project will be documented in this file.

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
