# Decisions — ProiectWeb2 (P39)

<!-- graffino-agentic:begin v1 -->
> Constraints the code must obey. Status: `approved` (obey) · `proposed` (do not
> build on it) · `superseded-by <ID>` (kept to explain old code).
> Adding or changing an entry needs the user's OK (AGENTS.md → The gate).
<!-- graffino-agentic:end -->

## Index
- D-001 · Node.js 22 + Express + React 19/Vite + PostgreSQL 16 (`pg`, raw SQL)
- D-002 · Cookie sessions, CSRF protection, live-DB RBAC, and persistent auth rate limiting
- D-003 · Vitest + Supertest on real PostgreSQL 16, simulated time, Playwright, and GitHub Actions CI
- D-010 · Idempotent INFP data feed worker and Bucharest (`44.4268, 26.1025`) Vrancea seismic event alert & aftershock rule
- D-011 · Local Docker Compose stack and Ubuntu Azure VM (`https://p39-bucuresti.duckdns.org`) behind host-level `caddy.service` (`127.0.0.1:3000:3000`)
- D-012 · Removal of `FIELD.md` on-site field-survey deliverable
- D-013 · Configurable `0.80` geocoding confidence threshold (`GEOCODE_CONFIDENCE_THRESHOLD`) and `auto_matched` map gate
- D-014 · Codified aftershock grouping window, radius, magnitude escalation, and felt intensity thresholds
- D-015 · Non-destructive duplicate candidate flagging via overlapping street-number ranges (`duplicate_group_key`)
- D-016 · MapLibre GL JS with Esri ArcGIS Online raster tiles, custom Service Worker PWA, and repo-only design mocks

---

## D-001 · Node.js 22 + Express + React 19/Vite + PostgreSQL 16 (`pg`, raw SQL)
- **Status:** approved
- **Confirmed:** 2026-12-11
- **Rule:** Build the backend on Node.js 22 + TypeScript + Express REST API hardened with Helmet (CSP/HSTS), Zod payload validation, and OpenAPI/Swagger served at `/api/docs`. Build the frontend on React 19 + TypeScript + Vite SPA. Store data in PostgreSQL 16 accessed via `pg` using raw parameterized SQL only (no ORM), applying sequential SQL migrations on startup and enabling `unaccent` + `pg_trgm` for diacritic-insensitive fuzzy address search. Embed no fallback secrets in code; fail fast on startup in production when required secrets are missing.
- **Why:** Provides explicit SQL control for geospatial/fuzzy address matching and deterministic security posture without ORM opacity.
- **Evidence:** Owner resolution of `Q-001` (`docs/agents/OPEN-QUESTIONS.md`).

## D-002 · Cookie sessions, CSRF protection, live-DB RBAC, and persistent auth rate limiting
- **Status:** approved
- **Confirmed:** 2026-12-11
- **Rule:** Authenticate sessions with `HttpOnly`, `Secure` (in production/HTTPS), `SameSite` cookies paired with CSRF protection on state-changing routes. Enforce server-side RBAC against live PostgreSQL user role lookups across four roles (`visitor`, `subscriber`, `curator`, `admin`), and enforce PostgreSQL-backed (or persistent) rate limiting on authentication endpoints.
- **Why:** Prevents token theft via XSS, ensures role revocations take effect immediately, and keeps auth rate limits intact across restarts (`MUST-08`).
- **Evidence:** Owner resolution of `Q-001` (`docs/agents/OPEN-QUESTIONS.md`).

## D-003 · Vitest + Supertest on real PostgreSQL 16, simulated time, Playwright, and GitHub Actions CI
- **Status:** approved
- **Confirmed:** 2026-12-11
- **Rule:** Test backend and REST API routes with Vitest + Supertest against a real PostgreSQL 16 instance. Verify aftershock time-window alert grouping with simulated time (`vi.useFakeTimers` / injected clock) across at least 5 automated tests. Use Playwright for E2E tests, light/dark UI screenshots, and offline PWA checks. Run lint, `tsc --noEmit`, Vitest + Supertest (Postgres 16 service container), `npm audit --omit=dev`, Playwright E2E, and `python3 docs/agents/tools/ledger-lint.py` in GitHub Actions CI.
- **Why:** Validates real PostgreSQL extensions (`unaccent`, `pg_trgm`), deterministic 6-hour aftershock grouping (`TECH-03`, `DOD-03`), and offline PWA behavior (`DOD-05`).
- **Evidence:** Owner resolution of `Q-002` and `Q-005` (`docs/agents/OPEN-QUESTIONS.md`).

## D-010 · Idempotent INFP data feed worker and Bucharest (`44.4268, 26.1025`) Vrancea seismic event alert & aftershock rule
- **Status:** approved
- **Confirmed:** 2026-12-11
- **Rule:** Poll the public INFP data feed continuously from a background worker idempotently keyed by seismic event ID, tolerant of downtime and minor format changes and tested against local fixtures. Monitor real Vrancea and Romanian seismic events against Bucharest reference coordinates (`44.4268, 26.1025`), triggering alerts when `magnitude >= 5.0` anywhere in Romania OR when estimated felt intensity in Bucharest (from magnitude, epicentral distance, and focal depth) meets the felt threshold. Group aftershocks within a 6-hour window and 50 km radius, escalating only if a subsequent seismic event exceeds the sequence maximum magnitude by `>= 0.5`. Send email alerts via Nodemailer (`Mailpit` locally/CI, `Brevo` SMTP in production).
- **Why:** Aligns real-time Vrancea seismic event monitoring, epicentral distance calculations, and deduplicated aftershock email alerts with Bucharest (`44.4268, 26.1025`) (`MUST-03`, `MUST-04`, `TECH-02`, `TWIST-02`).
- **Evidence:** Owner Bucharest migration directive (2026-12-11), superseding `D-005`.

## D-011 · Local Docker Compose stack and Ubuntu Azure VM (`https://p39-bucuresti.duckdns.org`) behind host-level `caddy.service` (`127.0.0.1:3000:3000`)
- **Status:** approved
- **Confirmed:** 2026-12-11
- **Rule:** Run local development and grading via `docker compose up` (`docker-compose.yml`: PostgreSQL 16, Mailpit, and the non-root Node 22 app container serving Express REST API + built React SPA). Host production at `https://p39-bucuresti.duckdns.org` on the Ubuntu Azure VM (`74.148.50.16`) where host-level systemd `caddy.service` owns ports `80` and `443` (automatic HTTPS) and reverse-proxies to `127.0.0.1:3000`; `docker-compose.prod.yml` must bind `app` strictly to `127.0.0.1:3000:3000`, keep `postgres` unexposed on an internal Docker network, mount persistent volumes for PostgreSQL data and uploads, and never start a second Caddy container (keeping repo `Caddyfile` in parity with `/etc/caddy/Caddyfile`). Auto-deploy merges on `main` from GitHub Actions via SSH after CI passes (agents still never push, merge, tag, release, or deploy without explicit user approval).
- **Why:** Migrates production HTTPS hosting and smoke verification to `https://p39-bucuresti.duckdns.org` while preserving the host-level Caddy reverse-proxy setup (`DOD-01`, `DOD-02`).
- **Evidence:** Owner domain migration directive (2026-12-11), superseding `D-008`.

## D-012 · Removal of `FIELD.md` on-site field-survey deliverable
- **Status:** approved
- **Confirmed:** 2026-12-11
- **Rule:** Omit the `FIELD.md` physical field-survey and resident-interview deliverable (on-site red-dot photography of 10 buildings and 3 resident interviews); deliver `DATA.md` as the sole dataset provenance and INFP fixture document while retaining optional building photo upload capability in the application for curators and admins.
- **Why:** Approved by the course instructor as part of the pivot from Sibiu to Bucharest.
- **Evidence:** Course instructor approval recorded by project owner (2026-12-11).

## D-013 · Configurable `0.80` geocoding confidence threshold (`GEOCODE_CONFIDENCE_THRESHOLD`) and `auto_matched` map gate
- **Status:** approved
- **Confirmed:** 2026-12-12
- **Rule:** Supersede the `0.85` threshold in `D-009` with a configurable `GEOCODE_CONFIDENCE_THRESHOLD` defaulting to `0.80` (`backend/src/config.ts`). Display an assessed building on the public map only when `geocode_status = 'confirmed'` OR (`geocode_status = 'auto_matched'` AND `geocode_confidence >= GEOCODE_CONFIDENCE_THRESHOLD`), preserving `manual_override = true` human decisions across re-imports and geocoding runs.
- **Why:** Allows high-confidence house-number Nominatim matches (`0.80`–`0.84`) to appear on the map automatically while keeping street-level fallbacks (`< 0.80`) gated behind `curator`/`admin` confirmation.
- **Evidence:** Project owner Slice 1 approval (2026-12-12).

## D-014 · Codified aftershock grouping window, radius, magnitude escalation, and felt intensity thresholds
- **Status:** approved
- **Confirmed:** 2026-12-12
- **Rule:** Codify the `D-010` seismic event alert and aftershock grouping parameters in `backend/src/config.ts`: `ALERT_WINDOW_HOURS = 6`, `ALERT_RADIUS_KM = 50`, `ALERT_ESCALATION_DELTA = 0.5`, `ALERT_MIN_MAGNITUDE_RO = 5.0`, and `FELT_INTENSITY_THRESHOLD = 3.0`. Group an incoming seismic event under `parent_event_id` of the matching root event within `ALERT_WINDOW_HOURS` and `ALERT_RADIUS_KM`, and trigger/escalate an alert only when the event meets alert criteria and exceeds the sequence maximum magnitude by at least `ALERT_ESCALATION_DELTA`.
- **Why:** Ensures deterministic, environment-configurable aftershock deduplication and simulated-time testability (`TECH-03`, `TWIST-02`, `DOD-03`).
- **Evidence:** Project owner Slice 1 approval (2026-12-12).

## D-015 · Non-destructive duplicate candidate flagging via overlapping street-number ranges (`duplicate_group_key`)
- **Status:** approved
- **Confirmed:** 2026-12-12
- **Rule:** During AMCCRS import, normalize street names (`normalized_street`) and extract numeric street-number bounds (`number_start`, `number_end`). When two or more rows share the same `sector_number` and `normalized_street` with overlapping `[number_start, number_end]` intervals, assign a shared deterministic `duplicate_group_key` to all rows in the overlapping cluster without deleting or auto-merging records.
- **Why:** Preserves official AMCCRS provenance (`external_key`) while surfacing overlapping address ranges (`Str. X 12-14` vs `Str. X nr. 14`) for human review (`TWIST-01`).
- **Evidence:** Project owner Slice 1 approval (2026-12-12).

## D-016 · MapLibre GL JS with Esri ArcGIS Online raster tiles, custom Service Worker PWA, and repo-only design mocks
- **Status:** approved
- **Rule:** Render interactive Bucharest maps with MapLibre GL JS (`maplibre-gl`) using native GeoJSON clustering (`clusters`, `cluster-count`, `unclustered-point`) over Esri ArcGIS Online raster tiles (`World_Street_Map` in light mode; `World_Dark_Gray_Base` + `World_Dark_Gray_Reference` in dark mode) with Esri attribution. Deliver offline PWA access via a custom Service Worker (`frontend/public/sw.js`) and web manifest (`frontend/public/manifest.webmanifest`) precaching the app shell, local fonts, `/harta`, and `/ghid` ("Ce fac înainte" and "Ce fac acum" safety guides) instead of Leaflet, OSM raster tiles, or `vite-plugin-pwa`. Maintain semantic light/dark design tokens in `docs/design/DESIGN.md`, HTML mocks in `docs/design/mocks/`, and Playwright light/dark screenshots in `docs/design/screens/`, with no external Claude Design board or Figma.
- **Why:** Provides smooth WebGL clustering for ~2,800 Bucharest assessed buildings, native dark/light Esri basemaps without CSS tile inversion, and deterministic zero-plugin offline PWA caching (`MUST-02`, `MUST-05`, `TECH-04`, `DOD-05`).
- **Evidence:** Live implementation in `frontend/src/pages/MapExplorerPage.tsx`, `frontend/public/sw.js`, and `frontend/public/manifest.webmanifest`, superseding `D-006` (`docs/agents/DECISIONS-SUPERSEDED.md`).
