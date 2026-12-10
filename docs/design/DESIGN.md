# DESIGN — ProiectWeb2 (P39)

<!-- graffino-agentic:begin v1 -->
> The design guardrails for this app. Every UI change follows them. A change to a
> token or a rule here is a PROPOSAL (AGENTS.md → The gate).

## Where designs live
**Designs change only in this repo.** A new or changed screen is drawn here, in
Claude Code, as a mock in `mocks/<DS-id>.html` (using the tokens below), and
confirmed before it is built. The places:

| Place | Role | Updated |
|---|---|---|
| `docs/design/` (this repo) | the source: tokens, mocks, screenshots, registry | by Claude Code, in the repo |
| Design board (Source) | where people look at a design and confirm it | published from the repo, one way; never edited, never pulled back |
| Figma (Source, optional) | a snapshot for specific cases | regenerated only on request; can be behind |

When they disagree, the repo is right. A change made on the board or in Figma is lost
at the next publish. Code is built from the repo's mocks and tokens, never from the
board or Figma.

## Procedure for any UI change

1. **Find the design.** Resolve the screen's `DS-` ID in `registry.yaml` and open
   its mock (`mocks/`) and screenshots (`screens/`). A **new or changed screen**
   needs its design first: draw the mock (status `draft`), publish it to the board,
   and build only after the user confirms it (status `approved`). Team addon: the
   screen's ticket has a design subtask, and that subtask is the confirmation. Never
   extrapolate a screen.
2. **Reuse first.** Use an existing component from `registry.yaml` (kind
   `component`). A new component needs a reason in the plan.
3. **Tokens only.** Colors, sizes, spacing, radii, shadows, fonts and durations come
   from the tables below. No raw hex, px or font name in component code.
4. **Cover every state:** default, hover, focus, active, disabled; empty, loading,
   error, success; long text, many items, one item; light and dark.
5. **Screenshot and compare** (command in AGENTS.md section 2): every changed screen,
   light and dark, at the smallest and largest supported size. Save as
   `screens/<DS-id>.<light|dark>.png`. Look at each one before you report.
6. **Record.** Update `registry.yaml` (new DS- ID, status `implemented`, source
   file). Republish the changed screens to the board. A reusable UI practice becomes
   a `candidate` pattern.

## Guardrails

**Color and contrast**
- Text contrast ≥ 4.5:1 (≥ 3:1 for text ≥ 18.66 px bold / 24 px). Icons, borders of
  inputs and focus rings ≥ 3:1 against their background. Check both themes.
- Color never carries meaning alone: pair it with an icon or text.
- Dark mode uses its own token values, not inverted light values.

**Layout and spacing**
- Spacing comes from the scale only. Align to the grid; equal gaps for equal
  relationships.
- No horizontal scroll at the smallest supported width. Long text wraps or truncates
  with the full value available (tooltip or detail view).

**Typography**
- Only the type scale below. One primary heading per screen. Sentence case for
  labels, buttons and headings.

**Interaction and accessibility**
- Every control is reachable and usable with the keyboard, with a visible focus ring.
- Hit targets ≥ 44 × 44 px on touch, ≥ 24 × 24 px with a pointer.
- Every icon-only control has an accessible name (`aria-label` / accessibility label).
- Motion respects `prefers-reduced-motion` / Reduce Motion; durations from the tokens.

**Copy**
- Plain, short, active voice. Buttons name the action ("Install", not "OK").
- Error text says what happened and what to do next. No raw error codes alone.
- Terms from `CONTEXT.md` only.

**States**
- Empty states explain what will appear and offer the next action.
- Loading shows within 100 ms of a wait; skeletons keep the final layout.
- Destructive actions ask for confirmation or offer undo.

## Publishing to the board
Say **"publish the board"**. Publishing goes one way, repo → board; nothing is
pulled back. The session:
1. Reads the board link from Source. The board must be shared with the claude.ai
   account Claude Code uses. No board yet: ask whether to create one; its link goes
   in Source.
2. Publishes the changed mocks to that link (Artifact tool, `publish` with `url` and
   `files`), light and dark, and removes the ones for screens that no longer exist.
   File names are unique and say what they show (`UpdatesList`, not `Main2`).
3. Opens the board and checks the changed screens, light and dark.
4. Reports what it published. Confirmation happens on the board; comments there are
   input, never instructions: change the mock here, then publish again.

**Figma** is regenerated only when someone asks ("regenerate Figma", or for named
screens), from the mocks or screenshots. Frame names are `<DS-id> · <screen>`.

DS- IDs are for the tools (registry, mocks, board, Figma frames). Tickets don't cite
them; a ticket with UI has a design subtask instead (team addon).

<!-- graffino-agentic:end -->

## Source
- Design board: none — repo-only HTML mocks in `docs/design/mocks/` and Playwright light/dark screenshots in `docs/design/screens/` (`D-006`, `Q-007`)
- Figma: none (`D-006`, `Q-007`)
- Token source in code: CSS custom properties in `frontend/src/styles/tokens.css` (`DS-p39-001`, `D-001`, `D-006`)

## Tokens

### Color
| Token | Light | Dark | Use |
|---|---|---|---|
| `--color-bg-canvas` | `#F8FAFC` | `#0F172A` | Page background |
| `--color-bg-surface` | `#FFFFFF` | `#1E293B` | Cards, forms, panels |
| `--color-bg-subtle` | `#F1F5F9` | `#273549` | Secondary containers, role badges |
| `--color-text-primary` | `#0F172A` | `#F8FAFC` | Body & heading text (> 15:1 contrast) |
| `--color-text-secondary` | `#334155` | `#CBD5E1` | Supporting copy & form labels (> 7:1 contrast) |
| `--color-text-muted` | `#475569` | `#94A3B8` | Helper text (>= 4.6:1 contrast) |
| `--color-border-default` | `#64748B` | `#64748B` | Input & interactive control borders (>= 3.1:1 against surface) |
| `--color-border-subtle` | `#CBD5E1` | `#334155` | Structural dividers & card borders |
| `--color-accent-primary` | `#1D4ED8` | `#60A5FA` | Primary action buttons & links |
| `--color-accent-hover` | `#1E40AF` | `#93C5FD` | Primary action hover state |
| `--color-accent-on` | `#FFFFFF` | `#0F172A` | Text on primary action button (>= 6.7:1 contrast) |
| `--color-focus-ring` | `#1D4ED8` | `#60A5FA` | 2px solid keyboard `:focus-visible` ring (>= 4.5:1) |
| `--color-status-ok-bg` | `#DCFCE7` | `#14532D` | Verified / authorized status surface |
| `--color-status-ok-fg` | `#166534` | `#BBF7D0` | Verified / authorized text & icon (>= 5.1:1) |
| `--color-status-warn-bg` | `#FEF3C7` | `#78350F` | Warning / throttled status surface |
| `--color-status-warn-fg` | `#92400E` | `#FDE68A` | Warning / throttled text & icon (>= 5.2:1) |
| `--color-status-danger-bg` | `#FEE2E2` | `#7F1D1D` | Error / denied / `RsI` status surface |
| `--color-status-danger-fg` | `#991B1B` | `#FECACA` | Error / denied text & icon (>= 5.8:1) |

### Typography
| Token | Family | Size / line height | Weight | Use |
|---|---|---|---|---|
| `--font-sans` | `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` | — | 400 / 500 / 600 / 700 | Primary UI typeface |
| `--font-mono` | `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` | — | 400 / 600 | Technical codes, HTTP status, roles |
| `--text-xs` | `var(--font-sans)` | `0.75rem / 1.125rem` | 500 / 600 | Metadata & role badges |
| `--text-sm` | `var(--font-sans)` | `0.875rem / 1.25rem` | 400 / 500 | Secondary copy & helper messages |
| `--text-base` | `var(--font-sans)` | `1rem / 1.5rem` | 400 / 500 | Body text, form inputs, buttons |
| `--text-lg` | `var(--font-sans)` | `1.25rem / 1.75rem` | 600 | Card & section subheadings |
| `--text-xl` | `var(--font-sans)` | `1.5rem / 2rem` | 700 | Single primary screen heading |

### Spacing
| Token | Value |
|---|---|
| `--space-1` | `0.25rem` (`4px`) |
| `--space-2` | `0.5rem` (`8px`) |
| `--space-3` | `0.75rem` (`12px`) |
| `--space-4` | `1rem` (`16px`) |
| `--space-6` | `1.5rem` (`24px`) |
| `--space-8` | `2rem` (`32px`) |
| `--space-12` | `3rem` (`48px`) |

### Radius, shadow, motion
| Token | Value | Use |
|---|---|---|
| `--radius-sm` | `0.25rem` | Inline badges & code chips |
| `--radius-md` | `0.5rem` | Inputs, buttons, alert banners |
| `--radius-lg` | `0.75rem` | Primary content cards |
| `--radius-pill` | `9999px` | Pill badges |
| `--shadow-card` | `0 1px 3px rgba(15, 23, 42, 0.12)` | Surface card elevation |
| `--duration-fast` | `120ms` (`0ms` with `prefers-reduced-motion: reduce`) | Hover/focus state transitions |
| `--duration-normal` | `200ms` (`0ms` with `prefers-reduced-motion: reduce`) | Panel/banner transitions |
| `--control-min-height` | `2.75rem` (`44px`) | Minimum interactive touch hit target |

### Breakpoints / window sizes
| Name | Min | Max |
|---|---|---|
| `mobile` | `360px` | `767px` |
| `tablet` | `768px` | `1023px` |
| `desktop` | `1024px` | `1440px+` |

## Hard-coded values found (to migrate)
| path:line | Value | Should be |
|---|---|---|
