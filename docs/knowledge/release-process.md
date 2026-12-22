# Release process

`packages/cli` (npm `remediation`) is the released package. `packages/overlay` (npm
`remediation-overlay`) is **not released yet**: it is `private: true`.
Both are release-please components with their own release PR
(`separate-pull-requests: true`). The website is not published to a registry.

**Caveat:** release-please does not honor `private`, so a `feat(overlay)` / `fix(overlay)`
commit still opens an overlay release PR. `publish.yml` skips a private overlay with a
warning, but remove `private` in the PR that makes the overlay publishable (and extend
`NPM_TOKEN`, below) before merging its release PR.

**Pre-1.0 versioning:** the overlay is at `0.0.0` and the config sets `bump-minor-pre-major`
(release-please has no `pre-major` option), so a `feat` bumps `0.x` to the next minor and a
breaking change stays below 1.0. With no release tag yet, release-please starts a package at
`1.0.0` whatever the manifest says, so the overlay sets `initial-version: 0.1.0` (remove it after the
first release).

Tags are `<package>-v<version>` (`remediation-v1.3.0`, `remediation-overlay-v0.1.0`).
`publish.yml` picks the package to publish from the release tag; `workflow_dispatch`
publishes the CLI. `NPM_TOKEN` must be allowed to publish **each** package name — a
token scoped to `remediation` alone gets a misleading `404` on `remediation-overlay`.

- **release-please** manages versioning + CHANGELOG from Conventional Commits:
  `.github/workflows/release-please.yml`, `release-please-config.json`,
  `.release-please-manifest.json` (holds the current version). The config sets
  `bump-minor-pre-major: true` on each package, so below 1.0 a breaking commit
  (`feat!:` / BREAKING CHANGE) bumps the minor, not the major. The CLI is already past 1.0, so
  this only matters for the overlay. To cut a deliberate 1.0.0, put `Release-As: 1.0.0` in a commit
  message. (`pre-major` is not a release-please option and does nothing.)
- **`.github/workflows/publish.yml`** publishes to npm on release (per package, by tag).
- Changelog sections: `feat` → Features, `fix` → Bug Fixes, `perf` → Performance.
  `refactor` and `chore` are hidden.

## Rules

- Use **Conventional Commit** prefixes, scoped where useful:
  `feat(cli):`, `fix(cli):`, `perf:`, `refactor:`, `chore(website):`, `docs:`.
- **Do not** hand-bump versions or hand-edit `CHANGELOG.md` — release-please owns those.
- **Always squash-merge PRs** (enforced at the repo level: merge/rebase commits
  are disabled). Merge commits whose subject carries a Conventional Commit
  prefix cause release-please to emit the same change **twice** — once from the
  merge commit, once from the feature commit — because it cannot tell them
  apart (googleapis/release-please#2476). Keep the Conventional Commit prefix on
  the commit/PR, and let the squash collapse the branch into one commit on main.
