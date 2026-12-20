# Decisions superseded — ProiectWeb2 (P39)

<!-- graffino-agentic:begin v1 -->
> Decisions that no longer apply. **Never obeyed**; read only to explain old code or a
> past choice. Each points to the entry that replaced it. `ledger-lint.py --fix`
> keeps this file in sync: superseded entries move here from `DECISIONS.md`, and
> their index lines move here from its index.
<!-- graffino-agentic:end -->

## Index
- D-007 · Docker Compose local stack and Ubuntu Azure VM + Caddy + DuckDNS auto-deploy · _superseded-by D-008_
- D-004 · Official Sibiu dataset provenance and two-step Nominatim geocoding (0.85 threshold) · _superseded-by D-009_
- D-005 · Idempotent INFP data feed worker and Sibiu seismic event alert & aftershock rule · _superseded-by D-010_
- D-008 · Local Docker Compose stack and Ubuntu Azure VM (`p39-sibiu.duckdns.org`) behind host-level `caddy.service` (`127.0.0.1:3000:3000`) · _superseded-by D-011_
- D-009 · Pivot to Bucharest AMCCRS dataset (`RsI`–`RsIV`) and two-step Nominatim geocoding (0.85 threshold) · _superseded-by D-013_
- D-006 · Leaflet + OpenStreetMap raster tiles, offline PWA safety guides, and repo-only design mocks · _superseded-by D-016_

---

## D-007 · Docker Compose local stack and Ubuntu Azure VM + Caddy + DuckDNS auto-deploy
- **Status:** superseded-by D-008
- **Rule:** Run local development and grading via `docker compose up` (PostgreSQL 16, Mailpit, Express REST API, built React SPA). Host production on an Ubuntu Azure VM with Docker Compose behind Caddy (automatic HTTPS) on a DuckDNS domain, backed by persistent volumes for PostgreSQL data and uploaded field photos. Deploy automatically from GitHub Actions on merge to `main` after CI passes (agents still never push, merge, tag, release, or deploy without explicit user approval).
- **Why:** Ensures reproducible one-command grading locally and automated HTTPS hosting with durable 14-day seismic event collection and field photo storage in production (`DOD-01`, `DOD-02`).
- **Evidence:** Owner resolution of `Q-006` (`docs/agents/OPEN-QUESTIONS.md`).

## D-004 · Official Sibiu dataset provenance and two-step Nominatim geocoding (0.85 threshold)
- **Status:** superseded-by D-009
- **Rule:** Import Sibiu assessed buildings from the official Primăria Municipiului Sibiu / MDLPA dataset documented in `DATA.md` (provenance URL, download date, license, SHA-256 hash). Normalize and deduplicate dirty addresses, then geocode via OpenStreetMap Nominatim throttled to `<= 1 req/s` with a custom `User-Agent`, bounded to Sibiu and cached in PostgreSQL `geocode_cache`. Display an assessed building on the public map only when confidence `>= 0.85` or confirmed by a human `curator`/`admin`, preserving human decisions across re-imports.
- **Why:** Respects Nominatim usage policy while preventing unverified coordinates from misplacing assessed buildings on the map (`TECH-01`, `TWIST-01`).
- **Evidence:** Owner resolution of `Q-003` (`docs/agents/OPEN-QUESTIONS.md`).

## D-005 · Idempotent INFP data feed worker and Sibiu seismic event alert & aftershock rule
- **Status:** superseded-by D-010
- **Rule:** Poll the public INFP data feed continuously from a background worker idempotently keyed by seismic event ID, tolerant of downtime and minor format changes and tested against local fixtures. For Sibiu (`45.7983, 24.1256`), trigger alerts when `magnitude >= 5.0` anywhere in Romania OR when estimated felt intensity in Sibiu (from magnitude, epicentral distance, and focal depth) meets the felt threshold. Group aftershocks within a 6-hour window and 50 km radius, escalating only if a subsequent seismic event exceeds the sequence maximum magnitude by `>= 0.5` (configurable after resident interviews). Send email alerts via Nodemailer (`Mailpit` locally/CI, `Brevo` SMTP in production).
- **Why:** Prevents duplicate ingestion and alert fatigue during aftershock sequences while escalating stronger follow-up seismic events (`MUST-04`, `TECH-02`, `TWIST-02`).
- **Evidence:** Owner resolution of `Q-003` and `Q-006` (`docs/agents/OPEN-QUESTIONS.md`).

## D-008 · Local Docker Compose stack and Ubuntu Azure VM (`p39-sibiu.duckdns.org`) behind host-level `caddy.service` (`127.0.0.1:3000:3000`)
- **Status:** superseded-by D-011
- **Rule:** Run local development and grading via `docker compose up` (`docker-compose.yml`: PostgreSQL 16, Mailpit, and the non-root Node 22 app container serving Express REST API + built React SPA). Host production on the Ubuntu Azure VM (`p39-sibiu.duckdns.org`) where host-level systemd `caddy.service` owns ports `80` and `443` (automatic HTTPS) and reverse-proxies to `127.0.0.1:3000`; `docker-compose.prod.yml` must bind `app` strictly to `127.0.0.1:3000:3000`, keep `postgres` unexposed on an internal Docker network, mount persistent volumes for PostgreSQL data and uploaded field photos, and never start a second Caddy container (keeping repo `Caddyfile` in parity with `/etc/caddy/Caddyfile`). Auto-deploy merges on `main` from GitHub Actions via SSH after CI passes (agents still never push, merge, tag, release, or deploy without explicit user approval).
- **Why:** Prevents port `80`/`443` binding conflicts with the VM's pre-existing host `caddy.service` while preserving reproducible local Docker grading, durable 14-day seismic event storage, and automated HTTPS deployments (`DOD-01`, `DOD-02`).
- **Evidence:** Owner approval of `PROPOSAL: supersede` (`D-007` → `D-008`) during deploy skeleton build (2026-12-11).

## D-009 · Pivot to Bucharest AMCCRS dataset (`RsI`–`RsIV`) and two-step Nominatim geocoding (0.85 threshold)
- **Status:** superseded-by D-013
- **Rule:** Pivot target city from Sibiu to Bucharest (`44.4268, 26.1025`). Import Bucharest assessed buildings from the official AMCCRS (`Administrația Municipală pentru Consolidarea Clădirilor cu Risc Seismic`) dataset (`data/raw/Lista Cladiri 2026.csv`, documented in `DATA.md` with URL `https://amccrs-pmb.ro/lista-imobile-2/`, official update date `2026-10-06`, download date `2026-12-11`, Law 544/2001 public-interest reuse basis, and SHA-256 hash) via a deterministic parser normalizing `RsI`–`RsIV`, `urgency`, `consolidated`, `uncategorized`, and `Sector 1`–`Sector 6` while cleanly flagging malformed/blank classification rows. Geocode via OpenStreetMap Nominatim throttled to `<= 1 req/s` with a custom `User-Agent`, bounded to Bucharest and cached in PostgreSQL `geocode_cache`. Display an assessed building on the public map only when confidence `>= 0.85` or confirmed by a human `curator`/`admin`, preserving human decisions across re-imports.
- **Why:** Bucharest's official AMCCRS registry provides authoritative `RsI`–`RsIV` classifications (2,801 rows) paired with real Vrancea seismic risk exposure (`MUST-01`, `TECH-01`, `TWIST-01`).
- **Evidence:** Owner Bucharest migration directive (2026-12-11), superseding `D-004`.

## D-006 · Leaflet + OpenStreetMap raster tiles, offline PWA safety guides, and repo-only design mocks
- **Status:** superseded-by D-016
- **Rule:** Render maps with Leaflet and OpenStreetMap raster tiles with required OSM attribution. Use `vite-plugin-pwa` to precache the app shell and official emergency safety guides ("Ce fac înainte" and "Ce fac acum") for demonstrably offline access. Maintain semantic light/dark design tokens in `docs/design/DESIGN.md`, HTML mocks in `docs/design/mocks/`, and Playwright light/dark screenshots in `docs/design/screens/`, with no external Claude Design board or Figma.
- **Why:** Delivers dependency-light interactive mapping, reliable offline safety guidance (`MUST-05`, `TECH-04`, `DOD-05`), and repo-contained UI verification.
- **Evidence:** Owner resolution of `Q-004`, `Q-005`, and `Q-007` (`docs/agents/OPEN-QUESTIONS.md`).
