# Contracts — ProiectWeb2 (P39)

<!-- graffino-agentic:begin v1 -->
> Promises across a boundary. **Provided:** this repo owns the contract; the text
> lives here only. **Consumed:** a link to the provider's entry plus the fields this
> repo relies on. **External:** what we rely on from a third-party service.
> Changing a provided contract is a PROPOSAL (AGENTS.md → The gate) and the plan
> lists the consumers' files too. Status: `approved` · `proposed` · `superseded-by`.
<!-- graffino-agentic:end -->

## Index
- C-001 · P39 HTTP REST API & OpenAPI (`/api/*`, `/api/docs`) · provided
- C-008 · Public Read API Endpoints (Buildings, Summary Stats & Seismic Events) · provided
- C-009 · Felt Intensity Reporting & Alert Subscription API Endpoints · provided
- C-010 · Curator Geocoding/Duplicate Review Queue & Building Photo Upload Endpoints · provided
- C-002 · Official Sibiu Assessed Buildings Dataset (Primăria Municipiului Sibiu / MDLPA) · external · _superseded-by C-006_
- C-003 · INFP Public Seismic Event Data Feed · external
- C-004 · OpenStreetMap Nominatim Geocoding & Raster Tiles · external · _superseded-by C-007_
- C-005 · SMTP Email Transport (Mailpit Local/CI · Brevo Production) · external
- C-006 · Official Bucharest AMCCRS Assessed Buildings Dataset (PMB / AMCCRS) · external
- C-007 · OpenStreetMap Nominatim Geocoding (Bucharest) & Raster Tiles · external · _superseded-by C-011_
- C-011 · OpenStreetMap Nominatim Geocoding (Bucharest) & Esri ArcGIS Online Raster Tiles · external

---

## Provided

### C-001 · P39 HTTP REST API & OpenAPI (`/api/*`, `/api/docs`)
- **Status:** approved
- **Confirmed:** 2026-12-11
- **Interface:** JSON HTTP endpoints served by Express under `/api/*`, validated with Zod schemas and documented via OpenAPI 3 / Swagger UI at `/api/docs`. Authenticated state uses `HttpOnly`, `Secure` (production/HTTPS), `SameSite` cookies, a CSRF token check on mutating requests, live-PostgreSQL RBAC (`visitor`, `subscriber`, `curator`, `admin`), and persistent rate limiting on auth routes.
- **Evidence:** `D-001`, `D-002` (`docs/agents/DECISIONS.md`).

### C-008 · Public Read API Endpoints (Buildings, Summary Stats & Seismic Events)
- **Status:** approved
- **Interface:** Unauthenticated read-only JSON endpoints documented in OpenAPI (`/api/docs` and `/api/docs.json`) with Zod-validated query parameters: `GET /api/buildings` (diacritic-insensitive `unaccent` + `pg_trgm` search, risk/sector/consolidation filters, and strict `mapOnly` visibility gate `confirmed` OR `auto_matched` with `geocode_confidence >= GEOCODE_CONFIDENCE_THRESHOLD`), `GET /api/buildings/stats` (registered before `/:id`; live PostgreSQL `GROUP BY` aggregations returning `totalBuildings`, `geocodedCount`, `pendingManualReview`, `lastUpdatedAt`, `byRiskCategory`, `bySector`, `sectorBreakdown` per sector `1–6` with `highRisk`/`consolidated`/`urgency`/`total`, `byConsolidationStatus`, `geocoding`, and `consolidationByYear` with `hasConsolidationYears`/`consolidationYearNote`), `GET /api/buildings/:id` (detail, `duplicateGroup` siblings, `photos`), `GET /api/stats/summary` (alias sharing the `GET /api/buildings/stats` aggregation), `GET /api/earthquakes` (paginated `seismic_events` with `aftershockCount`), `GET /api/earthquakes/status` (registered before `/:id`; persistent INFP poller telemetry from `infp_poll_daily` returning `lastPollAt`, `lastStatus`, `lastPolledCount`, `lastInsertedCount`, `firstPollAt`, `firstIngestedAt`, `activeDays`, `totalSuccessPolls`, `totalErrorPolls`, and `recentDays`), and `GET /api/earthquakes/:id` (event detail, `parentEvent`, `aftershocks`, and `feltReportsCount`).
- **Evidence:** `D-013`, `D-014`, `D-015` (`docs/agents/DECISIONS.md`).

### C-009 · Felt Intensity Reporting & Alert Subscription API Endpoints
- **Status:** approved
- **Interface:** `GET /api/earthquakes/:id/felt` (aggregated `felt_reports` count, average intensity, and map points), `POST /api/earthquakes/:id/felt` (CSRF-protected anonymous or authenticated `1–10` intensity submission deduplicated by `(seismic_event_id, reporter_hash)`), `GET/PUT/DELETE /api/subscriptions/me` (cookie-authenticated + CSRF-protected alert preferences with `preferredSector` and automatic `visitor` → `subscriber` promotion when `isActive = true`), and `GET /api/subscriptions/unsubscribe?token=...`.
- **Evidence:** `D-001`, `D-002`, `D-010`, `D-014` (`docs/agents/DECISIONS.md`).

### C-010 · Curator Geocoding/Duplicate Review Queue & Building Photo Upload Endpoints
- **Status:** approved
- **Confirmed:** 2026-12-15
- **Interface:** `GET /api/buildings/review-queue` (paginated queue of buildings with `< 0.80` / `pending` / `rejected` geocoding or `duplicate_status = 'candidate'`, plus summary counts), `PATCH /api/buildings/:id/geocode` (Zod-validated Bucharest coordinates, `geocodeStatus` `'confirmed' | 'rejected'`, `duplicateStatus`, `reviewNotes`, setting `manual_override = true`), and `POST /api/buildings/:id/photos` (`multipart/form-data` `photo` field <= 5 MB, JPEG/PNG/WebP magic-byte validated, saved to `uploadsDir` and served at `/uploads/<uuid>.<ext>`). All three endpoints require cookie auth + `requireRole('curator', 'admin')`, and mutating routes require CSRF.
- **Evidence:** `D-001`, `D-002`, `D-012`, `D-013`, `D-015` (`docs/agents/DECISIONS.md`).

## Consumed
None — single-repository application (`D-001`).

## External

### C-002 · Official Sibiu Assessed Buildings Dataset (Primăria Municipiului Sibiu / MDLPA)
- **Status:** superseded-by C-006
- **Interface:** Public municipal/national PDF or tabular registry providing Sibiu assessed building records (street address, seismic risk class, technical assessment year, consolidation status, building details), pinned in `DATA.md` with provenance URL, download date, license, and SHA-256 hash.
- **Evidence:** `D-004` (`docs/agents/DECISIONS-SUPERSEDED.md`).

### C-003 · INFP Public Seismic Event Data Feed
- **Status:** approved
- **Confirmed:** 2026-12-11
- **Interface:** Public INFP data feed polled continuously for seismic events (unique event ID, UTC timestamp, epicenter latitude/longitude, focal depth in km, magnitude, region), ingested idempotently by event ID and regression-tested against local fixtures.
- **Evidence:** `D-005` (`docs/agents/DECISIONS.md`).

### C-004 · OpenStreetMap Nominatim Geocoding & Raster Tiles
- **Status:** superseded-by C-007
- **Interface:** Nominatim HTTP geocoding API queried at `<= 1 req/s` with a custom identifying `User-Agent`, bounded to Sibiu and cached in PostgreSQL `geocode_cache`; plus OpenStreetMap raster map tiles rendered in Leaflet with mandatory `© OpenStreetMap contributors` attribution.
- **Evidence:** `D-004`, `D-006` (`docs/agents/DECISIONS.md`).

### C-005 · SMTP Email Transport (Mailpit Local/CI · Brevo Production)
- **Status:** approved
- **Confirmed:** 2026-12-11
- **Interface:** Standard SMTP transport invoked via Nodemailer for subscriber email verification and seismic event alert notifications — routed to `Mailpit` in local Docker Compose and CI, and to authenticated `Brevo` SMTP in production via environment variables (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`).
- **Evidence:** `D-005`, `D-007` (`docs/agents/DECISIONS.md`).

### C-006 · Official Bucharest AMCCRS Assessed Buildings Dataset (PMB / AMCCRS)
- **Status:** approved
- **Confirmed:** 2026-12-11
- **Interface:** Public municipal CSV registry (`data/raw/Lista Cladiri 2026.csv`, 2,801 rows, updated `2026-10-06` at `https://amccrs-pmb.ro/lista-imobile-2/`) providing Bucharest assessed building records (`Nr. Ctr.`, `Adresa`, `Nr`, `Sector`, `Anul construirii`, `Regimul de inaltime`, `Numar de apartamente`, `Anul Elaborarii Expertizei Tehnice`, certified MDLPA expert, `Ultima incadrare in clasa de risc`, prior classifications, and `Observatii`), pinned in `DATA.md` with SHA-256 hash and Law 544/2001 reuse basis and normalized into `data/processed/bucharest-buildings.json`.
- **Evidence:** `D-009` (`docs/agents/DECISIONS.md`).

### C-007 · OpenStreetMap Nominatim Geocoding (Bucharest) & Raster Tiles
- **Status:** superseded-by C-011
- **Interface:** Nominatim HTTP geocoding API queried at `<= 1 req/s` with a custom identifying `User-Agent`, bounded to Bucharest and cached in PostgreSQL `geocode_cache`; plus OpenStreetMap raster map tiles rendered in Leaflet with mandatory `© OpenStreetMap contributors` attribution.
- **Evidence:** `D-006`, `D-009` (`docs/agents/DECISIONS-SUPERSEDED.md`).

### C-011 · OpenStreetMap Nominatim Geocoding (Bucharest) & Esri ArcGIS Online Raster Tiles
- **Status:** approved
- **Interface:** OpenStreetMap Nominatim HTTP geocoding API queried at `<= 1 req/s` with a custom identifying `User-Agent`, bounded to Bucharest and cached in PostgreSQL `geocode_cache`; plus Esri ArcGIS Online raster basemap tiles (`https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}` in light mode; `Canvas/World_Dark_Gray_Base` + `Canvas/World_Dark_Gray_Reference` in dark mode) rendered via MapLibre GL JS (`maplibre-gl`) with Esri attribution.
- **Evidence:** `D-013`, `D-016` (`docs/agents/DECISIONS.md`).
