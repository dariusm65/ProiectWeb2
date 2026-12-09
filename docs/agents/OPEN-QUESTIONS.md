# Open questions — ProiectWeb2 (P39)

<!-- graffino-agentic:begin v1 -->
> Unknowns. Work that depends on an open question is out of scope until it is
> answered. Only the user answers; an agent never answers by guessing. An agent may
> write a `Proposed answer` the evidence supports; the question stays
> `investigating` until the user confirms it.
> Answered entries stay, with the answer and date, and usually become a D- or PATTERN-.
<!-- graffino-agentic:end -->

## Index
- Q-001 · What tech stack, framework, and runtime will power P39?
- Q-002 · What test framework and automated test commands will this repo use?
- Q-003 · Which external data feeds provide real-time seismic events and Sibiu seismic risk data?
- Q-004 · What are the initial screens, map provider, and design tokens for the UI?
- Q-005 · How do we capture light and dark UI screenshots in this environment?
- Q-006 · What is the release flow, branching strategy, and deployment target?
- Q-007 · Is there a Claude Design board or Figma URL for `docs/design/DESIGN.md`?

---

## Q-001 · What tech stack, framework, and runtime will power P39?
- **Status:** open
- **Blocks:** Application scaffolding, install/build/run/lint commands in `AGENTS.md` section 2, and directory layout in `ARCHITECTURE.md`.
- **Who answers:** Project owner

## Q-002 · What test framework and automated test commands will this repo use?
- **Status:** open
- **Blocks:** Test runner setup and test-first verification in `AGENTS.md` sections 2 and 6.
- **Who answers:** Project owner

## Q-003 · Which external data feeds provide real-time seismic events and Sibiu seismic risk data?
- **Status:** open
- **Blocks:** External contract definitions in `CONTRACTS.md` (e.g., INFP, EMSC, USGS, or Sibiu municipal/ANCPI assessed building datasets), polling intervals, and attribution rules.
- **Who answers:** Project owner

## Q-004 · What are the initial screens, map provider, and design tokens for the UI?
- **Status:** open
- **Blocks:** Populating `docs/design/DESIGN.md` tokens, `docs/design/registry.yaml` (`DS-p39-*` entries), and initial mocks in `docs/design/mocks/`.
- **Who answers:** Project owner

## Q-005 · How do we capture light and dark UI screenshots in this environment?
- **Status:** open
- **Blocks:** Automated light/dark screenshot command in `AGENTS.md` section 2 and `/build` step 4.
- **Who answers:** Project owner

## Q-006 · What is the release flow, branching strategy, and deployment target?
- **Status:** open
- **Blocks:** `AGENTS.md` section 5 (Release) and `ARCHITECTURE.md` (Build, deploy, runtime).
- **Who answers:** Project owner

## Q-007 · Is there a Claude Design board or Figma URL for `docs/design/DESIGN.md`?
- **Status:** open
- **Blocks:** Publishing UI mocks from `docs/design/mocks/` to a shared review board (`docs/design/DESIGN.md` → Source).
- **Who answers:** Project owner
