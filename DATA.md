# DATA.md — External Datasets & Feed Provenance (P39 Bucharest)

This document records the authoritative provenance, cryptographic integrity, legal reuse basis, row breakdown, and schema mapping for external datasets used by **P39 — Bucharest Seismic Risk & Real-Time Seismic Events** (`D-009`, `D-010`, `D-012`, `C-003`, `C-006`).

> **Deliverable note (`D-012`):** Following the geographic pivot to Bucharest (`44.4268, 26.1025`), the `FIELD.md` physical walk-around survey deliverable was waived with course instructor approval. `DATA.md` serves as the sole data-provenance deliverable.

---

## 1. Official Bucharest Assessed Buildings Dataset (AMCCRS)

### 1.1 Provenance & Integrity

| Field | Value |
|---|---|
| **Issuing authority** | **AMCCRS** — *Administrația Municipală pentru Consolidarea Clădirilor cu Risc Seismic* (Primăria Municipiului București / PMB) |
| **Source page URL** | `https://amccrs-pmb.ro/lista-imobile-2/` |
| **Official dataset update date** | `2026-10-06` |
| **Retrieval / download date** | `2026-12-11` |
| **Repository raw path** | `data/raw/Lista Cladiri 2026.csv` |
| **Normalized output path** | `data/processed/bucharest-buildings.json` (generated deterministically by `scripts/parse-amccrs.ts`) |
| **Encoding & format** | UTF-8 with BOM (`EF BB BF`), RFC 4180 comma-separated values (`1` header row + `2,801` building records; `3` records contain quoted multi-line history fields; `108` legacy CP1252 C1 punctuation codepoints `0x84`/`0x85`/`0x93`/`0x94`/`0x96` sanitized during normalization) |
| **Exact SHA-256 (`Lista Cladiri 2026.csv`)** | `2504d0eca7a13e00f8b0450a9c12d1ef7dd177ef6d297de7e3cd2c20142fd6f1` |
| **Legal reuse basis** | Public-interest information published officially by a Romanian municipal authority under **Law no. 544/2001 on free access to information of public interest** (*Legea nr. 544/2001 privind liberul acces la informațiile de interes public*) and **OG no. 20/1994** / **Law no. 212/2022** regarding seismic risk reduction for existing buildings, reused with full source attribution for academic and civic public-safety information. |

Verification command:

```bash
sha256sum "data/raw/Lista Cladiri 2026.csv"
# 2504d0eca7a13e00f8b0450a9c12d1ef7dd177ef6d297de7e3cd2c20142fd6f1  data/raw/Lista Cladiri 2026.csv
```

---

### 1.2 Record Breakdown (2,801 Total Rows)

All **2,801** data rows in `data/raw/Lista Cladiri 2026.csv` have 12 columns and map into normalized classification buckets as follows:

| Normalized `riskCategory` | Semantic Count | Substring-First Count* | Official Raw Values in Column 10 (`Ultima incadrare in clasa de risc`) |
|---|---:|---:|---|
| `RsI` | **415** | 415 | `1.Clasa de risc seismic RsI.` (and casing/whitespace variants such as `1.RSI.`, `1.Clasa de Risc Seismic RSI.`) |
| `RsII` | **492** | 492 | `2.Clasa de risc seismic RsII.` (and casing/whitespace variants such as `Clasa de risc seismic RsII.`, `2.Clasa de RISC Seismic RSII.`) |
| `RsIII` | **168** | 168 | `3.Clasa de risc seismic RsIII.` (including typo variant `3.Clsa de risc seismic RSIII` and whitespace/casing variants) |
| `RsIV` | **11** | 11 | `4.Clasa de risc seismic RsIV.` |
| `urgency` | **1,451** | 1,452* | Legacy `U1`–`U3` urgency categories under P100-92 (`INCADRARE IN CATEGORIE DE URGENTA; NEINCADRATE IN CLASE DE RISC SEISMIC CORESPUNZATOARE` — 1,450 rows; `ÎNCADRARE ÎN CATEGORIE DE URGENȚĂ U2.` — 1 row at `Nr. Ctr. 1316`) |
| `consolidated` | **118** | 118 | `5.CONSOLIDATE`, `5.Consolidate`, `CONSOLIDATE` |
| `uncategorized` | **144** | 143* | `NEINCADRAT IN CATEGORIA DE URGENTA SAU CLASE de RISC SEISMIC CORESPUNZATOARE` (143 rows) + `NEINCADRAT IN CATEGORIE DE URGENTA SAU CLASE DE RISC SEISMIC CORESPUNZATOARE` (1 row at `Nr. Ctr. 1610`, *Șoseaua Iancului 57 (bloc 101B)*) |
| Flagged (`isMalformed: true`, `riskCategory: null`) | **2** | 2 | **2 malformed/blank classification rows:**<br>1. **Row #1606 / CSV line 1610 (`Nr. Ctr. 1615`, *Strada ICOANEI 110, bl.110*, Sector 2):** Column 10 contains expert name `"Popescu V. Dumitru Dan"` instead of a classification (`anomalyType: "malformed_risk_class"`; `Observatii` mentions `RsII` in 2020 for energy-efficiency documentation).<br>2. **Row #2474 / CSV line 2478 (`Nr. Ctr. 2490`, *Strada VITEJESCU 16*, Sector 4):** Column 10 is empty `""` (`anomalyType: "blank_risk_class"`; `Observatii` mentions `U2/U3`). |
| **Total** | **2,801** | **2,801** | 100% of data rows accounted for |

> **\*Note on `1,451 / 144` vs `1,452 / 143`:** Row #1601 (CSV line 1605, `Nr. Ctr. 1610`, *Soseaua IANCULUI 57 (bloc 101B)*) spells its classification `"NEINCADRAT IN CATEGORIE DE URGENTA SAU CLASE DE RISC SEISMIC CORESPUNZATOARE"` (`CATEGORIE` with `E`), whereas the other 143 uncategorized rows spell `"NEINCADRAT IN CATEGORIA DE URGENTA..."` (`CATEGORIA` with `A`). Naive substring matching for `"CATEGORIE DE URGENTA"` before checking the leading `"NEINCADRAT"` negation counts `1,452` urgency and `143` uncategorized; `scripts/parse-amccrs.ts` checks `"NEINCADRAT"` first so that row is accurately normalized as `uncategorized` (`1,451` urgency + `144` uncategorized), and never guesses classifications from free-text `Observatii` on the 2 malformed/blank rows.

#### Distribution by Normalized Administrative Sector (`Sector 1`–`Sector 6`)

Raw sector strings contain casing, trailing whitespace/tabs, missing spaces (`sector3`), and one building-block annotation (`Sector 5(bloc 1)` at `Nr. Ctr. 2760`, *Strada BALTAGULUI 13*). All 2,801 rows normalize cleanly into `Sector 1`–`Sector 6`:

| Normalized Sector | Building Count | Raw Variants Observed |
|---|---:|---|
| `Sector 1` | 733 | `Sector 1`, `Sector 1 `, `sector 1` |
| `Sector 2` | 888 | `Sector 2`, `Sector 2\t` |
| `Sector 3` | 559 | `Sector 3`, `sector 3`, `sector3` |
| `Sector 4` | 365 | `Sector 4` |
| `Sector 5` | 209 | `Sector 5`, `Sector 5 `, `Sector      5`, `Sector 5(bloc 1)` |
| `Sector 6` | 47 | `Sector 6` |
| **Total** | **2,801** | |

> **Identifier uniqueness note:** Column 1 (`Nr. Ctr.`) has **2,779** distinct integer values across the **2,801** rows (22 numbers repeat in later table sections, e.g., `2083`, `2200`, `2767`). Therefore `scripts/parse-amccrs.ts` assigns a unique 1-based `sourceRowNumber` (`1`–`2801`), `csvLineNumber`, and deterministic `externalKey` (`amccrs-2026-0001`..`amccrs-2026-2801`) alongside `registrationNumber` (`Nr. Ctr.`).

---

### 1.3 Column Mapping (`Lista Cladiri 2026.csv` → `bucharest-buildings.json`)

| Col # | Raw CSV Header | JSON Field(s) in `bucharest-buildings.json` | Normalization Rule |
|---:|---|---|---|
| 1 | `Nr. Ctr.` | `registrationNumber` (`number \| null`), `sourceRowNumber`, `externalKey` | Trim and parse integer; pair with 1-based `sourceRowNumber` (`amccrs-2026-XXXX`) because `Nr. Ctr.` repeats across 22 rows. |
| 2 | `Adresa` | `rawStreetAddress`, `streetAddress`, `normalizedAddress` | Sanitize CP1252 C1 punctuation (`\u0084`→`„`, `\u0085`→`…`, `\u0093`→`“`, `\u0094`→`”`, `\u0096`→`–`), collapse whitespace, and combine with `Nr` + `Sector` + `București` in `normalizedAddress`. |
| 3 | `Nr` | `rawStreetNumber`, `streetNumber`, `buildingWing` | Preserve raw range/divider notation (`19÷21 (corp A+B)`, `28-30`); extract optional `corp`/`bl.` wing annotation when present (including `bloc 1` leaked into `Sector 5(bloc 1)`). |
| 4 | `Sector` | `rawSector`, `sector` (`"Sector 1"`..`"Sector 6"`), `sectorNumber` (`1`..`6`) | Case-insensitive match `sector\s*([1-6])` → canonical `"Sector N"`. Any parenthetical block suffix (e.g., `(bloc 1)`) is preserved in `buildingWing`. |
| 5 | `Anul construirii` | `rawBuildYear`, `buildYear` (`number \| null`) | Extract exact 4-digit year when unambiguous (`1800`–`2026`); keep raw string (`"1935-1947"`, `"inainte de 1880"`, `"perioada interbelica"`) in `rawBuildYear` (`null` when range/textual/empty). |
| 6 | `Regimul de inaltime` | `heightRegime` (`string \| null`) | Sanitize whitespace/C1 chars (e.g., `"S+P+2E"`, `"2S+P+7E"`, `null` if blank). |
| 7 | `Numar de apartamente` | `rawApartmentCount`, `apartmentCount` (`number \| null`) | Parse non-negative integer when purely numeric; keep raw string (`"-"`, `"36 (corp A+B)"`, `"6;13"`) in `rawApartmentCount`. |
| 8 | `Anul Elaborarii Expertizei Tehnice` | `rawAssessmentYear`, `assessmentYear` (`number \| null`) | When multiple assessment years are listed (`"1993;1995"`, `"2024-2025"`), extract the most recent valid 4-digit year (`1800`–`2026`) as `assessmentYear` while preserving `rawAssessmentYear`. |
| 9 | `Expertul tehnic atestat pentru cerinta esentiala de calitate-rezistenta mecanica si stabilitate - M.D.L.P.A.` | `technicalExpert` (`string \| null`) | Trim leading/trailing whitespace and sanitize C1 punctuation (`null` if empty). |
| 10 | `Ultima incadrare in clasa de risc` | `rawRiskClassification`, `riskCategory`, `seismicRiskClass`, `consolidationStatus`, `isMalformed`, `anomalyType`, `anomalyMessage` | Deterministically map into `"RsI" \| "RsII" \| "RsIII" \| "RsIV" \| "urgency" \| "consolidated" \| "uncategorized"`, or `null` with `isMalformed: true` (`"malformed_risk_class"` / `"blank_risk_class"`). Set `seismicRiskClass` for `RsI`–`RsIV` (`null` otherwise) and `consolidationStatus` (`"consolidated"` when `riskCategory === "consolidated"`, else `"not_consolidated"`). |
| 11 | `Incadrari anterioare in clasa de risc` | `previousClassifications` (`string \| null`) | Collapse internal tabs/newlines and sanitize C1 chars (`null` if empty). |
| 12 | `Observatii` | `notes` (`string \| null`) | Collapse internal tabs/newlines and sanitize C1 chars (`null` if empty or `"-"`). |

---

## 2. INFP Public Seismic Event Data Feed (`C-003`, `D-010`, `HUMAN-02`)

- **Reference city for epicentral distance & estimated felt intensity:** Bucharest (`44.4268, 26.1025`), primary exposure to the Vrancea intermediate-depth seismic source (`CONTEXT.md`, `D-010`).
- **Feed endpoint (`INFP_FEED_URL` in `backend/src/config.ts`):**
  `https://eida-sc3.infp.ro/fdsnws/event/1/query?format=text&minlat=43.5&maxlat=48.5&minlon=20.0&maxlon=30.0&orderby=time&limit=50`
- **Automatic FDSNWS query parameters (`buildInfpRequestUrl` in `backend/src/ingest/infp.ts`):**
  Every FDSNWS `/fdsnws/event` request automatically appends `orderby=time` (newest events first) when omitted from `INFP_FEED_URL`, without injecting a `starttime` derived from `Date.now()` (avoiding `204 No Content` if the host clock is ahead of the live catalog).
- **Polling interval (`INFP_POLL_INTERVAL_MS`):** `60000` ms (`60` seconds) via `backend/src/workers/infpPoller.ts`, keyed idempotently by `event_id` (`seismic_events.event_id`).
- **Live feed capture (`2026-12-16`):** Observed FDSNWS Event Text (`|`-delimited, 14 columns):

```text
#EventID|Time|Latitude|Longitude|Depth/km|Author|Catalog|Contributor|ContributorID|MagType|Magnitude|MagAuthor|EventLocationName|EventType
quakeml:apiv2.infp.ro/event/atlas24/2026286/00000036|2026-10-13T20:10:16.39|45.177400|23.165300|13.8467|NIEP:rtMl||niep|quakeml:apiv2.infp.ro/event/atlas24/2026286/00000036|ml|1.46|dbevproc||earthquake
quakeml:apiv2.infp.ro/event/atlas24/2026286/00000018|2026-10-13T12:18:02.003|44.130800|22.118000|7.6632|NIEP:rtMl||niep|quakeml:apiv2.infp.ro/event/atlas24/2026286/00000018|ml|1.56|dbevproc||earthquake
```

- **Field mapping (`backend/src/ingest/infp.ts` → `parseFdsnTextFeed` & `ingestSeismicEvent`):**
  - `cols[0]` (`#EventID`) → `eventId` (unique idempotency key)
  - `cols[1]` (`Time`) → `occurredAt` (UTC `TIMESTAMPTZ`)
  - `cols[2]` (`Latitude`), `cols[3]` (`Longitude`) → `lat`, `lng`
  - `cols[4]` (`Depth/km`) → `depthKm` (clamped `>= 0`, rounded to 2 decimals; defaults to `10` if absent)
  - `cols[9]` (`MagType`) → `magnitudeType` (uppercased, e.g. `ml` → `ML`)
  - `cols[10]` (`Magnitude`) → `magnitude` (rounded to 1 decimal)
  - `cols[12]` (`EventLocationName`) → `region` (`null` when empty)
  - Derived on ingest: `distanceToBucharestKm` via `haversineKm(lat, lng, 44.4268, 26.1025)` and `estimatedIntensityBucharest` via `estimateBucharestIntensity(magnitude, distanceKm, depthKm)` (`D-010`, `D-014`).
- **Regression fixtures (`backend/tests/fixtures/`):** `infp-fdsn.txt`, `infp-geojson.json`, and `infp-array.json`, verified in `backend/tests/infp-and-aftershocks.test.ts` and `backend/tests/infp.test.ts`.
