# Architecture — ProiectWeb2 (P39)

<!-- graffino-agentic:begin v1 -->
> How this repo is built, generated from the code at backfill and kept current by
> whoever changes the structure. The code wins: when this page is wrong, fix it.
<!-- graffino-agentic:end -->

## Overview
P39 is a web application for exploring Sibiu assessed buildings by seismic risk class, monitoring real-time INFP seismic events, dispatching deduplicated aftershock email alerts, collecting citizen felt intensity reports, and serving offline emergency safety guidance (`D-001`–`D-008`).
Architecture decisions and external contracts are approved; application code will be scaffolded via `/plan` and `/build`.

```text
[Sibiu Dataset (C-002)]   [INFP Data Feed (C-003)]   [Nominatim & OSM Tiles (C-004)]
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
                   │ HTTP JSON + cookies (C-001)                    │
   ┌───────────────┴────────────────────────────────────────┐       │
   │  React 19 + Vite SPA + Leaflet + Offline PWA (D-006)   │◄──────┘
   │  Precached safety guides ("Ce fac înainte / acum")     │
   └────────────────────────────────────────────────────────┘
```

## Parts
| Part | Path | Responsibility | Talks to |
|---|---|---|---|
| Agent ledger & lint | `docs/agents/` | Decisions (`D-*`), patterns, contracts (`C-*`), open questions (`Q-*`), and `ledger-lint.py` | Contributors & AI agents |
| Design system | `docs/design/` | Semantic light/dark tokens, `registry.yaml`, HTML `mocks/`, and Playwright `screens/` (`D-006`) | UI planning & Playwright checks |
| Requirements & field docs | `docs/brief.md`, `docs/REQUIREMENTS.md`, `DATA.md`, `FIELD.md` | Traceability matrix, Sibiu dataset provenance/hash, INFP fixtures, and Sibiu field survey | Import pipeline & verification |
| Express API & migrations | `backend/` (`D-001`, `D-002`, `D-004`, `D-005`) | `/api/*` + `/api/docs`, advisory-locked startup SQL migrations, cookie+CSRF+live-DB RBAC, DB auth rate limiting, role seed | PostgreSQL 16, Nominatim _(planned)_, INFP feed _(planned)_, SMTP |
| React + Vite SPA | `frontend/` (`D-001`, `D-006`) | Semantic light/dark token UI (`DS-p39-001`), `/login` & `/register` (`DS-p39-002`), `/protected` live-DB RBAC probe (`DS-p39-003`) | Express API (`C-001`), OSM raster tiles (`C-004`, _planned_) |
| Test, CI & deploy suite | `backend/tests/`, `e2e/`, `.github/workflows/ci.yml`, `scripts/smoke.sh`, `docs/DEPLOY.md` (`D-003`, `D-008`) | Real-Postgres API & RBAC matrix tests, Playwright E2E & light/dark screenshots, GitHub Actions CI & SSH Azure deploy | PostgreSQL 16, Mailpit, built SPA/API |

## Data flow
1. **Assessed building import & geocoding (`D-004`, `C-002`, `C-004`):** Import pipeline normalizes and deduplicates official Sibiu addresses, checks `geocode_cache` and prior human decisions, queries Nominatim at `<= 1 req/s` within the Sibiu bounding box, and gates public map visibility at `>= 0.85` confidence or human `curator`/`admin` approval.
2. **Seismic event ingestion & alert grouping (`D-005`, `C-003`, `C-005`):** Background worker polls the INFP data feed idempotently by seismic event ID, stores magnitude, focal depth, epicenter, timestamp, and distance to Sibiu (`45.7983, 24.1256`), and evaluates the 6-hour / 50 km aftershock grouping window (`magnitude >= 5.0` in Romania OR felt in Sibiu; `>= +0.5` escalation) before sending email alerts via Nodemailer.
3. **Citizen & role workflows (`D-001`, `D-002`, `C-001`):** Visitors browse maps, search addresses via `unaccent` + `pg_trgm`, read offline-precached safety guides, and submit "am simțit" felt intensity reports; subscribers manage alert subscriptions; curators review `< 0.85` geocodes and upload field photos; admins manage imports, roles, and configuration.

## State and storage
| What | Where | Owner | Notes |
|---|---|---|---|
| Knowledge ledger & requirements | `docs/agents/*.md`, `docs/REQUIREMENTS.md` | Repository | Validated by `docs/agents/tools/ledger-lint.py` |
| UI design registry & screenshots | `docs/design/` | Repository | Repo-only HTML mocks and Playwright light/dark PNGs (`D-006`) |
| Relational data & caches | PostgreSQL 16 persistent volume | Express API / migrations | Raw SQL via `pg`, `unaccent`, `pg_trgm`, `geocode_cache`, sessions, rate limits, events, alerts (`D-001`–`D-005`) |
| Field & building photos | Persistent uploads Docker volume | Express API (`curator`/`admin`) | Mounted into API container in local and Azure Docker Compose (`D-008`) |
| Offline safety guides | Browser Cache Storage / Service Worker | `vite-plugin-pwa` | Precaches "Ce fac înainte" and "Ce fac acum" (`D-006`) |

## Configuration
| Name | Where set | Used by | Notes |
|---|---|---|---|
<!-- names only, never values -->
| `NODE_ENV`, `PORT` | Environment / Docker Compose | Express API | Production fails fast on missing secrets (`D-001`) |
| `DATABASE_URL` | Environment / Docker Compose / CI | Express API & tests | PostgreSQL 16 connection URI (`D-001`, `D-003`) |
| `SESSION_SECRET`, `CSRF_SECRET` | Environment (required, no fallback) | Auth & CSRF middleware | Cookie signing and CSRF verification (`D-001`, `D-002`) |
| `NOMINATIM_USER_AGENT`, `NOMINATIM_BASE_URL` | Environment | Geocoding service | Custom User-Agent and `<= 1 req/s` throttle (`D-004`, `C-004`) |
| `INFP_FEED_URL`, `INFP_POLL_INTERVAL_MS` | Environment | INFP polling worker | Idempotent seismic event ingestion (`D-005`, `C-003`) |
| `ALERT_MIN_MAGNITUDE_RO`, `ALERT_WINDOW_HOURS`, `ALERT_RADIUS_KM`, `ALERT_ESCALATION_DELTA` | Environment / DB config | Alert engine | Defaults: `5.0`, `6` h, `50` km, `+0.5` magnitude (`D-005`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Environment / Docker Compose | Nodemailer alert mailer | `Mailpit` locally/CI; `Brevo` SMTP in production (`D-005`, `C-005`) |
| `UPLOADS_DIR` | Environment / Docker Compose | Field photo storage | Backed by persistent Docker volume (`D-008`) |
| `AUTH_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_WINDOW_MS` | Environment | Auth rate limiter | PostgreSQL `auth_rate_limits` window settings (`D-002`) |
| `SEED_ON_STARTUP`, `SEED_<ROLE>_EMAIL`, `SEED_<ROLE>_PASSWORD` | Environment (`.env` / `.env.prod` / GitHub Secrets) | `backend/src/seed.ts` & `scripts/smoke.sh` | Idempotent seed & smoke check for `visitor`, `subscriber`, `curator`, `admin` (`D-001`, `D-002`) |

## Build, deploy, runtime
- **Local & grading:** `docker compose up --build` starts PostgreSQL 16, Mailpit, and the non-root Node 22 container serving both the Express REST API (running sequential SQL migrations on startup) and the built React SPA (`D-008`).
- **CI:** GitHub Actions (`.github/workflows/ci.yml`) runs `python3 docs/agents/tools/ledger-lint.py`, `npm run lint`, `npm run typecheck`, Vitest + Supertest against a Postgres 16 service container, `npm audit --omit=dev`, Playwright E2E, and `scripts/smoke.sh` (`D-003`).
- **Production:** Merges to `main` deploy automatically via GitHub Actions over SSH to the Ubuntu Azure VM (`p39-sibiu.duckdns.org`), where host-level `caddy.service` (ports `80`/`443`, automatic HTTPS) reverse-proxies to `docker-compose.prod.yml` (`127.0.0.1:3000:3000`) (`D-008`). See [DEPLOY.md](../DEPLOY.md) and [AGENTS.md](../../AGENTS.md) sections 2 and 5.

## Boundaries
All HTTP and third-party boundaries are governed by [CONTRACTS.md](CONTRACTS.md) (`C-001`–`C-005`). Secrets and SMTP credentials must never be committed or given hard-coded fallbacks (`D-001`).
