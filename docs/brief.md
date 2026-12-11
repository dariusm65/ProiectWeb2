# P39 · Risc seismic: clădiri cu bulină + cutremure în timp real
Categoria B · Date publice · Dificultate ★★★★ · Efort estimat ~36h · Runda 2 · 1 student

Pe scurt: aplicație care combină lista oficială a clădirilor încadrate în clase de risc seismic din București (AMCCRS, geocodate și pe hartă) cu fluxul în timp real al cutremurelor (INFP / Vrancea) și cu alerte, plus pagini pentru locuitori: "clădirea mea e pe listă?", "ce fac după un cutremur?".

> **Notă pivot (2026-12-11, `D-009`–`D-012`):** Orașul țintă a fost migrat de la Sibiu la **București (`44.4268, 26.1025`)** pe domeniul `https://p39-bucuresti.duckdns.org`, folosind registrul oficial AMCCRS (`RsI`–`RsIV`). Livrabilul `FIELD.md` (fișa de teren fizică) a fost eliminat cu aprobarea cadrului didactic (`D-012`).

## Input uman obligatoriu
Orașul ales: București (`44.4268, 26.1025`). Datele reale: lista oficială AMCCRS a clădirilor expertizate tehnic și încadrate în clase de risc seismic (`https://amccrs-pmb.ro/lista-imobile-2/`), fluxul de cutremure al INFP (pagină / feed public), harta. Livrabil activ: `DATA.md` (`FIELD.md` eliminat conform aprobării titularului de curs, `D-012`).

## Cerințe funcționale (must)
- Import al listei de clădiri (PDF / tabel), geocodare a adreselor cu revizuire manuală a celor incerte, clasa de risc, anul expertizei, stare (consolidată / în lucru / nu).
- Harta cu clădirile, filtre pe clasă, căutare pe adresă ("strada mea"), pagină per clădire cu istoric și poze din teren.
- Flux de cutremure: polling la interval mic al sursei INFP, stocare (magnitudine, adâncime, epicentru, oră), hartă și listă; pagină per eveniment cu distanța față de București.
- Alerte (email / Telegram / Web Push) la cutremure peste un prag de magnitudine sau resimțite în oraș, cu deduplicare (aceeași secvență de replici nu produce 20 de alerte).
- Pagina "ce fac acum" (după cutremur) și "ce fac înainte", cu conținut validat de surse oficiale, offline în PWA.
- Raportare de către utilizatori: "am simțit" cu intensitate (scară simplă) și locație aproximativă; hartă de intensitate resimțită per eveniment.
- Statistici: clădiri pe clasă și cartier/zonă, evoluția consolidărilor pe ani (dacă datele există).
- Roluri: vizitator, abonat, curator (geocodări, poze), admin.

## Cerințe tehnice specifice
- Geocodarea e în doi pași (automat cu cache + revizuire manuală), cu scor; nicio clădire nu apare pe hartă cu coordonate neconfirmate sub prag.
- Polling-ul sursei INFP e un job idempotent (id de eveniment), tolerant la indisponibilitate și la schimbări minore de format (fixtures).
- Alertele folosesc o regulă de grupare în timp (fereastra de replici) testată cu timp simulat.
- PWA cu conținutul de siguranță disponibil offline.

## Twist: adresele și replicile
Adresele din lista oficială sunt murdare (abrevieri, intervale de numere, corpuri diferite, străzi redenumite). Pipeline de normalizare + geocodare + deduplicare cu confirmare umană sub pragul de încredere, păstrând decizia la re-import. Pentru cutremure: regulă de alertă (prag de magnitudine, fereastra de replici, estimare resimțire în București din magnitudine și distanță) testată cu timp simulat.

## Definition of Done
- Lista reală e pe hartă live, cu minim 90% din adrese geocodate și cele 10 clădiri din teren cu poze.
- Fluxul de cutremure e colectat de minim 14 zile; un eveniment real e vizibil cu distanța.
- Regula de grupare a replicilor are minim 5 teste cu timp simulat.
- "Strada mea" găsește clădirile corecte pentru 5 adrese verificate manual.
- Conținutul de siguranță e disponibil offline (demonstrabil).
