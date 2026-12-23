---
title: Tripgroup Design System
description: Design system tokens, typography, and component patterns implemented in Tripgroup.
version: 1.1.0
owner: Design & Engineering
tags:
  - design-system
  - react
  - tailwindcss
  - dark-mode
---

# Tripgroup Design System

Tripgroup uses a dark editorial aesthetic with high-contrast serif headlines, monospaced micro-labels, translucent glass containers, subtle grid overlays, and vibrant orange-terracotta accents. Design tokens and utility classes are defined in `src/index.css`.

## Design Principles

1. **Editorial Contrast**: Large italic serif titles (`Playfair Display`) paired with wide-tracked uppercase monospaced labels (`JetBrains Mono`) and clean `Inter` body text.
2. **Layered Dark Surfaces**: Translucent glass cards (`glass-card`) floating over a `#050505` canvas with atmospheric radial gradients and a 40px grid pattern.
3. **Expressive Motion**: Smooth mount/exit transitions, hover elevation, and floating empty-state icons powered by `motion/react`.

## Color Palette

| Token            | Value                          | Source in `src/index.css` / `src/App.tsx` |
| :--------------- | :----------------------------- | :---------------------------------------- |
| Brand Primary    | `#FF6321`                      | `--color-brand`                           |
| Background       | `#050505`                      | `body` (`bg-[#050505]`)                   |
| Surface Card     | `rgba(255, 255, 255, 0.05)`    | `.glass-card` (`bg-white/5`)              |
| Border           | `rgba(255, 255, 255, 0.1)`     | `.glass-card` (`border-white/10`)         |
| Text Main        | `#FFFFFF`                      | `body` (`text-white`)                     |
| Text Muted       | `rgba(255, 255, 255, 0.4–0.5)` | `text-white/40`, `text-white/50`          |
| Atmosphere Glow  | `rgba(255, 99, 33, 0.15)`      | `.atmosphere` radial gradient             |
| Secondary Accent | `rgba(33, 150, 243, 0.05)`     | `.atmosphere` bottom-right glow           |

## Typography

Loaded from Google Fonts in `src/index.css`:

- **Sans (`--font-sans`)**: `Inter` (weights 300, 400, 500, 600) — body copy and controls.
- **Serif (`--font-serif`)**: `Playfair Display` (weights 700, 900, italic 700) — editorial display titles.
- **Mono (`--font-mono`)**: `JetBrains Mono` (weights 400, 500) — micro-labels, metadata, timestamps, and prices.

## CSS Utility Classes (`src/index.css`)

- `.glass-card`: Translucent `bg-white/5` container with `backdrop-blur-md`, `border-white/10`, `rounded-2xl`, and transition rules.
- `.text-gradient`: White-to-faded-white horizontal gradient clipped to text.
- `.atmosphere`: Multi-point radial gradient backdrop (`pointer-events-none`) using brand orange and subtle blue highlights.
- `.border-grid`: Subtle 40px × 40px hairline grid background.
- `.editorial-title`: `font-serif italic tracking-tighter leading-[0.85]`.
- `.micro-label`: `font-mono text-[10px] uppercase tracking-[0.4em] text-white/40`.
- `.custom-scrollbar`: Thin (4px) dark-theme WebKit scrollbar styling.
- `.animate-float`: Gentle 6s vertical floating keyframe animation.

## Components (currently inline in `src/App.tsx`)

- **Landing**: Full-viewport hero with atmospheric backdrop, display wordmark, and Google sign-in button.
- **Dashboard**: Greeting header, circular action buttons (create trip, logout), responsive 1–3 column grid of trip `glass-card` items, and empty state.
- **TripDetail**: Editorial header banner with invite/finalize actions, tabbed navigation (`Overview`, `Coordination`, `Documents`), mission checklist, stat cards, insurance banner, progress bar, static itinerary preview, participant list, chat panel, and document link cards.
- **Modals**: Centered dark blurred overlays (`bg-black/60` or `bg-black/80` with `backdrop-blur-xl` / `backdrop-blur-md`) for trip creation, insurance upsell, new task, and new document link.
- **Toast**: Fixed bottom-center pill (`rounded-full`) with info/success/error variants that auto-dismiss after 3 seconds.
