# Architecture — ProiectWeb2 (P39)

<!-- graffino-agentic:begin v1 -->
> How this repo is built, generated from the code at backfill and kept current by
> whoever changes the structure. The code wins: when this page is wrong, fix it.
<!-- graffino-agentic:end -->

## Overview
P39 is a visual web application for exploring seismic risk in Sibiu, Romania, and tracking real-time seismic events.
The repository is newly initialized and contains only agentic working rules and design guardrails.
Runtime architecture, data ingestion, and map rendering choices are open (Q-001, Q-003, Q-004, Q-006).

```text
[External Seismic & Risk Data Feeds (Q-003)]
                    │
                    ▼
     [P39 Application Runtime (Q-001)]
                    │
                    ▼
   [Web UI: Sibiu Map & Live Events (Q-004)]
```

## Parts
| Part | Path | Responsibility | Talks to |
|---|---|---|---|
| Agent ledger & lint | `docs/agents/` | Stores decisions, patterns, contracts, open questions, and lint checks | Local contributors & AI agents |
| Design system | `docs/design/` | Holds design tokens, screen registry, HTML mocks, and light/dark screenshots | UI planning & build workflow |

## Data flow
1. Application data flows are not implemented yet (blocked on Q-001 and Q-003).

## State and storage
| What | Where | Owner | Notes |
|---|---|---|---|
| Knowledge ledger | `docs/agents/*.md` | Repository | Validated by `docs/agents/tools/ledger-lint.py` |
| UI design registry | `docs/design/registry.yaml` | Repository | Tracks `DS-p39-*` screens and components |

## Configuration
| Name | Where set | Used by | Notes |
|---|---|---|---|
<!-- names only, never values -->

## Build, deploy, runtime
Application build, test, and deployment pipelines are not configured yet (blocked on Q-001, Q-002, and Q-006). See [AGENTS.md](../../AGENTS.md) sections 2 and 5.

## Boundaries
External data feeds and map services must be recorded in [CONTRACTS.md](CONTRACTS.md) once Q-003 and Q-004 are answered. Secrets and API keys must never be committed.
