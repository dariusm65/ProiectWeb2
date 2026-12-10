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
- D-004 · Official Sibiu dataset provenance and two-step Nominatim geocoding (0.85 threshold)
- D-005 · Idempotent INFP data feed worker and Sibiu seismic event alert & aftershock rule
- D-006 · Leaflet + OpenStreetMap raster tiles, offline PWA safety guides, and repo-only design mocks
- D-008 · Local Docker Compose stack and Ubuntu Azure VM (`p39-sibiu.duckdns.org`) behind host-level `caddy.service` (`127.0.0.1:3000:3000`)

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

## D-004 · Official Sibiu dataset provenance and two-step Nominatim geocoding (0.85 threshold)
- **Status:** approved
- **Confirmed:** 2026-12-11
- **Rule:** Import Sibiu assessed buildings from the official Primăria Municipiului Sibiu / MDLPA dataset documented in `DATA.md` (provenance URL, download date, license, SHA-256 hash). Normalize and deduplicate dirty addresses, then geocode via OpenStreetMap Nominatim throttled to `<= 1 req/s` with a custom `User-Agent`, bounded to Sibiu and cached in PostgreSQL `geocode_cache`. Display an assessed building on the public map only when confidence `>= 0.85` or confirmed by a human `curator`/`admin`, preserving human decisions across re-imports.
- **Why:** Respects Nominatim usage policy while preventing unverified coordinates from misplacing assessed buildings on the map (`TECH-01`, `TWIST-01`).
- **Evidence:** Owner resolution of `Q-003` (`docs/agents/OPEN-QUESTIONS.md`).

## D-005 · Idempotent INFP data feed worker and Sibiu seismic event alert & aftershock rule
- **Status:** approved
- **Confirmed:** 2026-12-11
- **Rule:** Poll the public INFP data feed continuously from a background worker idempotently keyed by seismic event ID, tolerant of downtime and minor format changes and tested against local fixtures. For Sibiu (`45.7983, 24.1256`), trigger alerts when `magnitude >= 5.0` anywhere in Romania OR when estimated felt intensity in Sibiu (from magnitude, epicentral distance, and focal depth) meets the felt threshold. Group aftershocks within a 6-hour window and 50 km radius, escalating only if a subsequent seismic event exceeds the sequence maximum magnitude by `>= 0.5` (configurable after resident interviews). Send email alerts via Nodemailer (`Mailpit` locally/CI, `Brevo` SMTP in production).
- **Why:** Prevents duplicate ingestion and alert fatigue during aftershock sequences while escalating stronger follow-up seismic events (`MUST-04`, `TECH-02`, `TWIST-02`).
- **Evidence:** Owner resolution of `Q-003` and `Q-006` (`docs/agents/OPEN-QUESTIONS.md`).

## D-006 · Leaflet + OpenStreetMap raster tiles, offline PWA safety guides, and repo-only design mocks
- **Status:** approved
- **Confirmed:** 2026-12-11
- **Rule:** Render maps with Leaflet and OpenStreetMap raster tiles with required OSM attribution. Use `vite-plugin-pwa` to precache the app shell and official emergency safety guides ("Ce fac înainte" and "Ce fac acum") for demonstrably offline access. Maintain semantic light/dark design tokens in `docs/design/DESIGN.md`, HTML mocks in `docs/design/mocks/`, and Playwright light/dark screenshots in `docs/design/screens/`, with no external Claude Design board or Figma.
- **Why:** Delivers dependency-light interactive mapping, reliable offline safety guidance (`MUST-05`, `TECH-04`, `DOD-05`), and repo-contained UI verification.
- **Evidence:** Owner resolution of `Q-004`, `Q-005`, and `Q-007` (`docs/agents/OPEN-QUESTIONS.md`).

## D-008 · Local Docker Compose stack and Ubuntu Azure VM (`p39-sibiu.duckdns.org`) behind host-level `caddy.service` (`127.0.0.1:3000:3000`)
- **Status:** approved
- **Confirmed:** 2026-12-11
- **Rule:** Run local development and grading via `docker compose up` (`docker-compose.yml`: PostgreSQL 16, Mailpit, and the non-root Node 22 app container serving Express REST API + built React SPA). Host production on the Ubuntu Azure VM (`p39-sibiu.duckdns.org`) where host-level systemd `caddy.service` owns ports `80` and `443` (automatic HTTPS) and reverse-proxies to `127.0.0.1:3000`; `docker-compose.prod.yml` must bind `app` strictly to `127.0.0.1:3000:3000`, keep `postgres` unexposed on an internal Docker network, mount persistent volumes for PostgreSQL data and uploaded field photos, and never start a second Caddy container (keeping repo `Caddyfile` in parity with `/etc/caddy/Caddyfile`). Auto-deploy merges on `main` from GitHub Actions via SSH after CI passes (agents still never push, merge, tag, release, or deploy without explicit user approval).
- **Why:** Prevents port `80`/`443` binding conflicts with the VM's pre-existing host `caddy.service` while preserving reproducible local Docker grading, durable 14-day seismic event storage, and automated HTTPS deployments (`DOD-01`, `DOD-02`).
- **Evidence:** Owner approval of `PROPOSAL: supersede` (`D-007` → `D-008`) during deploy skeleton build (2026-12-11).
