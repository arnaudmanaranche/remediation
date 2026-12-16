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

Planned dev-only React overlay (`remediation-overlay`) that will show design-token
drift in the running app, fed by `remediation live --serve`. **Today it is a scaffold:**
`<Remediation />` only renders a hidden marker outside production builds and does not
consume the feed yet. ESM via plain `tsc` (`module: NodeNext`, `jsx: react-jsx`), React ≥18
as a peer dependency; meant for bundlers (Vite/Next), and the built output also loads in
Node ESM.

**See it by eye:** `pnpm --filter remediation-overlay run build && pnpm --filter overlay-demo run dev`
(`fixtures/overlay-demo`, a throwaway Vite + React 19 app with deliberately off-token styles).
v0 takes tokens as a prop and scans computed styles; it is not yet fed by `live --serve`.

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
