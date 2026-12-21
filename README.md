# P39 — Bucharest Seismic Risk & Real-Time Seismic Events

## Overview & Personal Variables (P39)

**Seismo (P39)** is a civic web application and offline-first PWA for Bucharest, Romania that combines the official **AMCCRS** assessed buildings registry (`RsI`–`RsIV`, `U1`–`U3`, consolidated, uncategorized) with real-time **INFP** seismic event monitoring, deduplicated aftershock email alerts, citizen **"Am simțit"** intensity reporting, curator geocoding/duplicate review, and offline DSU/IGSU emergency safety guides.

- **Live deployment:** `https://p39-bucuresti.duckdns.org` (`74.148.50.16`, Ubuntu Azure VM behind host-level `caddy.service`, `D-011`)
- **Reference city:** Bucharest (`44.4268, 26.1025`, primary exposure to the Vrancea seismic source, `D-010`, `D-013`)
- **Geocoding confidence threshold:** `0.80` (`GEOCODE_CONFIDENCE_THRESHOLD`, `D-013`; below `0.80` gated behind `/curatori` manual confirmation)
- **Aftershock & alert rule:** `6h` window / `50 km` radius / `+0.5 ML` escalation / alert trigger at `>= 5.0 ML` in Romania or estimated felt intensity in Bucharest `>= 3.0` (`D-010`, `D-014`)
- **Dataset provenance:** [`DATA.md`](DATA.md) — official AMCCRS registry (`data/raw/Lista Cladiri 2026.csv`, 2,801 rows, updated `2026-10-06`, `C-006`; `FIELD.md` waived per `D-012`)
- **API documentation (OpenAPI 3 / Swagger UI):** `https://p39-bucuresti.duckdns.org/api/docs` (local: `http://localhost:3000/api/docs`, JSON spec at `/api/docs.json`, `C-001`)
- **Submission checklist:** [`SUBMISSION.md`](SUBMISSION.md)

## Architecture Diagram

```mermaid
flowchart LR
  User["Browser / Offline PWA (React 19 + MapLibre GL + sw.js)"]
  Caddy["Host Caddy Service (HTTPS / TLS on 80 & 443)"]
  API["Express REST API & SPA Server (Node.js 22, 127.0.0.1:3000)"]
  Poller["INFP Background Poller & Alert Dispatcher"]
  DB[("PostgreSQL 16 (pg raw SQL, unaccent + pg_trgm)")]
  Nominatim["OSM Nominatim Geocoder (<= 1 req/s, cached)"]
  INFP["INFP Public FDSNWS Seismic Feed"]
  SMTP["SMTP Transport (Mailpit local / Brevo prod)"]

  User -->|HTTPS| Caddy
  Caddy -->|HTTP reverse proxy| API
  API --> DB
  API --> Nominatim
  API --> SMTP
  Poller --> INFP
  Poller --> DB
  Poller --> SMTP
```

## Tech Stack

- **Backend:** Node.js 22 + TypeScript + Express REST API (Helmet CSP/HSTS, Zod validation, OpenAPI 3 at `/api/docs`), `HttpOnly`/`Secure`/`SameSite=Lax` cookie sessions + CSRF + live-DB RBAC (`visitor`, `subscriber`, `curator`, `admin`) + PostgreSQL-backed auth rate limiting (`D-001`, `D-002`, `C-001`).
- **Database:** PostgreSQL 16 via `pg` (raw parameterized SQL only, sequential advisory-locked startup migrations, `unaccent` + `pg_trgm`).
- **Frontend & PWA:** React 19 + TypeScript + Vite SPA, semantic light/dark CSS tokens (`docs/design/DESIGN.md`), MapLibre GL JS (`maplibre-gl`, native GeoJSON clustering) + Esri ArcGIS Online raster tiles (`World_Street_Map` light, `World_Dark_Gray_Base` + `World_Dark_Gray_Reference` dark), and a custom PWA Service Worker (`frontend/public/sw.js` + `frontend/public/manifest.webmanifest`) (`D-016`, `C-011`).
- **Testing & Delivery:** Vitest + Supertest on real PostgreSQL 16, Playwright E2E & light/dark screenshot verification, Docker Compose, and GitHub Actions CI/CD (`D-003`, `D-011`).

## Quick Start (Docker Compose)

```bash
cp .env.example .env
# Edit .env and set strong SESSION_SECRET, CSRF_SECRET, and POSTGRES_PASSWORD values
docker compose up --build
```

- Web app & API: `http://localhost:3000`
- Health check: `http://localhost:3000/api/health`
- OpenAPI docs: `http://localhost:3000/api/docs`
- Mailpit UI: `http://localhost:8025`

## Environment Variables

Copy [`.env.example`](.env.example) to `.env` (never commit `.env` or real secrets). Production fails fast on startup if required secrets or SMTP settings are missing (`D-001`).

| Variable(s) | Purpose |
|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DATABASE_URL` | PostgreSQL 16 connection credentials (`pg` raw parameterized SQL) |
| `SESSION_SECRET`, `CSRF_SECRET` | Required cryptographic secrets (`>= 32` chars each; e.g. `openssl rand -hex 32`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Email delivery via `Mailpit` locally/CI or `Brevo` SMTP in production (`C-005`) |
| `INFP_FEED_URL`, `INFP_POLL_INTERVAL_MS`, `NOMINATIM_BASE_URL`, `NOMINATIM_USER_AGENT` | External seismic feed polling and throttled Bucharest-bounded Nominatim geocoding |
| `REFERENCE_CITY_LAT`, `REFERENCE_CITY_LNG`, `ALERT_MIN_MAGNITUDE_RO`, `ALERT_WINDOW_HOURS`, `ALERT_RADIUS_KM`, `ALERT_ESCALATION_DELTA` | Bucharest reference coordinates (`44.4268, 26.1025`) and aftershock grouping/alert thresholds (`D-010`, `D-014`) |
| `SEED_ON_STARTUP`, `SEED_<ROLE>_EMAIL`, `SEED_<ROLE>_PASSWORD` | Optional idempotent 4-role test account seeding (`visitor`, `subscriber`, `curator`, `admin`) via `backend/src/seed.ts` |

## Development & Verification Commands

```bash
npm ci
python3 docs/agents/tools/ledger-lint.py   # Validate docs/agents knowledge ledger
npm run parse:amccrs                       # Normalize AMCCRS CSV -> data/processed/bucharest-buildings.json
npm run lint                               # ESLint across backend, frontend, scripts, and E2E
npm run typecheck                          # Strict tsc --noEmit
npm test                                   # Vitest + Supertest against real PostgreSQL 16
npm run build                              # Build frontend SPA + backend API
npm run test:e2e                           # Playwright E2E suite
npm run screenshots                        # Capture light/dark UI PNGs in docs/design/screens/
./scripts/smoke.sh https://p39-bucuresti.duckdns.org
```

## What is Done & What is Not

### Done (`OK`)
- Official Bucharest AMCCRS registry normalized (`2,801` rows, `2,799` valid + `2` flagged anomalies), imported idempotently into PostgreSQL 16, and `2,600 / 2,799` (`92.9%`) geocoded live on `/harta` (`DATA.md`, `D-013`, `D-015`).
- Interactive MapLibre GL map with risk-class/sector filters, diacritic-insensitive `"strada mea"` search (`unaccent` + `pg_trgm`), building detail view, and curator photo uploads (`MUST-02`, `DOD-04`).
- Curator review workflow (`/curatori`) with `Toate` / `Geocodare` / `Candidați duplicat` / `Verificate` tabs, address/AMCCRS key search, pagination, interactive pin placement, clickable duplicate siblings, and persistent `manual_override` decisions (`TWIST-01`, `C-010`).
- Continuous idempotent INFP seismic poller, `/cutremure` list & detail view with distance from Bucharest, `"Am simțit"` intensity reporting & sector map, persistent alert subscriptions, and 6 simulated-time aftershock grouping tests (`MUST-03`, `MUST-04`, `MUST-06`, `DOD-03`, `TWIST-02`).
- Offline-first PWA (`frontend/public/sw.js` + `manifest.webmanifest`) caching `/ghid` ("Ce fac înainte" / "Ce fac acum") verified offline with Playwright (`MUST-05`, `TECH-04`, `DOD-05`).
- Cookie sessions, CSRF protection, live-DB 4-role RBAC, persistent auth rate limiting, OpenAPI docs at `/api/docs`, and GitHub Actions CI/CD to Azure VM (`MUST-08`, `C-001`, `D-011`).

### Partial / Not Completed
- **`FIELD.md` physical field survey & resident interviews (`DOD-01` — `PARTIAL`):** Waived with instructor approval following the Bucharest pivot (`D-012`); `DATA.md` documents dataset provenance and curator photo upload remains fully functional.
- **14-day continuous INFP live collection window (`DOD-02` — `PARTIAL`):** The poller runs continuously in production with daily telemetry persisted in `infp_poll_daily` (`/api/earthquakes/status`), but 14 calendar days of continuous live collection have not yet elapsed.
- **Year-over-year consolidation chart (`MUST-07` — `PARTIAL`):** The official AMCCRS CSV has no structured consolidation completion year column, so `consolidationByYear` returns `[]` with an explicit explanatory note rather than fabricated data.

See [`docs/DEPLOY.md`](docs/DEPLOY.md) for Azure VM setup, Caddy configuration, backup, and rollback procedures.
