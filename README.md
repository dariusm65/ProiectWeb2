# P39 — Bucharest Seismic Risk & Real-Time Seismic Events

Web application combining Bucharest's official AMCCRS assessed buildings registry (`RsI`–`RsIV`, geocoded and mapped) with real-time INFP Vrancea/Romania seismic events, deduplicated aftershock email alerts, citizen felt intensity reporting ("am simțit"), and offline-first PWA emergency safety guides.

- **Live deployment:** `https://p39-bucuresti.duckdns.org` (`74.148.50.16`, Ubuntu Azure VM behind host-level `caddy.service`, `D-011`)
- **Reference city:** Bucharest (`44.4268, 26.1025`, `D-010`, `D-013`)
- **Dataset provenance:** [`DATA.md`](DATA.md) — official AMCCRS registry (`data/raw/Lista Cladiri 2026.csv`, 2,801 rows, updated `2026-10-06`, `C-006`; `FIELD.md` waived per `D-012`)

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

See [`docs/DEPLOY.md`](docs/DEPLOY.md) for Azure VM setup, Caddy configuration, backup, and rollback procedures.
