# Requirements Traceability — ProiectWeb2 (P39)

Derived from [docs/brief.md](brief.md) using the approved domain vocabulary in [CONTEXT.md](../CONTEXT.md). Do not mark any row `OK` without verified production code and an automated test.

| ID | Requirement | Status (TODO/PARTIAL/OK) | Code (file:line) | Test (test name) | Live proof (URL or step) |
|---|---|---|---|---|---|
| HUMAN-01 | Document the official Sibiu assessed buildings dataset (Primăria Sibiu / MDLPA) in `DATA.md`, including provenance URL, retrieval date, and file hash. | TODO | — | — | — |
| HUMAN-02 | Capture real INFP public seismic event data feed responses as test fixtures and document the feed endpoint and format in `DATA.md`. | TODO | — | — | — |
| HUMAN-03 | Document a field survey of at least 10 photographed Sibiu assessed buildings from the official list in `FIELD.md` (recording red-dot sign presence or absence and observed building state). | TODO | — | — | — |
| HUMAN-04 | Conduct and document at least 3 resident interviews from a red-dot marked Sibiu assessed building in `FIELD.md`. | TODO | — | — | — |
| MUST-01 | Import the official Sibiu assessed buildings list (PDF or table), geocode addresses with manual review for uncertain matches, and store seismic risk class, technical assessment year, and consolidation state (`consolidated` / `in progress` / `not consolidated`). | TODO | — | — | — |
| MUST-02 | Render an interactive map of Sibiu assessed buildings with seismic risk class filters, address search ("strada mea"), and a dedicated detail page per assessed building showing assessment history and field photos. | TODO | — | — | — |
| MUST-03 | Poll the INFP data feed at short intervals, store each seismic event (magnitude, focal depth, epicenter, timestamp), display seismic events on a map and list, and provide a per-event detail page showing distance from Sibiu. | TODO | — | — | — |
| MUST-04 | Dispatch alerts (email, Telegram, or Web Push) for seismic events exceeding a magnitude threshold or estimated to produce felt intensity in Sibiu, with deduplication across an aftershock sequence. | TODO | — | — | — |
| MUST-05 | Provide "ce fac acum" (post-earthquake) and "ce fac înainte" (preparedness) safety guidance pages backed by official sources and available offline via PWA. | TODO | — | — | — |
| MUST-06 | Support citizen "am simțit" reports per seismic event with a simple intensity scale and approximate location, and display a per-event felt intensity map. | TODO | — | — | — |
| MUST-07 | Display statistics for assessed buildings grouped by seismic risk class and neighborhood/district, plus year-over-year consolidation progress where historical data exists. | TODO | — | — | — |
| MUST-08 | Enforce role-based permissions for visitor, subscriber, curator (geocoding review and field photos), and admin roles. | PARTIAL | `backend/src/middleware/auth.ts:81`, `backend/src/routes/rbac.ts:6` | `backend/tests/auth-and-rbac.test.ts` (`enforces the full 5-actor (unauth + 4 roles) × 4-route 401/403/200 matrix and live-DB role revocation`) | `./scripts/smoke.sh` 4-role login & RBAC verification (curator/admin domain endpoints pending feature slices) |
| TECH-01 | Implement two-step geocoding (automated geocoder with cache plus manual review) with a confidence score; prevent any assessed building with unconfirmed coordinates below the confidence threshold from appearing on the map. | TODO | — | — | — |
| TECH-02 | Run INFP data feed polling as an idempotent job keyed by seismic event ID, resilient to feed unavailability and minor format changes (verified with fixtures). | TODO | — | — | — |
| TECH-03 | Group alert notifications using a time-window rule (aftershock window) verified with simulated-time tests. | TODO | — | — | — |
| TECH-04 | Configure a Progressive Web App (PWA) that caches safety guidance content for offline availability. | TODO | — | — | — |
| TWIST-01 | Normalize, geocode, and deduplicate dirty official addresses (abbreviations, street-number ranges, distinct building wings/corps, renamed streets) with human confirmation below the confidence threshold, preserving confirmed human decisions across re-imports. | TODO | — | — | — |
| TWIST-02 | Evaluate seismic event alerts using a combined rule (magnitude threshold, aftershock grouping window, and estimated felt intensity in Sibiu derived from magnitude and distance) verified with simulated-time tests. | TODO | — | — | — |
| DOD-01 | Publish the real Sibiu assessed buildings list on the live map with at least 90% of addresses geocoded and at least 10 field-surveyed assessed buildings displaying field photos. | TODO | — | — | — |
| DOD-02 | Collect the seismic event data feed continuously for at least 14 days and display at least one real seismic event with its distance from Sibiu. | TODO | — | — | — |
| DOD-03 | Verify the aftershock time-window grouping rule with at least 5 automated tests using simulated time. | TODO | — | — | — |
| DOD-04 | Verify manually that "strada mea" address search returns the exact expected assessed buildings for 5 Sibiu addresses. | TODO | — | — | — |
| DOD-05 | Demonstrate offline access to safety guidance content in the PWA. | TODO | — | — | — |
