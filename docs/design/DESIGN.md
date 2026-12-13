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
Default theme is **Light Mode ("Warm Paper — Hârtie, nu ecran")** (`data-theme="light"` on initial load), with **Dark Mode** available on demand via the theme toggle or `@media (prefers-color-scheme: dark)`.

| Token | Light (Default) | Dark (On-Demand) | Use |
|---|---|---|---|
| `--color-bg-canvas` | `#FAF8F4` | `#111317` | Warm paper page canvas / dark canvas |
| `--color-bg-surface` | `#FFFFFF` | `#191C22` | Elevated panels, inputs, drawers, popovers |
| `--color-bg-elevated` | `#F3EFE6` | `#22262F` | Subtle warm tint, hover states, secondary containers |
| `--color-bg-subtle` | `#F3EFE6` | `#22262F` | Alias for subtle warm tint containers |
| `--color-text-primary` | `#18181B` | `#F3F4F6` | Primary ink headings & body text (`>= 15.5:1` contrast) |
| `--color-text-secondary` | `#57534E` | `#9CA3AF` | Secondary muted copy & form labels (`>= 6.6:1` contrast) |
| `--color-border-default` | `#C7BFB0` | `#5F687A` | Stronger interactive input & control borders |
| `--color-border-subtle` | `#DDD7CB` | `#2C313D` | `1px` structural dividers & panel borders |
| `--color-accent-primary` | `#E85314` | `#FF6B2B` | Brand accent: **Seismo** SVG mark, step numerals, `2px` active nav underline (alias `--color-accent`) |
| `--color-btn-accent` | `#C9430F` | `#FF6B2B` | Solid accent button fill (`4.92:1` with `#FFFFFF` light, `6.54:1` with `#121316` dark) |
| `--color-btn-accent-hover` | `#B0390B` | `#FF824C` | Solid accent button hover state |
| `--color-accent-hover` | `#D1460C` | `#FF824C` | Brand accent hover state |
| `--color-accent-on` | `#FFFFFF` | `#121316` | Label text & SVG strokes on accent buttons/badge |
| `--color-accent-text` | `#B9481B` | `#FF6B2B` | Inline text links (`>= 4.89:1` on canvas/surface) |
| `--color-focus-ring` | `#B9481B` | `#FF6B2B` | 2px solid keyboard `:focus-visible` ring |
| `--color-status-ok-bg` | `#E6F4EE` | `#132A22` | Offline-ready / verified status surface |
| `--color-status-ok-fg` | `#1E7B56` | `#34D399` | Offline-ready / verified text (`>= 5.0:1`) |
| `--color-status-warn-bg` | `#FEF3C7` | `#2D2411` | Duplicate candidate / warning status surface |
| `--color-status-warn-fg` | `#854D0E` | `#EAB308` | Warning text & icon |
| `--color-status-danger-bg` | `#FCE8EC` | `#33171B` | Error / critical alert surface |
| `--color-status-danger-fg` | `#B3182E` | `#F05252` | Error text & icon |
| `--shadow-card` | `none` (`1px solid #DDD7CB`) | `none` (`1px solid #2C313D`) | Docked panels & inputs (no drop shadows) |
| `--shadow-overlay` | `0 2px 10px rgba(24, 24, 27, 0.08)` | `0 4px 14px rgba(0, 0, 0, 0.35)` | Floating map overlays & centered modal only |

### Sequential Crimson-Burgundy Risk Palette & Grouping Bubbles
Ordered tonal ramp from darkest burgundy (`RsI`) to saturated rose (`RsIV`), keeping non-risk categories restrained and map grouping bubbles strictly neutral gray:

| Token | Hex | Label Text | Use |
|---|---|---|---|
| `--rs1` | `#5E0B2B` | `#FFFFFF` | `RsI` — Bordo foarte închis (`13.47:1`) |
| `--rs2` | `#B3182E` | `#FFFFFF` | `RsII` — Roșu intens (`6.80:1`) |
| `--rs3` | `#E2566B` | `#FFFFFF` | `RsIII` — Roșu-coral (`3.63:1` bold/badge) |
| `--rs4` | `#F0A0B0` | `#3B0719` | `RsIV` — Roz saturat (`8.42:1`) |
| `--color-risk-urgency` | `2px solid #6B7280` (light) / `#9CA3AF` (dark), hollow `4px` square | `—` | `Urgență U1–U3` — Hollow neutral gray square (`12px` legend, `22px` map) |
| `--color-risk-consolidated` | `#1E7B56` | `#FFFFFF` | `Consolidate` — Forest-emerald (`5.22:1`) |
| `--color-risk-unclassified` | `#78716C` | `#FFFFFF` | `Neîncadrate` — Warm stone gray (`4.80:1`) |
| `--color-map-group-bg` | `#E7E3DA` (light) / `#2E3036` (dark) | `#18181B` / `#FAF8F4` | Neutral map grouping bubbles (counts only, never colored by risk) |

### Map Tile Styling (Dark Mode)
OpenStreetMap raster tiles (`https://*.tile.openstreetmap.org`, preserving existing Helmet CSP `img-src`) receive a dark-slate CSS filter solely on `.leaflet-tile-pane` in dark mode so risk markers and grouping bubbles remain un-inverted:
```css
[data-theme='dark'] .leaflet-tile-pane {
  filter: invert(100%) hue-rotate(180deg) brightness(92%) contrast(90%) saturate(75%);
}
```

### Brand Identity ("Seismo" + Concentric Arcs SVG)
- **Brand name:** `Seismo`
- **Entry flow & Layout:** Landing page (`DS-p39-001`, `/`) uses a compact single-screen (`min-height: 100dvh`, zero vertical scroll on desktop `>= 1024×720`, `max-width: 820px` centered) layout with address search (`?q=...` → `DS-p39-004`), direct map link, a 3-column horizontal **"Cum funcționează"** grid on desktop (`>= 768px`, stacking vertically on `< 768px` mobile; alert rule: `cutremur ≥ 5,0 ML în Vrancea sau resimțit în București`), and offline safety guide link (`DS-p39-005`). `DS-p39-004` opens on the Bucharest map with a single `370px` left master-detail panel (`?view=list` default vs. `?view=detail` with `← Înapoi la listă`). `DS-p39-002` / `DS-p39-003` open as a single centered modal (`max-width: 450px`) over the dimmed map. `DS-p39-005` puts the **Safety Guide first** at the top of the page (zero scroll in an emergency) followed by the Statistics section below a `1px` divider.
- **Theme persistence:** Synchronous `<head>` script reads `localStorage.getItem('seismo-theme')` (`"light"` default | `"dark"`) before first paint; CSS + `MutationObserver` on `data-theme` keep the toggle label synced (`Mod întunecat` when light, `Mod luminos` when dark).
- **SVG mark:** Epicenter dot with concentric seismic wave arcs inside a friendly `rx="10"` accent badge (`#FFFFFF` strokes in Light Mode default; `#121316` strokes in Dark Mode via `var(--color-accent-on)`):
```html
<svg viewBox="0 0 44 44" width="38" height="38" fill="none" aria-hidden="true">
  <rect width="44" height="44" rx="10" fill="var(--color-accent)"/>
  <circle cx="22" cy="23.5" r="2.4" fill="var(--color-accent-on)"/>
  <path d="M17.5 26.5A5.4 5.4 0 1 1 26.5 26.5" stroke="var(--color-accent-on)" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M13.8 28.5A9.6 9.6 0 1 1 30.2 28.5" stroke="var(--color-accent-on)" stroke-width="2.2" stroke-linecap="round" stroke-opacity="0.88"/>
  <path d="M8.7 26.2A13.6 13.6 0 0 1 22 9.9" stroke="var(--color-accent-on)" stroke-width="2.2" stroke-linecap="round" stroke-opacity="0.7"/>
  <path d="M25.8 10.5A13.6 13.6 0 0 1 35.3 26.2" stroke="var(--color-accent-on)" stroke-width="2.2" stroke-linecap="round" stroke-opacity="0.7"/>
  <path d="M11.2 10.4A17.0 17.0 0 0 1 32.8 10.4" stroke="var(--color-accent-on)" stroke-width="2.1" stroke-linecap="round" stroke-opacity="0.48"/>
</svg>
```

### Map Surface & Street Labels Guardrail
- **Light Mode default:** Warm desaturated base `#F2EFE8`, park tint `#E6EAE0`, Dâmbovița river `#DCE5EC`, roadways `#FFFFFF` with `#D6CFC2` casings, and muted-ink street/landmark labels (`#68635B`, `11px–12px` Plus Jakarta Sans).
- **Dark Mode:** Muted dark-slate base `#141820`, park tint `#1A221E`, Dâmbovița river `#16263A`, roadways `#202632` with `#2C313D` casings, and `#9CA3AF` street labels.
- **Map pins:** Teardrop pins carry no tiny text (`RsI`, `RsII`, `RsIV`) — they use sequential crimson-burgundy fills (`--rs1..--rs4`) with a crisp `5px` center dot (`#FFFFFF` on `RsI`–`RsIII`, `#3B0719` on `RsIV`), `✓` on the green consolidated pin, a `22px` hollow gray square for `U1–U3`, and a neutral stone-gray (`#78716C`) marker for `Neîncadrate`. Full class badges live in the sidebar list, building detail panel, and map legend. When a building is selected (`?view=detail`), its map pin scales up `~1.3×` with a `2px` inner separator ring (`#FAF8F4` light / `#111317` dark), a bold `2.5px` outer outline (`#18181B` light / `#FFFFFF` dark), and the highest `z-index`.
- **Guide section subtitles:** Uppercase phase titles (`ÎN TIMPUL CUTREMURULUI`, `DUPĂ CUTREMUR`, `ÎNAINTE DE CUTREMUR`) on `DS-p39-005` use `--color-btn-accent` (`#C9430F`, `≥ 4.5:1` contrast against `#FAF8F4` warm paper in Light Mode; `#FF6B2B` in Dark Mode).
- **DS-p39-005 bottom architectural skyline:** Full-width (`130px` tall) windowless stepped Bucharest roofline silhouette rendered strictly below all page/footer text (`margin-top: 28px`, flush bottom edge, zero text overlap) as a subtle translucent orange lens (`rgba(232, 83, 20, 0.11)` fill and `1.25px` top contour `rgba(232, 83, 20, 0.28)` in Light Mode; `rgba(255, 107, 43, 0.09)` fill and `1.25px` top contour `rgba(255, 107, 43, 0.22)` in Dark Mode), and hidden in `@media print` (`display: none !important`).
- Zero orange radial washes, ambient glows, or drop shadows on pins or grouping bubbles; crisp `2px` white/paper outlines around teardrop pins.

### Typography
Local bundled `.woff2` fonts in `docs/design/mocks/fonts/` (`bricolage-grotesque-700.woff2` and `@fontsource/plus-jakarta-sans` `latin` + `latin-ext` binaries `plus-jakarta-sans-{400,500,600,700}.woff2` + `-ext.woff2`) declared with `@font-face` (`font-display: swap`) for offline & headless screenshot support with full Romanian diacritics (`ă, â, î, ș, ț`) and standard `U+0020` space metrics:

| Token | Family | Weight | Strict Usage |
|---|---|---|---|
| `--font-display` | `"Bricolage Grotesque", system-ui, -apple-system, sans-serif` | `700` | **ONLY** in 3 places: (1) `Seismo` brand wordmark, (2) hero figure `2.799` on `DS-p39-005`, (3) numbered step numerals (`1.`–`4.`) in the Safety Guide |
| `--font-sans` | `"Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` | `400` / `500` / `600` / `700` | `400`/`500` for nav links, filter buttons, labels, inputs, table cells, and body copy; `600`/`700` strictly for headings and key figures (`font-variant-numeric: tabular-nums` on numbers) |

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
Approachable civic corner scale (`10px` uniform interactive controls, `12px–14px` floating map overlays & modal) + `1px` borders; `9999px` strictly for small status badges and circular grouping bubbles:

| Token | Value | Use |
|---|---|---|
| `--radius-control` | `10px` | **Uniform** for all interactive controls: text inputs, `<select>` dropdowns, buttons, filter buttons, theme toggle, and **Seismo** SVG logo badge (`rx="10"`) |
| `--radius-lg` | `12px`–`14px` | Floating map overlays (`12px`: Vrancea status strip, risk legend) & centered alert modal (`14px`) |
| `--radius-pill` | `9999px` | **Strictly** small status badges (`RsI`, `RsII`, `Consolidată`) and circular map grouping bubbles |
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
