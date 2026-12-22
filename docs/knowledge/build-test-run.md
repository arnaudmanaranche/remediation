# Build, test, run

From the repo root.

## CLI (`packages/cli`)

- Build: `pnpm --filter './packages/cli' run build` (plain `tsc`, outputs `dist/`)
- Test: `pnpm --filter './packages/cli' run test` (vitest). Root alias: `pnpm test`.
- Watch tests: `pnpm --filter './packages/cli' run test:watch`
- Dead-code check: `pnpm knip` (config `knip.config.ts`)

Manual run after building:

```bash
node packages/cli/dist/index.js scan <path> --verbose
node packages/cli/dist/index.js analyze <path> --codemod [--no-dry-run]
```

## Overlay (`packages/overlay`)

Dev-only React overlay (`remediation-overlay`, private and unreleased) that shows design-token
drift in the running app. **Today** `<Remediation />` takes `tokens` as a prop, either a `TokenSet` or the `remediation.config.js` value-to-token-name map (`{ '#2563eb': 'colors.primary' }`, converted by `tokensFromConfig`, so config tokens can be passed as they are), scans the page's
computed styles against it, and lists what is off-token in a panel (nothing renders in production
builds); it is not yet fed by `remediation live --serve`. ESM via plain `tsc` (`module: NodeNext`, `jsx: react-jsx`), React ≥18
as a peer dependency; meant for bundlers (Vite/Next), and the built output also loads in
Node ESM.

**See it by eye:** `pnpm --filter remediation-overlay run build && pnpm --filter overlay-demo run dev`
(`fixtures/overlay-demo`, a throwaway Vite + React 19 app with deliberately off-token styles).
v0 takes tokens as a prop and scans computed styles; it is not yet fed by `live --serve`.
The UI follows Apple's HIG (macOS panel): system font 13px, light/dark via `appearance`
(`auto` follows `prefers-color-scheme`), opaque under Increase Contrast / Reduce Transparency,
no motion under Reduce Motion, >=24px controls, keyboard + `aria` support. Styles live in
`packages/overlay/src/styles.ts` (scoped under `.rem-root`; the reset uses `:where()` so classes win).
Quiet by design (Operate-mode tool): colour appears only where something is wrong (a status dot, swatches, and amber on the active item).
Elements with identical drift are one **finding** (`groupDrifts` in `scan.ts`: same property, value and
nearest token): one panel row ("Card ×5 · 5 elements", members expandable), one shared number on every
member, one fix prompt, and the hover preview applies to all members. Numbers live in two layers under the panel: a document-anchored one (scrolls natively) and a viewport-fixed one for `fixed`/`sticky` elements (`pinnedFlags`). A finding on many elements numbers the first and shows quiet dots on the rest until active; numbers are kept inside the page (document layer) or window (viewport layer) on all four sides (`clampBadge`), and skipped for elements fully covered by something else (`occludedFlags`: modal backdrop, open menu): the centre then a 3×3 grid of their on-screen part must all be covered, and the covers' rectangles must add up to that whole part, so a sliver between probes still counts as visible. The demo's default page is a realistic dashboard (`?page=basics` for the small playground). Each flagged element gets a small number on the page (`badges.ts` nudges overlapping ones apart),
matching its panel row. Document-bound ones sit in the `absolute` layer portalled into `<body>` (so the browser scrolls it with the
page and they do not trail it while scrolling); `fixed`/`sticky` ones sit in the viewport-fixed layer, except a `fixed` element whose containing block is a transformed, filtered, paint-contained (etc.: `translate`/`rotate`/`scale`, `will-change`, `container-type`) ancestor: it scrolls with that ancestor, so it goes in the document layer, unless that ancestor is itself inside a fixed/sticky element, in which case it is pinned like its ancestor. Positions are measured relative to the layer's own origin, and the scroll handler
only corrects numbers inside nested scroll boxes). Numbers are re-measured whenever the page is rescanned (even with the same findings, so content inserted above them or a modal opening is picked up, within the 250ms debounce) and when `<body>`/`<html>` change size (`ResizeObserver`); a rescan is triggered by DOM changes, by `style`/`class`/theme-like attributes, by `<head>` stylesheet edits (dev-server CSS swaps) and by a system light/dark switch. Not observed: changes made only through the CSSOM (`sheet.disabled = true`, `insertRule`/`deleteRule`) leave no DOM mutation to see, so findings stay stale until the next DOM change or resize. A sticky/fixed element entirely outside the window gets no number. Known gaps in what counts as visible: `content-visibility: hidden`, `clip-path` and masks are not honoured (an element clipped away only that way still gets a number), and a transformed or zoomed `<body>`/`<html>` shifts the layer's coordinates (translation is undone, scale is not). Numbers are drawn only for the visible part of an element (`clip.ts` intersects it with every
clipping ancestor, honouring fixed/absolute containing blocks), so items scrolled out of a list get none. Scroll handlers
commit with `flushSync` inside the animation frame, so numbers in a nested scroll box update before that frame
paints (a plain `setState` rendered after the paint, one frame late). Hovering/focusing either turns both amber and outlines only that element
(2px off, copying its corner radii). Row actions reveal on hover/focus. Hovering a row, or keyboard focus on its controls, **previews** every suggested
token on the real element; hovering one line previews just that one (lines are not focusable, so
keyboard users preview the whole row). The preview is inline `!important`; afterwards the `style`
attribute is restored (`preview-style.ts`: the original, plus any inline change the app made while
previewing). Hover and focus each hold the preview, so it stays until both end. Rescans are paused
while previewing. Demo: `?appearance=dark|light`.

- Build: `pnpm --filter './packages/overlay' run build`
- Test: `pnpm --filter './packages/overlay' run test` (vitest + jsdom)
- Root `pnpm build` / `pnpm test` run both the CLI and the overlay.

## Fixtures

`fixtures/bad-ds/` is a deliberately messy component set for reproducing
extractor/codemod behavior (e.g. `fixtures/bad-ds/src/components/Card.tsx`).

## Website (`packages/website`)

- Dev: `pnpm --filter './packages/website' run dev` (vite)
- Build: `pnpm --filter './packages/website' run build` (`tsc -b && vite build`)
- OG image: `pnpm --filter './packages/website' run og`
