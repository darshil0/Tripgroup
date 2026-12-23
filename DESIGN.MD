---
title: Tripgroup Design System
description: Design system tokens, typography, and component patterns implemented in Tripgroup.
version: 2.1.0
owner: Design & Engineering
tags:
  - design-system
  - react
  - tailwindcss
  - dark-mode
---

# Tripgroup Design System

Tripgroup uses a dark editorial aesthetic with high-contrast serif headlines, monospaced metadata labels, translucent glass containers, subtle hairline grid overlays, and warm orange-terracotta accents. Design tokens and utility classes are defined in `src/index.css`.

## Design Principles

1. **Editorial Contrast**: Italic serif display titles (`Playfair Display`) paired with tabular monospaced metadata (`JetBrains Mono`) and clean `Inter` body copy.
2. **Layered Dark Surfaces**: Translucent glass cards (`glass-card`) floating over a `#050505` canvas with atmospheric radial gradients and a 48px hairline grid pattern.
3. **Accessible & Expressive Motion**: Clear `focus-visible` orange outlines on interactive controls, `prefers-reduced-motion` safeguards for floating animations, and smooth transitions powered by `motion/react`.

## Color Palette

| Token            | Value                          | Source in `src/index.css`         |
| :--------------- | :----------------------------- | :-------------------------------- |
| Brand Primary    | `#FF6321`                      | `--color-brand`                   |
| Background       | `#050505`                      | `body` (`bg-[#050505]`)           |
| Surface Card     | `rgba(255, 255, 255, 0.04)`    | `.glass-card` (`bg-white/[0.04]`) |
| Border           | `rgba(255, 255, 255, 0.10)`    | `.glass-card` (`border-white/10`) |
| Text Main        | `#FFFFFF`                      | `body` (`text-white`)             |
| Text Muted       | `rgba(255, 255, 255, 0.4–0.6)` | `text-white/40`, `text-white/60`  |
| Atmosphere Glow  | `rgba(255, 99, 33, 0.14)`      | `.atmosphere` radial gradient     |
| Secondary Accent | `rgba(56, 189, 248, 0.04)`     | `.atmosphere` bottom-right glow   |

## Typography

Loaded from Google Fonts in `src/index.css`:

- **Sans (`--font-sans`)**: `Inter` (weights 300, 400, 500, 600) — body copy and controls.
- **Serif (`--font-serif`)**: `Playfair Display` (weights 600, 700, 900, italic 600/700) — editorial display titles.
- **Mono (`--font-mono`)**: `JetBrains Mono` (weights 400, 500) — metadata, countdowns, dates, timestamps, and tabular amounts.

## CSS Utility Classes (`src/index.css`)

- `.glass-card`: `bg-white/[0.04] border border-white/10 rounded-2xl transition-colors duration-200`.
- `.text-gradient`: White-to-faded-white horizontal gradient clipped to text.
- `.atmosphere`: Multi-point radial gradient backdrop (`pointer-events-none`) using brand orange and subtle sky-blue highlights.
- `.border-grid`: Subtle `48px × 48px` hairline grid background.
- `.editorial-title`: `font-serif italic tracking-tight leading-[1.05]` with `text-wrap: balance`.
- `.micro-label`: `font-mono text-[11px] tracking-[0.06em] text-white/50`.
- `.field-label`: `block text-xs font-medium text-white/60 mb-1.5`.
- `.field-input`: Dark translucent form input/select/textarea with `focus:border-brand` styling.
- `.custom-scrollbar`: Thin (`5px`) dark-theme WebKit scrollbar styling.
- `.animate-float`: Gentle `6s` vertical floating keyframe animation (disabled under `prefers-reduced-motion: reduce`).

## Modular Components (`src/components/`)

- **Landing (`src/App.tsx`)**: Full-viewport hero with atmospheric backdrop, display wordmark, inline auth error messaging, and Google sign-in button.
- **Dashboard (`src/App.tsx`)**: Top header bar with trip creation and sign-out actions, responsive 1–3 column grid of trip `glass-card` items, live countdowns, inline listener error recovery, and dedicated loading/unavailable states for direct `/trips/:tripId` URLs.
- **JoinTripView (`src/components/JoinTripView.tsx`)**: Focused invite preview card for `/join/:inviteCode` showing trip metadata, existing-member detection (**Open trip**), auth errors, and atomic join button.
- **TripDetail (`src/components/TripDetail.tsx`)**: Editorial header banner with countdown card, **Export**, **Copy invite**, and **Settings** actions, inline listener error banner, sticky 9-tab navigation (`Overview`, `Itinerary`, `Bookings`, `Packing`, `Polls`, `Expenses`, `Tasks`, `Chat`, `Docs`) with unread dot indicators, AI trip recap card, recent-activity feed, and inline-confirmed member removal / leave-trip controls.
- **Trip Feature Tabs (`src/components/trip/`)**: `ItineraryTab` (day-by-day schedule, AI draft modal, `.ics` export), `BookingsTab` (reservation cards with monospaced copyable confirmation codes), `PackingTab` (categorized checklist, readiness bar, AI starter modal), `PollsTab` (voting cards with animated bar fills), `ExpensesTab` (KPI summary strip, pure-SVG category spend donut chart + progress bars, equal/exact/percentage splits, ledger CSV export, member balances, suggested settlements), `TasksTab` (filterable checklist with priority and assignees), `ChatTab` (real-time thread), and `DocumentsTab` (categorized `http(s)` links).
- **Modals & Primitives**: `Modal`, `CreateTripModal`, `ExportTripModal` (item count preview, optional AI recap toggle, PDF dossier and CSV download actions), `TripSettingsModal` (including cancelled-trip read-only notice and invite rotation), `Toast` (fixed bottom-center notifications), and `ErrorBoundary`.
- **Print-Ready PDF Dossier (`src/lib/exportTrip.ts`)**: Uses a light editorial paper layout (white background, `#121214` ink, `#FF6321` terracotta accents, obsidian header banner, serif italic section headings, monospaced tabular numbers, and horizontal spend bars) for readable printing without excessive dark ink.
