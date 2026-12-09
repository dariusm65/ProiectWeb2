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
P39 — Seismic Risk & Real-Time Earthquakes web application for Sibiu, Romania.
It helps citizens and local stakeholders explore Sibiu seismic risk data and monitor real-time earthquakes.
This is a brand-new repository; runtime and deployment targets are open (Q-001, Q-006).

## 2. Stack and commands
Stack not initialized yet — empty repository (blocked on Q-001, Q-002, Q-005).

```bash
# Ledger lint (verified during setup)
python3 docs/agents/tools/ledger-lint.py

# Install, build, run, test, lint/type-check: not run: no application stack initialized yet (Q-001, Q-002)
# Screenshot (light/dark): not run: no UI runtime or screenshot tool configured yet (Q-005)
```

## 3. Layout
- `docs/agents/` — decisions, patterns, contracts, open questions, architecture, and ledger lint tool.
- `docs/design/` — UI guardrails (`DESIGN.md`), screen/component registry (`registry.yaml`), `mocks/`, and `screens/`.
- `.claude/` — repo-tracked `/plan` and `/build` skills plus `planner` and `builder` agents.
- Application source and test directories will be added after Q-001 and Q-002 are answered.

## 4. Rules for this repo
- Use domain terms strictly as defined in `CONTEXT.md`.
- Do not scaffold framework files or hard-code external feeds until Q-001 through Q-004 are answered.
- Keep `.claude/skills/` and `.claude/agents/` tracked in git; keep `.claude/worktrees/` ignored.

## 5. Release
- Default branch is `main` (no remote or release pipeline configured yet; see Q-006).
- Never push, merge to a shared branch, tag, release, or deploy without the user's explicit go.

## 6. Definition of done
- `python3 docs/agents/tools/ledger-lint.py` passes.
- Automated test command passes (once defined in Q-002).
- Build, lint, and type-check commands pass (once defined in Q-001).
- Screenshots of every changed screen, light and dark, compared with `docs/design/DESIGN.md` (once Q-005 is answered).
- New practices recorded as candidate patterns; open points recorded as Q- entries.
