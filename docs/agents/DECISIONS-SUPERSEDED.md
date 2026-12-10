# Decisions superseded — ProiectWeb2 (P39)

<!-- graffino-agentic:begin v1 -->
> Decisions that no longer apply. **Never obeyed**; read only to explain old code or a
> past choice. Each points to the entry that replaced it. `ledger-lint.py --fix`
> keeps this file in sync: superseded entries move here from `DECISIONS.md`, and
> their index lines move here from its index.
<!-- graffino-agentic:end -->

## Index
- D-007 · Docker Compose local stack and Ubuntu Azure VM + Caddy + DuckDNS auto-deploy · _superseded-by D-008_

---

## D-007 · Docker Compose local stack and Ubuntu Azure VM + Caddy + DuckDNS auto-deploy
- **Status:** superseded-by D-008
- **Rule:** Run local development and grading via `docker compose up` (PostgreSQL 16, Mailpit, Express REST API, built React SPA). Host production on an Ubuntu Azure VM with Docker Compose behind Caddy (automatic HTTPS) on a DuckDNS domain, backed by persistent volumes for PostgreSQL data and uploaded field photos. Deploy automatically from GitHub Actions on merge to `main` after CI passes (agents still never push, merge, tag, release, or deploy without explicit user approval).
- **Why:** Ensures reproducible one-command grading locally and automated HTTPS hosting with durable 14-day seismic event collection and field photo storage in production (`DOD-01`, `DOD-02`).
- **Evidence:** Owner resolution of `Q-006` (`docs/agents/OPEN-QUESTIONS.md`).
