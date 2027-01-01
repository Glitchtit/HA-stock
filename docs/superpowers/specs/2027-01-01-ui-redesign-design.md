# Stock UI redesign: "Quiet packaging" (B1)

Mockups: https://claude.ai/artifact/P1Qb7w9CrN2KPkTFCpow7f (top two rows are the approved direction).

## Why

The UI should feel modern, vibrant and deliberate, with its own graphics. Today it reads as
generic: emoji as icons, trapezoid tabs, the same emerald header on every group, a strip of store
chips on every shopping row, a stack of unrelated coloured buttons in the product view.

## Decided with Thomas

- Direction B (packaging), toned down to B1: colour only in group header strips, counts and Scan.
- Product photos on white tiles. Drawn packs only where a product has no photo.
- Bottom navigation on phones; store summary in place of chips; new full-screen product view.
- A real desktop layout.

## Approaches considered

- Shelves (products on drawn shelves): most custom, but hides names and loses swipe. Rejected.
- Jars (overview first): calm, but an extra tap to reach any product. Rejected.
- Packaging: keeps list, names and gestures. Chosen; B1 over B2 (deep tones), which lost vibrancy.

## Look

- Ground `#140c1a`, surface `#20142a`, raised `#35233f`, line `#4b3657`, secondary text `#b9abc4`. (Darkened 2027-01-02: the first palette was too pastel.)
- Group colours `#a93510`, `#a31d5a`, `#0a6658`, `#1c4f9f`, always with white text; counts are white.
- Pack drawings have natural colours of their own, with a darker side and a highlight (changed 2027-01-02).
  A group's colour and pack drawing come from its aisle (`aisles.js`), so they never shuffle.
- Action colour `#ea5410` with dark text: Scan, +1, switches, badges.
- Archivo variable (self-hosted, replaces Space Grotesk and Inter here); widened 800 for headings.
- One drawn icon set and one drawn pack set as React SVG components. No emoji in the interface.
  Set emoji stay: they are data from Storage.

## Screens

- **Stock:** sticky group headers with pack art, favourite star and collapse; location tabs fit one
  row and scroll if there are more. Swipe, long-press and drag-to-open stay exactly as they are.
- **Shopping:** store summary line opens Compare stores. Rows name only what is unusual: out of
  stock, low, missing at the best store. Tapping a row reveals Only this brand, Remove and the
  variant choices. Quick add, sets, recommendations, suggestions, recurring, print all stay.
- **Compare stores:** coverage bar per store and what it lacks or has no data for. An unknown is
  never shown as missing.
- **Use soon:** grouped Past date, Next two days, This week, Later.
- **Product:** big -/+, then Open 1, Consume all, Spoiled; Keep in stock switch, including the
  "parent is kept" state; Add to shopping list.
- **Scan menu, scanners, receipt, dialogs, toasts, loading and error screens:** restyled, same logic.

## Desktop

- From 768 px: left rail with Scan, Stock, Use soon, Shopping. Group columns follow the width.
- From 1100 px: the shopping list is docked on the right; opening a product swaps that panel.
- Rows show -/+ on hover and keyboard focus, because swipe needs touch.

## Motion

Only in answer to an action: panels slide from where they live, counts tick, a ticked row settles.
No entrance animation on load. All of it off under `prefers-reduced-motion`.

## Limits

- Stock only. The shared design system and the other add-ons keep their current look.
- No API, data or scan-logic changes, no new dependencies. Existing tests keep passing.
- New logic (store summary, group look) goes in small tested files next to the existing helpers.
- Ships as 3.0.0 with a changelog entry and a new README screenshot.
