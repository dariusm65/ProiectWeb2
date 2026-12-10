# Open questions — ProiectWeb2 (P39)

<!-- graffino-agentic:begin v1 -->
> Unknowns. Work that depends on an open question is out of scope until it is
> answered. Only the user answers; an agent never answers by guessing. An agent may
> write a `Proposed answer` the evidence supports; the question stays
> `investigating` until the user confirms it.
> Answered entries stay, with the answer and date, and usually become a D- or PATTERN-.
<!-- graffino-agentic:end -->

## Index
- Q-001 · What tech stack, framework, and runtime will power P39? · _answered_
- Q-002 · What test framework and automated test commands will this repo use? · _answered_
- Q-003 · Which external data feeds provide real-time seismic events and Sibiu seismic risk data? · _answered_
- Q-004 · What are the initial screens, map provider, and design tokens for the UI? · _answered_
- Q-005 · How do we capture light and dark UI screenshots in this environment? · _answered_
- Q-006 · What is the release flow, branching strategy, and deployment target? · _answered_
- Q-007 · Is there a Claude Design board or Figma URL for `docs/design/DESIGN.md`? · _answered_

---

## Q-001 · What tech stack, framework, and runtime will power P39?
- **Status:** answered
- **Answered:** 2026-12-10 — Node.js 22 + TypeScript + Express REST API (Helmet CSP/HSTS, Zod, OpenAPI at `/api/docs`), React 19 + TypeScript + Vite SPA, PostgreSQL 16 via `pg` (raw parameterized SQL, sequential startup migrations, `unaccent` + `pg_trgm`, no ORM), `HttpOnly`/`Secure`/`SameSite` cookie auth + CSRF + live-DB RBAC (`visitor`, `subscriber`, `curator`, `admin`) + persistent auth rate limiting, and no fallback secrets (`D-001`, `D-002`, `C-001`).

## Q-002 · What test framework and automated test commands will this repo use?
- **Status:** answered
- **Answered:** 2026-12-10 — Vitest + Supertest against real PostgreSQL 16, simulated time (`vi.useFakeTimers` / injected clock) for `>= 5` aftershock grouping tests, Playwright E2E, and GitHub Actions CI running lint, `tsc --noEmit`, Postgres 16 tests, `npm audit --omit=dev`, Playwright E2E, and `ledger-lint.py` (`D-003`).

## Q-003 · Which external data feeds provide real-time seismic events and Sibiu seismic risk data?
- **Status:** answered
- **Answered:** 2026-12-10 — Official Sibiu assessed buildings dataset from Primăria Municipiului Sibiu / MDLPA documented in `DATA.md` (URL, date, license, SHA-256 hash); continuous idempotent background worker polling the public INFP data feed by seismic event ID (tested with local fixtures); Nominatim geocoding throttled to `<= 1 req/s` with custom `User-Agent`, PostgreSQL `geocode_cache`, Sibiu bounding box, `0.85` confidence gate, and persistent human curator decisions across re-imports (`D-004`, `D-005`, `C-002`, `C-003`, `C-004`).

## Q-004 · What are the initial screens, map provider, and design tokens for the UI?
- **Status:** answered
- **Answered:** 2026-12-10 — Leaflet with OpenStreetMap raster tiles, `vite-plugin-pwa` precaching emergency safety guides ("Ce fac înainte" and "Ce fac acum") for offline access, and semantic light/dark design tokens maintained in `docs/design/DESIGN.md` (`D-006`, `C-004`).

## Q-005 · How do we capture light and dark UI screenshots in this environment?
- **Status:** answered
- **Answered:** 2026-12-10 — Playwright captures light and dark UI screenshots into `docs/design/screens/` and verifies offline PWA behavior (`D-003`, `D-006`).

## Q-006 · What is the release flow, branching strategy, and deployment target?
- **Status:** answered
- **Answered:** 2026-12-10 — Local dev/grading via `docker compose up` (PostgreSQL 16 + Mailpit + Express API + built React SPA); production on an Ubuntu Azure VM with Docker Compose + Caddy (automatic HTTPS) + DuckDNS domain, persistent Postgres and uploads volumes, Nodemailer email alerts (`Mailpit` local/CI, `Brevo` SMTP in production), initial Sibiu (`45.7983, 24.1256`) alert rule (`magnitude >= 5.0` in Romania OR felt in Sibiu; 6h / 50 km aftershock window; `>= +0.5` magnitude escalation), and GitHub Actions auto-deploy on merge to `main` (`D-005`, `D-007`, `C-005`).

## Q-007 · Is there a Claude Design board or Figma URL for `docs/design/DESIGN.md`?
- **Status:** answered
- **Answered:** 2026-12-10 — No Claude Design board or Figma; designs and UI reviews live strictly in-repo via `docs/design/DESIGN.md`, `docs/design/mocks/`, and Playwright screenshots in `docs/design/screens/` (`D-006`).
