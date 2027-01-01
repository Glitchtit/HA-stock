# Copilot Instructions

## Project Overview

**Stock** is a Home Assistant add-on providing a stock management dashboard. It reads and writes data via the **HA-Storage** REST API (a separate add-on). Features include one-click consume, product grouping, and optional barcode scanning.

## Architecture

Request flow: **HA Ingress → nginx (port 8099) → React SPA / Storage API proxy**.

- The s6-overlay `run` script reads HA add-on options via bashio, renders the nginx config with `envsubst`, and starts nginx.
- nginx serves the built React app from `/var/www/html` and injects the HA ingress path into a `<meta>` tag via `sub_filter`.
- nginx proxy routes:
  - `/api/storage/*` → Storage API (HA-Storage add-on)
  - `/api/scraper/*` → Scraper add-on (for product discovery, optional)
  - `/api/chores/*` → HA-Chores API (shopping-attribution modal, optional)
  - `/api/print/*` → HA-print API (shopping-list receipt printing, optional)
- The React app reads `<meta name="ingress-path">` at startup to prefix all API calls, making URLs work both inside HA ingress and standalone.

The Dockerfile is a **multi-stage build**: Node 20 builds the React frontend, then the HA base image runs nginx.

### Config options

```json
{
  "storage_url": "url?",
  "scraper_url": "url?",
  "chores_url": "str?",
  "print_url": "str?",
  "debug": "bool?"
}
```

Only `debug` has a default (`false`). The four URLs are optional overrides: left empty, the `run` script auto-detects each add-on by container hostname or the Supervisor API, and retries in the background every 30 s until it answers. `localhost:8099` is Stock's own nginx, never Storage. All data access goes through HA-Storage.

## Development Commands

All frontend commands run from `stock/frontend/`:

```bash
npm install        # install dependencies
npm run dev        # dev server
npm run build      # production build to dist/
npm test           # unit tests for the pure helpers in src/*.js (node --test)
```

CI (`.github/workflows/build.yml`) runs `npm ci && npm test` here and builds the add-on image on every pull request.

## Key Conventions

- **Mostly single-file React app**: Most of the UI and API logic lives in `App.jsx`. A few components live in `src/components/` (Graphics, Sheet, HardwareScanInput, ShoppingAttributionModal, ShoppingReconcileModal, WhatsNewModal), and pure, tested helpers live in `src/*.js` (tests in `src/*.test.js`).
- **Look**: dark only. `tailwind.config.js` remaps `gray` to plum and adds `brand.orange` (actions, dark text on it), `group.*` (product group colours), `danger` and `warn`. Shared classes (`.btn-primary`, `.btn-quiet`, `.icon-btn`, `.field`, `.heading`) are in `src/index.css`.
- **Graphics**: no emoji in the interface. Use `Icon` and `Pack` from `components/Graphics.jsx`; `groupLook.js` picks a group's colour and drawing from its Finnish name.
- **Layout**: bottom navigation on phones, left rail from 768 px, shopping list docked from 1100 px (`useLayout`). Dialogs use `components/Sheet.jsx`.
- **Optimistic UI**: Consume/open actions update the UI immediately and roll back on error. Follow this pattern for any new mutations.
- **Ingress-aware URLs**: All API calls use `${INGRESS_PATH}/api/storage/...`. Never hard-code absolute paths — always prefix with the ingress path constant.
- **API keys server-side**: Storage handles auth internally. No API keys are sent or stored by the frontend.
- **Relative base path**: Vite is configured with `base: './'` so all asset references are relative, which is required for HA ingress compatibility.
- **Retry logic**: The frontend health-checks Storage on startup with a loading spinner until the service is available.

## HA Add-on Structure

- The add-on lives in `stock/`, matching the slug in `config.json`.
- `config.json` defines add-on metadata, options schema, and ingress settings.
- `build.json` maps architectures to HA base images for multi-arch Docker builds.

## Versioning and Changelog

When making user-facing changes, **both files must be updated together**:

| File | Field |
|---|---|
| `stock/config.json` | `"version": "X.Y.Z"` |
| `stock/CHANGELOG.md` | New `## X.Y.Z` section |

**CHANGELOG format rules:**
- Use `## x.y.z` as the version heading (no `v` prefix, no dates, no brackets).
- Each change is a single `- ` bullet — concise, user-facing language.
- Newest version goes first, above all previous entries.
- No "Added/Changed/Fixed" category sub-headers.

The version in `config.json` is what Home Assistant displays to users and uses to detect updates. The `CHANGELOG.md` is shown in the add-on details page. **These must always stay in sync.**
