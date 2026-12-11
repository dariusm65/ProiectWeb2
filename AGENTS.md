# AGENTS.md — ProiectWeb2 (P39)

<!-- graffino-agentic:begin v1 -->
## How we work here

**Before any work:** `git fetch --all --prune`, then `git pull --ff-only`. Stop on a
non-fast-forward or on uncommitted changes you did not make.

**Always load** (indexes; open the entry, or its topic file, before you rely on it):
`docs/agents/DECISIONS.md`, `docs/agents/PATTERNS.md`,
`docs/agents/CONTRACTS.md`, `docs/agents/OPEN-QUESTIONS.md`, `CONTEXT.md`.

**Load on demand:**

| When | Load |
|---|---|
| You rely on an entry | the entry, or its topic file under `docs/agents/<kind>/` |
| Structural work | `docs/agents/ARCHITECTURE.md` |
| Old code or a past decision needs explaining | `docs/agents/DECISIONS-SUPERSEDED.md`, `PATTERNS-SUPERSEDED.md` (never obeyed) |
| UI work | `docs/design/DESIGN.md`, `docs/design/registry.yaml` |

**Flow:** a change to more than a few lines, or one with a design choice, starts with
`/plan`. The approved plan runs with `/build`. Small fixes go straight to build, with
tests first where tests exist.

### The gate
Ask yourself: **does this change something already approved?**
- **Do, then report:** add a `candidate` pattern; add or answer an open question
  (only with an answer the user gave); write a `Proposed answer` the evidence
  supports (the question stays `investigating` until the user confirms it); fix a
  typo, link or moved path; code that follows the approved entries.
- **Propose and wait:** change, supersede or delete an `approved` pattern or
  decision; promote `candidate → approved`; add a decision; code that contradicts an
  entry. Use this shape, then stop:

```text
PROPOSAL: <add-decision | change | supersede | promote | delete>
- Existing: <ID and what it says, or "none">
- Proposed: <the new rule>
- Why now: <what changed>
- Impact: <files that follow the old rule>
- If approved: <old ID> → superseded-by <new ID> (kept, not deleted)
```
Before you propose, check `docs/agents/REJECTED.md`: never re-propose a rejected item
without new evidence. A rejected proposal is added there with the reason.

### Hard rules
- Build only from `approved` entries. Unanswered means out of scope: record a Q-,
  never invent a value, a requirement or a behaviour.
- Add nothing nobody asked for. Note it as a suggestion instead.
- Build the smallest change that meets the approved criteria, reusing existing code.
  A new abstraction, dependency, configuration option, extension point or broad
  refactor needs a concrete reason today. Never at the cost of tests or error handling.
- Tests first where the repo has tests. Never change what an existing test asserts
  to make code pass; an assertion you think is wrong goes to the user.
- Never write a secret, token, password or personal data into a file, commit or log.
- Never push, tag, release, or deploy without the user's go for that action.
- When you cite past work, label the intent: **replicate** (only for an `approved`
  pattern) or **for awareness only**. History is not a template.
- The code wins over any document. When they disagree, say so and fix the document.
- Report honestly: a failed check is reported with its output; a skipped step is
  named with its reason.

### Ledger rules
- IDs are one sequence per kind in this repo: `D-`, `PATTERN-`, `C-`, `Q-`. Never renumber.
- A provided contract (C-) lives here only; consumers link to it. Changing one is a
  PROPOSAL, and the plan names the consumer files too.
- Superseded entries stay (`status: superseded-by <ID>`) so old code stays explainable.
  Their index lines live in `DECISIONS-SUPERSEDED.md` / `PATTERNS-SUPERSEDED.md`, not
  in the always-loaded indexes; the lint (`--fix`) moves them.
- After any ledger change: `python3 docs/agents/tools/ledger-lint.py --fix` (next free
  ID: `--next D`). It must pass.
- **Confirmed:** when the user confirms an entry in a plan, set `- **Confirmed:** <date>`
  on it. Any edit to an entry removes its Confirmed line.
- A new reusable practice becomes a `candidate` pattern in the same session.
- A settled constraint becomes a decision PROPOSAL in the same session.
<!-- graffino-agentic:end -->

## 1. What this repo is
P39 — Seismic Risk & Real-Time Earthquakes web application for Bucharest, Romania (`44.4268, 26.1025`).
It combines the official Bucharest AMCCRS assessed buildings dataset (normalized, geocoded, and mapped) with real-time INFP Vrancea/Romania seismic events, deduplicated aftershock email alerts, citizen felt intensity reporting, and offline-first PWA safety guides (`D-001`–`D-003`, `D-006`, `D-009`–`D-012`).

## 2. Stack and commands
- **Backend:** Node.js 22 + TypeScript + Express REST API (Helmet CSP/HSTS, Zod validation, OpenAPI at `/api/docs`), `HttpOnly`/`Secure`/`SameSite` cookie sessions + CSRF + live-DB RBAC (`visitor`, `subscriber`, `curator`, `admin`) + persistent auth rate limiting (`D-001`, `D-002`, `C-001`).
- **Database:** PostgreSQL 16 via `pg` (raw parameterized SQL only, no ORM, sequential startup SQL migrations, `unaccent` + `pg_trgm`) (`D-001`).
- **Frontend & PWA:** React 19 + TypeScript + Vite SPA, Leaflet + OpenStreetMap raster tiles, `vite-plugin-pwa` offline safety guides (`D-001`, `D-006`).
- **Testing & Infra:** Vitest + Supertest on real PostgreSQL 16 (simulated time for aftershock alert-grouping tests), Playwright (E2E, offline PWA, light/dark screenshots), Nodemailer (`Mailpit` local/CI, `Brevo` SMTP in production), Docker Compose locally and on Ubuntu Azure VM (`https://p39-bucuresti.duckdns.org`) behind Caddy + DuckDNS (`D-003`, `D-010`, `D-011`).

```bash
# Ledger lint
python3 docs/agents/tools/ledger-lint.py

# Deterministic AMCCRS CSV normalization -> data/processed/bucharest-buildings.json
npm run parse:amccrs

# Local full-stack environment (PostgreSQL 16 + Mailpit + Express API + built React SPA)
docker compose up --build

# Application commands
npm ci
npm run lint
npm run typecheck          # tsc --noEmit
npm test                   # Vitest + Supertest against real PostgreSQL 16
npm run test:e2e           # Playwright E2E + offline PWA checks
npm run screenshots        # Playwright light/dark UI screenshots -> docs/design/screens/
npm audit --omit=dev
```

## 3. Layout
- `docs/brief.md`, `docs/REQUIREMENTS.md`, `DATA.md` — project brief, requirements traceability matrix (`HUMAN-*`, `MUST-*`, `TECH-*`, `TWIST-*`, `DOD-*`), and AMCCRS dataset provenance (`FIELD.md` waived per `D-012`).
- `data/raw/`, `data/processed/`, `scripts/parse-amccrs.ts` — official AMCCRS CSV registry and deterministic JSON normalization output.
- `docs/agents/` — decisions, patterns, contracts, open questions, architecture, and ledger lint tool.
- `docs/design/` — UI guardrails (`DESIGN.md`), screen/component registry (`registry.yaml`), `mocks/`, and `screens/`.
- `.claude/` — repo-tracked `/plan` and `/build` skills plus `planner` and `builder` agents.
- `backend/`, `frontend/`, `e2e/`, `docker-compose*.yml`, `Caddyfile`, `scripts/smoke.sh` — Express API, SQL migrations, React + Vite SPA, Vitest/Playwright suites, and deployment configs.

## 4. Rules for this repo
- Use domain terms strictly as defined in `CONTEXT.md`.
- Query PostgreSQL exclusively through `pg` with parameterized SQL and sequential SQL migrations — never introduce an ORM (`D-001`).
- Never embed fallback secrets in code; fail fast on startup in production if required secrets are missing (`D-001`).
- Respect Nominatim usage rules (`<= 1 req/s`, custom `User-Agent`, PostgreSQL `geocode_cache`, Bucharest bounding box) and never show an assessed building on the map below `0.85` confidence without human `curator`/`admin` confirmation (`D-009`, `C-007`).
- Keep `.claude/skills/` and `.claude/agents/` tracked in git; keep `.claude/worktrees/` ignored.

## 5. Release
- Default branch is `main`. GitHub Actions CI runs lint, `tsc --noEmit`, Vitest + Supertest on a Postgres 16 service container, `npm audit --omit=dev`, Playwright E2E, and `ledger-lint.py`, then auto-deploys merges on `main` to the Ubuntu Azure VM (`https://p39-bucuresti.duckdns.org`, Docker Compose + Caddy HTTPS + DuckDNS) (`D-003`, `D-011`).
- Never push, merge to a shared branch, tag, release, or deploy without the user's explicit go.

## 6. Definition of done
- `python3 docs/agents/tools/ledger-lint.py` passes.
- Lint (`npm run lint`) and TypeScript type-check (`tsc --noEmit`) pass (`D-003`).
- Automated tests (`npm test` on real PostgreSQL 16, including simulated-time tests where applicable, and `npm run test:e2e`) pass (`D-003`).
- `npm audit --omit=dev` passes without unapproved vulnerabilities (`D-003`).
- Playwright light and dark screenshots of every changed screen are saved under `docs/design/screens/` and compared with `docs/design/DESIGN.md` (`D-003`, `D-006`).
- `docs/REQUIREMENTS.md` rows stay `TODO`/`PARTIAL` unless backed by real code and a passing test; new practices recorded as candidate patterns; open points recorded as `Q-` entries.
