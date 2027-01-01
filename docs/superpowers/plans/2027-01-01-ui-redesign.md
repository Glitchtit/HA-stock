# Stock UI redesign Implementation Plan

> **For agentic workers:** executed natively in one session (superpowers:executing-plans). Steps use checkbox syntax.

**Goal:** Restyle all of Stock to the approved B1 mockups, with a desktop layout.
**Architecture:** The dark greys in `tailwind.config.js` become the plum ramp, so every screen shifts at once; screens are then reworked in place in `App.jsx` (tests read that file as text, so handlers and component names stay). New drawn graphics, shared sheet and pure helpers get their own small files.
**Tech Stack:** React 18, Tailwind 3, Vite, node --test. No new dependencies.
**Spec:** `docs/superpowers/specs/2027-01-01-ui-redesign-design.md`

## Global constraints

- No API, scan-routing or swipe-logic changes. English UI, Finnish data. No emoji in the interface except set emoji from Storage.
- Rail from 768 px, docked shopping list from 1100 px. Touch targets 44 px. Reduced motion respected.

## Review focus

- A store with no verdict on a product must read "no data", never "missing".
- A list with only notes, or no store data, shows no store summary.
- An unknown product group still gets a stable colour and a drawing.
- More locations than fit must scroll, not squash.
- Tapping -/+ on a hybrid touch laptop must not also open the product.

## Tasks

- [x] 1. `src/storeCoverage.js` `storeCoverage(list, productById) -> { total, stores: [{store_id, name, carried, missing[], unknown[]}] }`; `src/groupLook.js` `groupLook(name) -> {color, pack}`, `locationIcon(name) -> icon`; `openedCount` from `stockFormat.js`. Tests first.
- [x] 2. Palette, Archivo, `components/Graphics.jsx` (`Icon`, `Pack`), `components/Sheet.jsx`.
- [x] 3. Shell: rail, bottom nav, tabs, groups, rows, column split.
- [x] 4. Product view and keep dialog.
- [x] 5. Shopping list, compare stores, quick add, Use soon.
- [x] 6. Scan menu, scanners, recents, print picker, receipt, modals, toasts, loading and error screens.
- [x] 7. Run against a mock Storage at 390, 820, 1280 and 1920 px; fix; changelog, version, README shot, docs.
