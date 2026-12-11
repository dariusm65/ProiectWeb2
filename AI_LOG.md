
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
