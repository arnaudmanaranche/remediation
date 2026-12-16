# remediation

[![version](https://img.shields.io/npm/v/remediation?style=flat&colorA=000000&colorB=000000)](https://npmjs.com/package/remediation)
[![downloads](https://img.shields.io/npm/dt/remediation.svg?style=flat&colorA=000000&colorB=000000)](https://npmjs.com/package/remediation)

CLI tool that scans React source code and detects design system inconsistencies, offering suggestions and automated fixes.

## Installation

```bash
npm install -g remediation
```

Or run directly with npx:

```bash
npx remediation scan
```

## Commands

### Init — Generate config

```bash
remediation init
```

Interactive wizard that creates a `remediation.config.js` in the current directory. Prompts for ignore patterns, rule severity overrides, and token mappings.

### Scan — Detect violations

```bash
remediation scan [path]
```

Returns exit code `1` if any `error`-severity violations are found (use `rules` config to promote rules to `error`).

| Flag | Description |
|------|-------------|
| `--verbose` | Show all violations in terminal |
| `--output <file>` | Write report to file |
| `--rule <pattern>` | Filter by rule name (e.g., `colors`, `drift`) |
| `--format json` | Output results as JSON (for CI/CD) |
| `--save-baseline` | Save current violations as baseline (see Baseline) |
| `--ignore-baseline` | Ignore baseline file even if it exists |

### Tokens — Token rules only

```bash
remediation tokens [path]
```

Shorthand for `scan --rule colors/,spacing/,typography/,radius/,shadows/`. Runs only the hardcoded-value rules, skipping structural rules like `drift` and `token-bypass`.

| Flag | Description |
|------|-------------|
| `--verbose` | Show all violations in terminal |
| `--output <file>` | Write report to file |
| `--format json` | Output results as JSON (for CI/CD) |
| `--save-baseline` | Save current violations as baseline |
| `--ignore-baseline` | Ignore baseline file even if it exists |

### Live — Watch drift in real time

```bash
remediation live [path]
```

Watches a directory and redraws the health score, a "since start" delta, the violations added/resolved by your last save, and the top offending files as you edit. Uses the same rules and score formula as `scan`; the numbers match a cold `scan` once the global rules have refreshed (about a second after the last save — file-rule results are shown first, so the score can briefly lag). Needs a directory (not a single file). Requires recursive file watching: macOS and Windows, or Linux with Node ≥ 20 (older Linux Node can't start it). Non-TTY output (pipes, CI logs) falls back to plain log text: a short block (one score line, then one line per added/resolved violation) printed only when violations, the score, or a warning change — saves that leave violations untouched print nothing.

| Flag | Description |
|------|-------------|
| `--json` | Emit NDJSON events: `ready` (full violation list), `update` (`score`, `summary`, `added[]`, `resolved[]`), and `error` (`message`, or `warning` when `remediation.config.js` fails to reload — the previous config stays active). A fatal `error` (file watcher failure) is followed by exit code 1 |
| `--once` | Scan once, print, and exit — for CI. Exit code 1 per `--fail-on` |
| `--fail-on <severity>` | With `--once`: fail on `error` (default) or `warning` |
| `--serve` | (Not combinable with `--once`.) Also serve a **read-only local feed** for dev overlays and editor integrations: `GET /health`, `GET /state` (same shape as `ready`), `GET /events` (Server-Sent Events: `ready`, then `update`/`error`). Binds `127.0.0.1` only |
| `--port <port>` | With `--serve`: port to listen on (default `7421`; `0` picks a free one) |
| `--token <token>` | With `--serve`: fixed access token, min 12 chars (default: random per run) |
| `--no-project-rules` | Skip the global `drift`/`token-bypass` rules (faster, but scores differ from `scan`) |
| `--ignore-baseline` | Ignore baseline file even if it exists |

Violation `id`s are a JSON tuple of rule, relative file, message and the occurrence number of that message in the file. They survive line shifts, but if an earlier *identical* violation (same rule and message in the same file) is added or removed, later duplicates renumber — treat ids as stable only while duplicate ordering is unchanged.

**Consuming `/events`.** Events are named `ready`, `update` and `error`. An SSE event named `error` is delivered to the same listeners `EventSource` uses for connection failures (`onerror`), so a handler must check `event.data`: a server-sent `error` carries a JSON string (a config-reload warning is not a disconnect), while a dropped connection has no data.

**Feed security (`--serve`).** Requests need the token (`Authorization: Bearer <token>`, or `?token=` for `EventSource`), the `Host` header must be a loopback name (blocks DNS rebinding), and a present `Origin` must be `localhost`/`127.0.0.1`/`[::1]` — other websites are refused and get no CORS headers. There is no write endpoint. The token is printed in the terminal view; without a TTY (pipes, CI logs) as a plain `feed: <url>  token: <token>` line on stdout; and with `--json` as a `listening` JSON line on **stderr** (stdout stays a pure `ready`/`update`/`error` stream); anything that can read it can read your violation list and source paths, so don't share it.

File rules re-run per saved file; the global rules (`drift`, `token-bypass`) re-run about a second after the last change. Editing `remediation.config.js` reloads everything; if the new config fails to load, the previous one stays in effect and a warning is shown. Stop with Ctrl+C.

### Analyze — Design system analysis + codemod

```bash
remediation analyze [path]
```

| Flag | Description |
|------|-------------|
| `--codemod` | Preview token replacements (dry-run by default) |
| `--codemod --no-dry-run` | Apply token replacements to files |
| `--output <file>` | Generate `tokens.ts` file |
| `--min-confidence <level>` | Filter proposals by confidence (`high`, `medium`, `low`) |

### Design — Generate DESIGN.md for AI agents

```bash
remediation design [path]
```

Generates a `DESIGN.md` in your project root that documents your detected design
tokens (colors, spacing, typography). The file follows the
[`@google/design.md` format spec](https://github.com/google-labs-code/design.md):
a YAML frontmatter block with machine-readable design tokens plus markdown prose
sections (Overview, Colors, Typography, Layout, Elevation & Depth, Shapes) in the
spec's canonical order. Any AI coding agent (Claude Code, Copilot, v0, opencode,
…) can read it to stay on-brand — point your agent at the file so generated UI
matches your existing design system, and validate it with
`npx @google/design.md lint DESIGN.md`.

| Flag | Description |
|------|-------------|
| `--output <file>` | Output file path (default `DESIGN.md`) |
| `--min-confidence <level>` | Filter proposals by confidence (`high`, `medium`, `low`) |

### Primitives — Compile a constrained React API

```bash
remediation primitives [path]
```

The compiler step. Takes the tokens `analyze` detects and turns them into a
typed React primitives API — `Box` and `Text` components whose props only accept
token names. Because the props are keyed to your tokens, values outside the
design system are a **TypeScript error**:

```tsx
<Box padding="sm" gap="md" backgroundColor="primary">
  <Text color="primary" fontSize="body">hi</Text>
</Box>

// Type errors — not a Spacing, not a ColorName:
<Box padding="17px" backgroundColor="#f5f5f5" />
```

Generated output:
- `tokens.ts` — the token records the primitives resolve against.
- `primitives.tsx` — `Box`, `Text`, and the `ColorName` / `Spacing` /
  `FontSizeName` / `FontWeightName` union types (typography is split so a
  `fontSize` prop can only take size names, a `fontWeight` prop only weight
  names). Only the token groups present in your codebase are emitted.

Point your AI coding agent at the generated file: it can compose against the
constrained API, but it can't invent off-system values — the compiler enforces
the design system where a lint rule or review is too easy to leave to chance.

| Flag | Description |
|------|-------------|
| `--output <dir>` | Output directory (default `primitives/`) |
| `--min-confidence <level>` | Filter proposals by confidence (`high`, `medium`, `low`) |

When `tokensImport` is set in your config, the primitives import from that
module instead of writing a local `tokens.ts`.

### Components — Compile a token-constrained component library

```bash
remediation components [path]
```

Takes the tokens `analyze` detects plus the components found in your codebase
and compiles them into a typed component library whose props only accept token
names. Component-agnostic by design: every component it finds is re-emitted as
its own constrained component (no catalog), near-duplicates
are merged into one canonical component, detected style values become the
component's own props and defaults, and values that can't be mapped to a token are
kept as literal `LOOK` styles and reported.

```tsx
import { Button, Card } from './components';

<Button backgroundColor="primary" color="white" padding={["sm", "md_16"]}>
  Save
</Button>

// Type error — "17px" is not a Spacing token name:
<Button padding="17px" />
```

Generated output (in addition to `tokens.ts` / `primitives.tsx`):
- `components.tsx` — one export per component. Props are the component's own
  detected style slots typed as their token unions; anything off-system is a
  TypeScript error.

Point your AI coding agent at the generated file: it can only compose
components with on-system values, so the design system is enforced where lint
and review are too easy to skip.

| Flag | Description |
|------|-------------|
| `--output <dir>` | Output directory (default `components/`) |
| `--min-confidence <level>` | Filter proposals by confidence (`high`, `medium`, `low`) |

## Rules

### Token Rules

Detect hardcoded values that should be replaced with design tokens. Comments and import statements are excluded from analysis to avoid false positives.

| Rule | Description |
|------|-------------|
| `colors/hardcoded` | Detects hardcoded color values (hex, rgb, hsl), including inside shorthand values like `border: '1px solid #e4e4e7'` and CSS-in-JS tagged templates |
| `spacing/hardcoded` | Detects hardcoded spacing values (px, rem, em) |
| `typography/hardcoded` | Detects hardcoded font sizes and weights |
| `radius/hardcoded` | Detects hardcoded border-radius values |
| `shadows/hardcoded` | Detects hardcoded box-shadow values |

### Analysis Rules

| Rule | Description |
|------|-------------|
| `token-bypass` | Detects hardcoded values when a matching token already exists — requires tokens to be configured |
| `drift` | Detects components with similar names or identical JSX structure that should be merged |

## Pipeline

`remediation analyze` runs a full pipeline:

```
EXTRACTION → NORMALIZATION → CLUSTERING → DECISION → CODEMOD
```

1. **Extraction** — Scans codebase for all design values (colors, spacing, typography)
2. **Normalization** — Converts all values to canonical form (hex, px)
3. **Clustering** — Groups similar values using color distance algorithm
4. **Decision** — Proposes tokens with confidence levels (high, medium, low)
5. **Codemod** — Replaces hardcoded values with token references

## Example

### Scan output

```
⚡ ████████████████████████  2423/2423
⚡ Scanned 2423 files in 3.4s

Violations by rule:
  colors/hardcoded             237  ████████████████  45 files
  spacing/hardcoded            102  ██████░░░░░░░░░░  31 files
  token-bypass                  58  ███░░░░░░░░░░░░░  22 files
  typography/hardcoded          21  █░░░░░░░░░░░░░░░  14 files
  drift                          4  █░░░░░░░░░░░░░░░   3 files

Top affected files:
   31  src/components/Button.tsx
   18  src/pages/Dashboard.tsx
   14  src/components/Card.tsx
    9  src/components/Badge.tsx
    8  src/components/Text.tsx
  ... and 40 more files

  Run with --verbose to see all violations, --rule <name> to filter by rule.

┌─ Summary ─────────────────────────────┐
│  ✖  237 errors    ████████████████
│  ⚠  185 warnings  ████████████░░░░
│  ────────────────────────────────────
│  422 total violations
│   45 files affected
└────────────────────────────────────────┘

┌─ Health Score ─────────────────────────┐
│  ██████░░░░░░░░░░░░░░░░░░░░░░░░  18/100
│  Critical
│
│  █████████████░░░░░░░░░░░░░░░░░  41/100
│  Potential after fixes
└────────────────────────────────────────┘
```

Health score: **100 = clean codebase, 0 = critical**. Labels: Excellent / Good / Needs work / Poor / Critical.

### Analyze output

```
⚡ Analyzing design system...
⚡ Analysis complete in 1.2s

┌─ Extraction ──────────────────────────┐
│  284 design values found
│  color        189
│  spacing       71
│  typography    24
└────────────────────────────────────────┘

┌─ Color Clusters ──────────────────────┐
│  #2563eb 5x (5 files)
│  #dc2626 3x (3 files)
│  #ffffff 4x (4 files)
│  #27272a 3x (3 files)
│  ... and 8 more
└────────────────────────────────────────┘

┌─ Spacing Clusters ────────────────────┐
│  8px      9x (6 files)
│  16px     5x (5 files)
│  24px     2x (2 files)
└────────────────────────────────────────┘

┌─ Token Proposals ─────────────────────┐
│  16 tokens proposed
│  ● 4 high confidence
│  ● 12 medium confidence
│
│  Top proposals:
│    ● blue = #2563eb (5x)
│    ● sm = 8px (9x)
│    ● md = 16px (5x)
│    ● red = #dc2626 (3x)
│    ● white = #ffffff (4x)
│    ... and 11 more
└────────────────────────────────────────┘
```

### Codemod preview

```bash
remediation analyze [path] --codemod
```

```
Codemod Preview
════════════════════════════════════════════════════════════

📄 src/components/Button.tsx
────────────────────────────────────────────────────────────
  L14:26  '#2563eb' → colors.blue
  L16:23  16px → spacing.md
  L16:19  8px → spacing.sm
  L15:16  '#ffffff' → colors.white

📄 src/components/Card.tsx
────────────────────────────────────────────────────────────
  L8:18   1px → spacing.xs
  L11:24  16px → spacing.md
  L9:24   8px → spacing.sm
  L7:26   '#ffffff' → colors.white
  L15:27  '#27272a' → colors.black

════════════════════════════════════════════════════════════
Total: 57 changes in 7 files

DRY RUN — no changes applied
Run with --codemod --no-dry-run to apply changes
```

## Configuration

Run `remediation init` to generate the config interactively, or create `remediation.config.js` manually in your project root:

```js
module.exports = {
  // Ignore files/patterns
  ignore: ['*.test.tsx', '*.stories.tsx'],

  // Rule severity: 'error' | 'warning' | 'info' | 'off'
  // 'error' violations cause exit code 1 (blocks CI)
  rules: {
    'colors/hardcoded': 'error',
    'drift': 'warning',
    'token-bypass': 'off',
  },

  // Token mappings for the token-bypass rule
  // Maps hardcoded values to their token name in your design system
  tokens: {
    '#1976D2': 'colors.primary',
    '#D32F2F': 'colors.danger',
  },

  // Module the codemod imports token references from.
  // When set, `analyze --codemod --no-dry-run` injects the needed import
  // into every file it edits. When omitted, the codemod still applies the
  // replacements but lists the imports you need to add by hand.
  tokensImport: '@/design/tokens',
};
```

The `tokens` map powers the `token-bypass` rule: when a hardcoded value matches a key, the rule flags it and suggests the token name as a replacement. The codemod reuses these mappings, so `#1976D2` is rewritten to `colors.primary` (your name) rather than an auto-generated one. Bare numeric or keyword font weights are also accepted as keys (e.g. `'600': 'typography.semibold'`).

### Codemod behavior

`analyze --codemod` rewrites hardcoded values to token references by editing the source in place (it never regenerates or reformats your files):

- **Whole-value literals** become bare references: `'#1976D2'` → `colors.primary`.
- **Compound and shorthand values** become template literals, preserving the surrounding text: `'8px 16px'` → `` `${spacing.sm} ${spacing.md}` ``, `'0 2px 4px #000000'` → `` `0 2px 4px ${colors.black}` ``, `'1px solid #e4e4e7'` → `` `1px solid ${colors.gray200}` ``. Shorthand props (`border`, `background`, `outline`) are recognized.
- **CSS-in-JS tagged templates** (`styled.div\`...\``, `css\`...\``) are rewritten in place — matched values become `${...}` interpolations and existing interpolations are left untouched.
- **Typography** is handled too, including numeric weights: `fontSize: '14px'` → `typography.sm`, `fontWeight: 600` → `typography.semibold`.
- **Imports** for the token roots used (`colors`, `spacing`, `typography`, …) are injected from `tokensImport` when configured.

Auto-generated token names encode their value when two clusters would collide on the same scale name (`spacing.md_16` / `spacing.md_15`, `colors.blue_2563eb`), so names stay readable and stable across runs; non-colliding clusters keep clean scale names (`sm`, `md`, `blue`).

Preview with `--codemod`; write changes with `--codemod --no-dry-run`.

### Default Ignore Patterns

These directories are ignored by default:
`node_modules`, `dist`, `build`, `.next`, `.nuxt`, `out`, `coverage`, `.cache`, `.parcel-cache`, `.webpack`, `.turbo`, `.vercel`, `.netlify`, `tmp`, `temp`

## Baseline

The baseline lets you adopt remediation on a large existing codebase without being blocked by legacy violations — only new violations are reported.

```bash
# Save current state (run once, commit the baseline file)
remediation scan --save-baseline

# Future scans only report violations introduced since the baseline
remediation scan

# Ignore baseline for a full audit
remediation scan --ignore-baseline
```

The baseline is saved to `.remediation-baseline.json`. Commit it alongside your code so CI and teammates share the same starting point.

## AI Agents

Use this skill when you want an AI coding agent (Claude Code, opencode, Cursor, …) to find or fix design-system drift for you — it encodes the safe workflow: scan first, configure token names, preview the codemod, apply, and verify the diff.

Install across 75+ agents via the skills CLI:

```bash
npx skills add arnaudmanaranche/remediation
```

Or as a Claude Code plugin:

```
/plugin marketplace add arnaudmanaranche/remediation
/plugin install remediation@remediation
```

The skill lives at [`.claude/skills/remediation/SKILL.md`](.claude/skills/remediation/SKILL.md) and activates automatically on drift/tokenization requests.

## CI Usage

```yaml
- name: Scan design system
  run: npx remediation scan --format json --output report.json
```

With `error`-severity rules configured, the command exits with code `1` on violations — blocking the pipeline. Use `--save-baseline` on first adoption to avoid failing on pre-existing violations.

## Telemetry

`scan`, `tokens`, `analyze`, `design`, `primitives`, and `components` send anonymous usage data (command name, duration, violation counts, CLI/Node/OS version) via OpenTelemetry — never file paths, code, or identifiers. By default this is exported to the maintainer's Axiom project. If you've forked this CLI or run a private build, point it at your own backend with `OTEL_EXPORTER_OTLP_ENDPOINT` (or `REMEDIATION_OTEL_ENDPOINT`) and `OTEL_EXPORTER_OTLP_HEADERS` — these always override the built-in default. See [docs/knowledge/telemetry.md](docs/knowledge/telemetry.md).

Disable telemetry with:

```bash
remediation scan --no-telemetry
# or
REMEDIATION_TELEMETRY=0 remediation scan
# or, respected automatically:
DO_NOT_TRACK=1 remediation scan
```

See [docs/knowledge/telemetry.md](docs/knowledge/telemetry.md) for what's collected and the implementation.

## License

MIT
