# Release process

Two packages are released, each as its own release-please component with its own
release PR (`separate-pull-requests: true`): `packages/cli` (npm `remediation`) and
`packages/overlay` (npm `remediation-overlay`; **currently `private: true`** while it is
a scaffold — remove that flag in the PR that makes it publishable). The website is not
published to a registry.

Tags are `<package>-v<version>` (`remediation-v1.3.0`, `remediation-overlay-v0.1.0`).
`publish.yml` picks the package to publish from the release tag; `workflow_dispatch`
publishes the CLI. `NPM_TOKEN` must be allowed to publish **each** package name — a
token scoped to `remediation` alone gets a misleading `404` on `remediation-overlay`.

- **release-please** manages versioning + CHANGELOG from Conventional Commits:
  `.github/workflows/release-please.yml`, `release-please-config.json`,
  `.release-please-manifest.json` (holds the current version). The config sets
  `pre-major: true`, so the first breaking commit (`feat!:` / BREAKING CHANGE)
  after a 0.x release bumps straight to **1.0.0** instead of 0.19.0. Preserve
  this flag — removing it silently reverts to 0.x bumps forever.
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
