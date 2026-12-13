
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
