
## 2026-12-11 · Migrare domeniu producție și pipeline normalizare AMCCRS
Unealta: Antigravity (/plan + /build)
Ce am cerut (pe scurt): migrarea configurației de la Sibiu la București (p39-bucuresti.duckdns.org) și un parser determinist pentru lista oficială AMCCRS de 2.801 imobile.
Ce am primit: actualizare Caddyfile/CI/CD și parser RFC 4180 care a extras 2.799 rânduri valide și a izolat 2 anomalii.
Ce am făcut cu ea: am verificat manual cele 2 rânduri excluse în DATA.md, am actualizat /etc/caddy/Caddyfile pe VM-ul Azure și am confirmat TLS 1.3 și smoke.sh pe noul URL.

## 2026-12-12 · Slice 1: Schema DB, geocodare cu prag, poller INFP și gruparea replicilor
Unealta: Antigravity (/plan + /build)
Ce am cerut (pe scurt): migrație SQL 002, import idempotent AMCCRS cu detecție duplicate, geocodare Nominatim limitată pe București cu prag 0.80, poller INFP și regulă de grupare a replicilor cu teste pe timp simulat.
Ce am primit: 6 tabele noi, scripturi CLI pentru import și geocodare, poller INFP cu 5 teste pe timp simulat (vi.useFakeTimers) și 5 rute publice documentate în OpenAPI.
Ce am făcut cu ea: am aprobat deciziile D-013, D-014, D-015 și contractul C-008; la rularea testelor am verificat eșecul inițial din geocode.test.ts legat de numărătoarea cache-ului pentru rândurile rămase sub pragul 0.80 și am confirmat că doar clădirile peste prag sunt expuse pe hartă.

## 2026-12-13 · Corecții pe mock-urile HTML (DS-p39-001–005) și silueta skyline
Unealta: Antigravity CLI (`agy`)
Ce am cerut (pe scurt): rezolvarea defectelor de lizibilitate din capturile HTML (spațierea cuvintelor, pasul pentru scurgeri de gaze, textul tăiat din select-ul de alerte, consistența datelor) și adăugarea unui skyline discret cu blocuri în partea de jos a paginii `005`.
Ce am primit: primele variante aveau spații strânse între cuvinte („Modîntunecat”), text tăiat în dropdown-ul de magnitudine, un pas aglomerat cu 5 acțiuni la gaz (cu dublură la „Ieși doar pe scări”), iar prima variantă de desen avea ferestre și se suprapunea peste textul din subsol.
Ce am respins / corectat și de ce:
- Am cerut verificarea explicită a `letter-spacing`, `word-spacing` și a fișierelor `.woff2` și înlocuirea lor cu fonturile complete.
- Am spart pasul de gaz în 5 pași scurți după recomandările DSU/IGSU, am legat `≥ 5,0 ML` cu spații nedespărțibile, am scurtat eticheta din `<select>` la `≥ 5,0 ML sau resimțit în București` și am mărit spațiul din `← Înapoi la listă`.
- Am respins varianta de clădiri cu geamuri din spatele textului pe `005` și am cerut doar conturul continuu al acoperișurilor (efect de lentilă portocalie, mai vizibil pe modul luminos), poziționat strict sub textul de subsol și ascuns în `@media print`.

## 2026-12-13 · Implementare frontend React (Seismo UI), offline PWA și review cu sub-agenți
Unealta: Antigravity CLI (`agy`, cu sub-agenți paraleli pe componente și review)
Ce am cerut (pe scurt): implementarea ecranelor aprobate în `frontend/` (`LandingPage`, `MapExplorerPage`, `StatsSafetyPage`, `Header`, `AlertModal`, `AlertPreferencesModal`), conectate la rutele din `backend/src/routes/` (`/api/buildings`, `/api/earthquakes`, `/api/stats`), cu acces offline pentru ghidul de siguranță și review paralel pe performanță, securitate și accesibilitate.
Ce am primit: agentul a implementat paginile și service worker-ul `frontend/public/sw.js`, dar review-ul sub-agenților a semnalat că scriptul inline pentru temă din `index.html` ar fi fost blocat în producție de Helmet CSP (`scriptSrc: ["'self'"]`), `sw.js` nu punea în cache bundle-urile Vite cu hash (`/assets/*.js`), iar modalul de preferințe putea fi deschis fără autentificare.
Ce am respins / corectat și de ce:
- Am mutat inițializarea temei în `frontend/public/theme-init.js` (`'self'`) și am adăugat precaching dinamic pentru bundle-urile `/assets/` în `sw.js` (cu verificare `res.ok`).
- Am blocat accesul neautentificat la `AlertPreferencesModal`, am adăugat debounce (`250ms`) + `AbortController` pe căutarea din hartă și am adăugat focus trap + `aria-pressed` / `aria-current` în modale și filtre.

## 2026-12-14 · Pagină de start într-un singur ecran și Slice 2 (cutremure INFP, „Am simțit”, alerte în PostgreSQL)
Unealta: Antigravity CLI (`agy`, cu sub-agenți paraleli de audit)
Ce am cerut (pe scurt): încadrarea primei pagini (`/`) într-un singur ecran fără scroll vertical, afișarea numărului de clădiri geocodate pe `/harta`, desenarea și aprobarea machetei `DS-p39-006`, implementarea paginii `/cutremure` cu raportare „Am simțit”, salvarea preferințelor de alertă în PostgreSQL (`/api/subscriptions/me`), trimiterea alertelor prin Nodemailer și adăugarea testelor E2E Playwright.
Ce am primit: prima pagină a fost reorganizată cu pașii pe 3 coloane (`100dvh`), iar în `DS-p39-006` am corectat înainte de aprobare textul lipit din butonul de temă (`Modîntunecat`) și spațiile înainte de unități (`ML`, `km`). După implementare, sub-agenții de review au semnalat lipsa unui index unic pe `(seismic_event_id, reporter_hash)`, lipsa rate-limiting-ului pe `POST /felt`, interogări N+1 în `mailer.ts` și o reîncărcare redundantă în `EarthquakesPage.tsx`.
Ce am respins / corectat și de ce:
- Am adăugat migrarea `004_slice2_indexes_and_constraints.sql` și am trecut `POST /api/earthquakes/:id/felt` pe `INSERT ... ON CONFLICT DO UPDATE` cu rate-limiter și hash bazat doar pe IP (fără `User-Agent`).
- Am eliminat interogările N+1 din `mailer.ts` (`LEFT JOIN` + `UNNEST`) și am stabilizat efectele din `EarthquakesPage.tsx` / `AlertPreferencesModal.tsx` + contrastul badge-urilor.
- Am adăugat suita E2E `e2e/slice2-earthquakes.spec.ts` și am verificat toate testele pe PostgreSQL 16.

## 2026-12-15 · Implementare Slice 3 (coadă de revizuire curatori DS-p39-007 și upload fotografii clădiri)
Unealta: Antigravity CLI (`agy`)
Ce am cerut (pe scurt): planificarea, desenarea machetei `DS-p39-007`, implementarea migrării SQL `005_curator_and_photos.sql`, a rutelor de curator/admin (`GET /api/buildings/review-queue`, `PATCH /api/buildings/:id/geocode`, `POST /api/buildings/:id/photos` cu validare magic-bytes și servire `/uploads/`), a paginii `/curatori`, a galeriei de fotografii în `/harta`, precum și a testelor Vitest și Playwright E2E.
Ce am primit: macheta `DS-p39-007` (light/dark), migrarea `005`, endpoint-urile protejate prin sesiune cookie + CSRF + `requireRole('curator', 'admin')`, `CuratorReviewPage.tsx`, galeria și formularul de upload din `MapExplorerPage.tsx`, plus suita de teste pe PostgreSQL 16 și testul E2E `e2e/slice3-curator.spec.ts`.
Ce am respins / corectat și de ce:
- În `DS-p39-007` am aliniat pe un rând butoanele din `.form-actions` și am înlocuit etichetele tehnice (`confirmed`, `rejected`, `candidate`, `confirmed_distinct`, `D-015`, `Eroare API`) cu formulări naturale în limba română.
- La auditul de edge-case-uri am tratat în `handlePhotoUpload` erorile de parsare multipart non-`MulterError` cu răspuns `400` JSON (în loc de `500`) și am adăugat `aria-live="polite"` pe mesajele de confirmare din `CuratorReviewPage.tsx` și `MapExplorerPage.tsx`.
- Am verificat toate suitele (`lint`, `typecheck`, `npm test` cu 43 de teste pe PostgreSQL 16, `ledger-lint.py`) și testul E2E Playwright.

## 2026-12-15 · Uniformizare word-spacing și clarificare buton „Intră în cont”
Unealta: Antigravity CLI (`agy`)
Ce am cerut (pe scurt): uniformizarea spațierii dintre cuvinte (`word-spacing`) pe toate paginile și modalele aplicației și înlocuirea butonului vag „Intră” din bara de navigație cu „Intră în cont”.
Ce am primit: la verificarea vizuală a aplicației live am observat că textele secundare și ferestrele modale aveau `word-spacing: 0.12em` (mai aerisit decât restul interfeței), iar eticheta „Intră” din header era prea vagă față de tab-urile „Cont nou” / „Am deja cont” din modal.
Ce am respins / corectat și de ce:
- Am schimbat `word-spacing` la `normal` în `frontend/src/styles/app.css` (`body`, `.btn`, `.modal`, `.form-select`) pentru o densitate uniformă a textului pe toate paginile (`/`, `/harta`, `/cutremure`, `/ghid`, `/curatori`) și pe ambele teme.
- Am redenumit butonul din header din „Intră” în „Intră în cont”, am actualizat mock-urile `DS-p39-001`–`005` și am făcut idempotent testul `e2e/slice3-curator.spec.ts`.

## 2026-12-16 · Slice 4: afișare completă pin-uri pe hartă, verificare offline PWA și căutare 5 adrese
Unealta: Antigravity CLI
Ce am cerut (pe scurt): afișarea tuturor clădirilor geocodate pe hartă (`GET /api/buildings?mapOnly=true` cu `limit` până la `3000` și câmpuri ușoare de marker, actualizarea `MapExplorerPage.tsx` și `openapi.ts`), verificarea offline PWA pentru `/ghid` (`DOD-05`) și a căutării pe 5 adrese din București (`DOD-04`) prin Playwright E2E, documentarea feed-ului live INFP în `DATA.md` (`HUMAN-02`) și actualizarea `docs/REQUIREMENTS.md`.
Ce am primit:
- `backend/src/routes/buildings.ts` permite `limit` până la `3000` exclusiv când `mapOnly=true` (returnând câmpurile ușoare `id`, `externalKey`, `normalizedAddress`, `sector`, `riskCategory`, `lat`, `lng`, `geocodeConfidence`, `geocodeStatus`), păstrând limita `500` pentru cererile complete; `backend/src/openapi.ts` documentează limitele.
- `frontend/src/api/client.ts` (`fetchMapMarkers`, `MapMarkerItem`) și `frontend/src/pages/MapExplorerPage.tsx` încarcă până la `3000` de repere geocodate pe hartă păstrând lista laterală la `100` de elemente și distingând explicit în contor numărul de clădiri afișate în listă, totalul filtrat și totalul geocodat pe hartă.
- `frontend/public/manifest.webmanifest`, `frontend/index.html` și `frontend/public/sw.js` servesc și precache-uiesc manifestul PWA; `e2e/slice4-offline-and-search.spec.ts` verifică `/manifest.webmanifest`, reîncărcarea offline a paginii `/ghid` (`context.setOffline(true)`) și 5 căutări de adrese din București (cu diacritice, fără diacritice și cu numere stradale).
- `DATA.md` documentează capturile live din feed-ul FDSNWS INFP, intervalul de polling (`60000 ms`) și regulile de mapare, iar `docs/REQUIREMENTS.md` marchează `HUMAN-02`, `DOD-04` și `DOD-05` ca `OK`.
Ce am verificat: `npm run lint`, `npm run typecheck`, `npm test` (11 fișiere / 43 teste pe PostgreSQL 16), `npm --prefix frontend run build`, `npm --prefix backend run build`, `npx playwright test` (6 teste E2E trecute) și `python3 docs/agents/tools/ledger-lint.py`.
