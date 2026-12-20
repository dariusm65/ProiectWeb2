# Architecture — ProiectWeb2 (P39)

<!-- graffino-agentic:begin v1 -->
> How this repo is built, generated from the code at backfill and kept current by
> whoever changes the structure. The code wins: when this page is wrong, fix it.
<!-- graffino-agentic:end -->

## Overview
P39 (`https://p39-bucuresti.duckdns.org`) is a web application for exploring Bucharest assessed buildings (`44.4268, 26.1025`) by seismic risk class, monitoring real-time INFP Vrancea/Romania seismic events, dispatching deduplicated aftershock email alerts, collecting citizen felt intensity reports, and serving offline emergency safety guidance (`D-001`–`D-003`, `D-010`–`D-016`).

```text
[AMCCRS Dataset (C-006)]  [INFP Data Feed (C-003)]   [Nominatim & Esri Tiles (C-011)]
           │                         │                              │
           ▼                         ▼                              │
   ┌────────────────────────────────────────────────────────┐       │
   │  Node.js 22 + Express REST API & INFP Worker (D-001)   │◄──────┤
   │  Helmet · Zod · OpenAPI (/api/docs) · Cookie+CSRF RBAC │       │
   └───────────────┬──────────────────────────┬─────────────┘       │
                   │ pg (raw SQL, migrations) │ Nodemailer (C-005)  │
                   ▼                          ▼                     │
     [PostgreSQL 16: unaccent,         [Mailpit (dev/CI) /          │
      pg_trgm, geocode_cache]           Brevo SMTP (prod)]          │
                   ▲                                                │
                   │ HTTP JSON + cookies (C-001, C-008..C-010)      │
   ┌───────────────┴────────────────────────────────────────┐       │
   │  React 19 + Vite SPA + MapLibre GL + Offline PWA       │◄──────┘
   │  Esri raster basemaps · sw.js precached safety guides  │
   └────────────────────────────────────────────────────────┘
```

## Parts
| Part | Path | Responsibility | Talks to |
|---|---|---|---|
| Agent ledger & lint | `docs/agents/` | Decisions (`D-*`), patterns, contracts (`C-*`), open questions (`Q-*`), and `ledger-lint.py` | Contributors & AI agents |
| Design system | `docs/design/` | Semantic light/dark tokens, `registry.yaml`, HTML `mocks/`, and Playwright `screens/` (`D-016`) | UI planning & Playwright checks |
| Provenance & requirements | `docs/brief.md`, `docs/REQUIREMENTS.md`, `DATA.md` | Traceability matrix and AMCCRS Bucharest dataset provenance/hash + INFP fixtures (`FIELD.md` waived per `D-012`) | Import pipeline & verification |
| AMCCRS parser & importer | `backend/src/ingest/amccrs.ts`, `backend/src/ingest/importAmccrs.ts`, `scripts/parse-amccrs.ts` | Deterministic CSV normalization (`data/raw/Lista Cladiri 2026.csv` → `data/processed/bucharest-buildings.json`), duplicate flagging (`D-015`), and idempotent PostgreSQL import (`C-006`) | Local filesystem, PostgreSQL 16, Vitest |
| Express API, geocoder & INFP worker | `backend/` (`D-001`, `D-002`, `D-010`, `D-013`–`D-015`) | `/api/*` + `/api/docs`, advisory-locked startup SQL migrations, cookie+CSRF+live-DB RBAC, DB auth rate limiting, Nominatim two-step geocoder, INFP poller, aftershock alert mailer, live building stats (`C-008`–`C-010`) | PostgreSQL 16, Nominatim (`C-011`), INFP feed (`C-003`), SMTP (`C-005`) |
| React + Vite SPA & PWA | `frontend/` (`D-001`, `D-016`) | Landing (`/`), MapLibre GL explorer (`/harta`), offline safety guide & live stats (`/ghid`), seismic events & "Am simțit" (`/cutremure`), curator review queue (`/curatori`), auth (`/login`, `/register`, `/protected`), custom Service Worker (`frontend/public/sw.js` + `manifest.webmanifest`) | Express API (`C-001`, `C-008`–`C-010`), Esri ArcGIS Online raster tiles (`C-011`) |
| Test, CI & deploy suite | `backend/tests/`, `e2e/`, `.github/workflows/ci.yml`, `scripts/smoke.sh`, `docs/DEPLOY.md` (`D-003`, `D-011`) | Real-Postgres API & RBAC matrix tests, simulated-time aftershock tests, AMCCRS parser tests, Playwright E2E + offline PWA + light/dark screenshots, GitHub Actions CI & SSH Azure deploy | PostgreSQL 16, Mailpit, built SPA/API |

## Data flow
1. **Assessed building import & geocoding (`D-013`, `D-015`, `C-006`, `C-011`):** Deterministic parser normalizes AMCCRS Bucharest rows (`RsI`–`RsIV`, `urgency`, `consolidated`, `uncategorized`, `Sector 1`–`Sector 6`, flagging malformed/blank rows and overlapping street-number ranges via `duplicate_group_key`), and the two-step geocoding pipeline checks `geocode_cache` and prior `manual_override` decisions, queries Nominatim at `<= 1 req/s` within the Bucharest bounding box, and gates public map visibility at `>= 0.80` (`GEOCODE_CONFIDENCE_THRESHOLD`) `auto_matched` confidence or human `curator`/`admin` confirmation.
2. **Seismic event ingestion & alert grouping (`D-010`, `D-014`, `C-003`, `C-005`):** Background worker polls the INFP FDSNWS data feed idempotently by seismic event ID (`orderby=time`), stores magnitude, focal depth, epicenter, timestamp, and distance to Bucharest (`44.4268, 26.1025`), and evaluates the 6-hour / 50 km aftershock grouping window (`magnitude >= 5.0` in Romania OR felt in Bucharest; `>= +0.5` escalation) before sending deduplicated email alerts via Nodemailer.
3. **Citizen & role workflows (`D-001`, `D-002`, `D-016`, `C-001`, `C-008`–`C-010`):** Visitors explore MapLibre GL clustered maps over Esri ArcGIS Online raster tiles, search addresses via `unaccent` + `pg_trgm`, view live PostgreSQL statistics and offline-precached safety guides on `/ghid`, and submit "am simțit" felt intensity reports; subscribers manage alert subscriptions; curators review `< 0.80` geocodes / duplicate candidates and upload building photos; admins manage imports, roles, and configuration.

## State and storage
| What | Where | Owner | Notes |
|---|---|---|---|
| Knowledge ledger & requirements | `docs/agents/*.md`, `docs/REQUIREMENTS.md` | Repository | Validated by `docs/agents/tools/ledger-lint.py` |
| UI design registry & screenshots | `docs/design/` | Repository | Repo-only HTML mocks and Playwright light/dark PNGs (`D-016`) |
| Relational data & caches | PostgreSQL 16 persistent volume | Express API / migrations | Raw SQL via `pg`, `unaccent`, `pg_trgm`, `geocode_cache`, sessions, rate limits, buildings, events, felt reports, subscriptions, alerts (`D-001`–`D-003`, `D-010`, `D-013`–`D-015`) |
| Building photos | Persistent uploads Docker volume | Express API (`curator`/`admin`) | Mounted into API container in local and Azure Docker Compose (`D-011`, `C-010`) |
| Offline safety guides | Browser Cache Storage / Service Worker | Custom Service Worker (`frontend/public/sw.js`) | Precaches app shell, fonts, `/harta`, and `/ghid` ("Ce fac înainte" / "Ce fac acum") (`D-016`) |

## Configuration
| Name | Where set | Used by | Notes |
|---|---|---|---|
<!-- names only, never values -->
| `NODE_ENV`, `PORT` | Environment / Docker Compose | Express API | Production fails fast on missing secrets (`D-001`) |
| `DATABASE_URL` | Environment / Docker Compose / CI | Express API & tests | PostgreSQL 16 connection URI (`D-001`, `D-003`) |
| `SESSION_SECRET`, `CSRF_SECRET` | Environment (required, no fallback) | Auth & CSRF middleware | Cookie signing and CSRF verification (`D-001`, `D-002`) |
| `REFERENCE_CITY_NAME`, `REFERENCE_CITY_LAT`, `REFERENCE_CITY_LNG` | Environment / `backend/src/config.ts` | Express API & alert/distance logic | Defaults to Bucharest (`44.4268, 26.1025`) (`D-010`) |
| `GEOCODE_CONFIDENCE_THRESHOLD`, `NOMINATIM_USER_AGENT`, `NOMINATIM_BASE_URL` | Environment | Geocoding service & map gate | Defaults to `0.80`, custom User-Agent, and `<= 1 req/s` throttle (`D-013`, `C-011`) |
| `INFP_FEED_URL`, `INFP_POLL_INTERVAL_MS` | Environment | INFP polling worker | Idempotent seismic event ingestion (`D-010`, `C-003`) |
| `ALERT_MIN_MAGNITUDE_RO`, `ALERT_WINDOW_HOURS`, `ALERT_RADIUS_KM`, `ALERT_ESCALATION_DELTA`, `FELT_INTENSITY_THRESHOLD` | Environment / `backend/src/config.ts` | Alert engine | Defaults: `5.0`, `6` h, `50` km, `+0.5` magnitude, `3.0` felt (`D-010`, `D-014`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Environment / Docker Compose | Nodemailer alert mailer | `Mailpit` locally/CI; `Brevo` SMTP in production (`D-010`, `C-005`) |
| `UPLOADS_DIR` | Environment / Docker Compose | Building photo storage | Backed by persistent Docker volume (`D-011`) |
| `AUTH_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_WINDOW_MS` | Environment | Auth rate limiter | PostgreSQL `auth_rate_limits` window settings (`D-002`) |
| `SEED_ON_STARTUP`, `SEED_<ROLE>_EMAIL`, `SEED_<ROLE>_PASSWORD` | Environment (`.env` / `.env.prod` / GitHub Secrets) | `backend/src/seed.ts` & `scripts/smoke.sh` | Idempotent seed & smoke check for `visitor`, `subscriber`, `curator`, `admin` (`D-001`, `D-002`) |

## Build, deploy, runtime
- **Local & grading:** `docker compose up --build` starts PostgreSQL 16, Mailpit, and the non-root Node 22 container serving both the Express REST API (running sequential SQL migrations on startup) and the built React SPA (`D-011`).
- **CI:** GitHub Actions (`.github/workflows/ci.yml`) runs `python3 docs/agents/tools/ledger-lint.py`, `npm run lint`, `npm run typecheck`, Vitest + Supertest against a Postgres 16 service container, `npm audit --omit=dev`, Playwright E2E, and `scripts/smoke.sh` (`D-003`).
- **Production:** Merges to `main` deploy automatically via GitHub Actions over SSH to the Ubuntu Azure VM (`https://p39-bucuresti.duckdns.org`, `74.148.50.16`), where host-level `caddy.service` (ports `80`/`443`, automatic HTTPS) reverse-proxies to `docker-compose.prod.yml` (`127.0.0.1:3000:3000`) (`D-011`). See [DEPLOY.md](../DEPLOY.md) and [AGENTS.md](../../AGENTS.md) sections 2 and 5.

## Boundaries
All HTTP and third-party boundaries are governed by [CONTRACTS.md](CONTRACTS.md) (`C-001`–`C-011`). Secrets and SMTP credentials must never be committed or given hard-coded fallbacks (`D-001`).
