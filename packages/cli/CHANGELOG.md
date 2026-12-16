# Changelog

## [1.3.0](https://github.com/arnaudmanaranche/remediation/compare/remediation-v1.2.0...remediation-v1.3.0) (2026-12-16)


### Features

* **cli:** add live --serve, a read-only local feed for dev overlays ([#23](https://github.com/arnaudmanaranche/remediation/issues/23)) ([49e1841](https://github.com/arnaudmanaranche/remediation/commit/49e1841e8d4aa2644f8d626c7e074d858b14287d))

## [1.2.0](https://github.com/arnaudmanaranche/remediation/compare/remediation-v1.1.0...remediation-v1.2.0) (2026-12-16)


### Features

* **cli:** add live command to watch design-token drift in real time ([#21](https://github.com/arnaudmanaranche/remediation/issues/21)) ([4ab0973](https://github.com/arnaudmanaranche/remediation/commit/4ab0973cb765a6af4b8e2eaa6bca2c794acfd1c4))

## [1.1.0](https://github.com/arnaudmanaranche/remediation/compare/remediation-v1.0.0...remediation-v1.1.0) (2026-09-22)


### Features

* **cli:** component-agnostic components command (token-constrained library from detected components) ([#19](https://github.com/arnaudmanaranche/remediation/issues/19)) ([a87369d](https://github.com/arnaudmanaranche/remediation/commit/a87369def4fcca0fffa01d1e5db05ee07c0170ec))

## [1.0.0](https://github.com/arnaudmanaranche/remediation/compare/remediation-v0.18.0...remediation-v1.0.0) (2026-09-22)


### ⚠ BREAKING CHANGES

* **cli:** compile detected tokens into a constrained primitives API ([#16](https://github.com/arnaudmanaranche/remediation/issues/16))

### Features

* **cli:** compile detected tokens into a constrained primitives API ([#16](https://github.com/arnaudmanaranche/remediation/issues/16)) ([c63d915](https://github.com/arnaudmanaranche/remediation/commit/c63d915b720d99437e393c29892e990ecb569616))

## [0.18.0](https://github.com/arnaudmanaranche/remediation/compare/remediation-v0.17.0...remediation-v0.18.0) (2026-09-01)


### Features

* **cli:** generate DESIGN.md for AI agents ([#14](https://github.com/arnaudmanaranche/remediation/issues/14)) ([8faaba3](https://github.com/arnaudmanaranche/remediation/commit/8faaba39062d4b87f166c2fc91088bbb57d07680))

## [0.17.0](https://github.com/arnaudmanaranche/remediation/compare/remediation-v0.16.1...remediation-v0.17.0) (2026-08-31)


### Features

* **cli:** add flex shorthand to spacing prop classification ([e798d61](https://github.com/arnaudmanaranche/remediation/commit/e798d61202a9954aa1b156236bdce1819c85879d))

## [0.16.1](https://github.com/arnaudmanaranche/remediation/compare/remediation-v0.16.0...remediation-v0.16.1) (2026-08-24)


### Bug Fixes

* **cli:** never rewrite translucent rgba()/hsla() values to opaque tokens ([c4cb10b](https://github.com/arnaudmanaranche/remediation/commit/c4cb10bb20909c09e5ceadee831337456462c7d2))
* **cli:** preserve translucent colors in the codemod + package README ([44799b9](https://github.com/arnaudmanaranche/remediation/commit/44799b918a077eb7d11f75071d604e8ea23f3ac4))

## [0.16.0](https://github.com/arnaudmanaranche/remediation/compare/remediation-v0.15.0...remediation-v0.16.0) (2026-08-21)


### Features

* **cli:** close out pipeline limitations — AST-backed analyze, template codemod, shorthand props, readable auto names ([21b0e52](https://github.com/arnaudmanaranche/remediation/commit/21b0e529a35143187130e06a8464d97b06a92065))

## [0.15.0](https://github.com/arnaudmanaranche/remediation/compare/remediation-v0.14.0...remediation-v0.15.0) (2026-07-04)


### Features

* **cli:** add OpenTelemetry usage telemetry with opt-out consent ([ba1fdef](https://github.com/arnaudmanaranche/remediation/commit/ba1fdefa18f869181f747df6b44a6cd8ff66c0e3))

## [0.14.0](https://github.com/arnaudmanaranche/remediation/compare/remediation-v0.13.0...remediation-v0.14.0) (2026-07-02)


### Features

* **cli:** AST-based codemod with template literals and import injection ([893d1a1](https://github.com/arnaudmanaranche/remediation/commit/893d1a1aa82237d7463a73e729a8560922afc220))
* **cli:** cluster and codemod typography tokens (fontSize, fontWeight) ([514d650](https://github.com/arnaudmanaranche/remediation/commit/514d650ed51ae9999f918bfed7c66d63087561f0))


### Bug Fixes

* **cli:** make codemod --no-dry-run apply changes and respect config tokens ([3c7fe74](https://github.com/arnaudmanaranche/remediation/commit/3c7fe746c5424541ab35bb20ee26b83c8b3e8454))

## [0.13.0](https://github.com/arnaudmanaranche/remediation/compare/remediation-v0.12.2...remediation-v0.13.0) (2026-06-29)


### Features

* add baseline support to suppress existing violations in CI ([153da70](https://github.com/arnaudmanaranche/remediation/commit/153da7012dd97faeb80a4a45ebb17aa7ac35b86a))
* add remediation init command to generate config interactively ([98ac164](https://github.com/arnaudmanaranche/remediation/commit/98ac164977f9095da9dfcf611dde3eddc25d51a0))
* parse CSS/SCSS files via postcss instead of regex fallback ([1c70f9e](https://github.com/arnaudmanaranche/remediation/commit/1c70f9ec93d1e3c2711f3634166dea638a481f29))


### Bug Fixes

* exclude token definition files from token-bypass rule scan ([9051dc1](https://github.com/arnaudmanaranche/remediation/commit/9051dc174c38d93f6994c17f517ad7461f1a598d))
* exit with code 1 when scan finds error-severity violations ([a0b6877](https://github.com/arnaudmanaranche/remediation/commit/a0b68777ba1899993d1e621c96cb09129c317a38))

## [0.12.2](https://github.com/arnaudmanaranche/remediation/compare/remediation-v0.12.1...remediation-v0.12.2) (2026-06-26)


### Bug Fixes

* remove defunct --dry-run flag from scan command ([1e558a4](https://github.com/arnaudmanaranche/remediation/commit/1e558a4608c6c0b7b2dc7a00fb87893a79fb6dac))

## [0.12.1](https://github.com/arnaudmanaranche/remediation/compare/remediation-v0.12.0...remediation-v0.12.1) (2026-06-26)


### Bug Fixes

* show files affected count in verbose summary ([d7d1cc3](https://github.com/arnaudmanaranche/remediation/commit/d7d1cc3f7f54b00feed52e1e34c45b07352c4b63))

## [0.12.0](https://github.com/arnaudmanaranche/remediation/compare/remediation-v0.11.0...remediation-v0.12.0) (2026-06-26)


### Features

* group default output by rule with top affected files ([1744a08](https://github.com/arnaudmanaranche/remediation/commit/1744a08b511260c248d901cec43398df2af153bd))


### Bug Fixes

* replace scrolling file counter with single-line progress bar ([57180fa](https://github.com/arnaudmanaranche/remediation/commit/57180fa93aead22527ce0661b9f0538d541da5e7))

## [0.11.0](https://github.com/arnaudmanaranche/remediation/compare/remediation-v0.10.1...remediation-v0.11.0) (2026-06-26)


### Features

* add --verbose and --output flags for v0.7 ([e63d8ca](https://github.com/arnaudmanaranche/remediation/commit/e63d8ca8dbaa5dcca9c9ad272355c88158e7a85d))
* add codemod to pipeline ([2628ba0](https://github.com/arnaudmanaranche/remediation/commit/2628ba04affe27d6e41d8ff9f850aadf3c83651d))
* add components/variant-split rule for v0.2 ([0e96ce7](https://github.com/arnaudmanaranche/remediation/commit/0e96ce769ef2a0c4401fbc9a397c13d17925f1fc))
* add config file support for v0.3 ([b627b76](https://github.com/arnaudmanaranche/remediation/commit/b627b769a87aecc0fc60d76df1d8a8e64fa2162f))
* add design system analysis pipeline ([831e8e2](https://github.com/arnaudmanaranche/remediation/commit/831e8e2ff63c9b8357086732d0037adde406efc6))
* add radius and shadows token rules for v0.5 ([fe0a720](https://github.com/arnaudmanaranche/remediation/commit/fe0a7201ed3f29722de7abd0eb6ee77209979e77))
* add scan progress indicator for v0.6 ([98e4c47](https://github.com/arnaudmanaranche/remediation/commit/98e4c4723bb9d160d494c6a8a4893dcf3b2ee4f8))
* improve terminal output for v0.4 ([8cd0d24](https://github.com/arnaudmanaranche/remediation/commit/8cd0d241d2ae8690c4a1299d573e41220ce34664))
* rebuild MVP with token-bypass and drift detection ([8564452](https://github.com/arnaudmanaranche/remediation/commit/8564452999d4fa068cf8beb09a42f661d762815b))
* remediation v0.1.2 — CLI tool for design system inconsistencies ([a62dcdf](https://github.com/arnaudmanaranche/remediation/commit/a62dcdf3a3119f4c33699ab22f93de89e149d8f0))
* replace regex scanning with AST-based style value extraction ([ef8eb76](https://github.com/arnaudmanaranche/remediation/commit/ef8eb765c9f50209cb7e9c44a84d6298181e480e))


### Bug Fixes

* add default ignore patterns for build output directories ([122e697](https://github.com/arnaudmanaranche/remediation/commit/122e6973df48ace486d9a1e0f43428d2aedc86bb))
* clarify tokens command description and filter logic ([61cacfd](https://github.com/arnaudmanaranche/remediation/commit/61cacfdfae03e4641bfeed9d0578a4c5fe6c9971))
* filter comments and imports to reduce false positives ([1f27879](https://github.com/arnaudmanaranche/remediation/commit/1f2787956c210f84fb1d5ccf7f7814dc8533be29))
* improve drift detection with Jaccard name similarity and JSX structure hash ([265d514](https://github.com/arnaudmanaranche/remediation/commit/265d5141cade5a01f6a1a467a57bb467deecdf68))
* improve DX with relative paths, safe defaults, and better scoring ([a4292ba](https://github.com/arnaudmanaranche/remediation/commit/a4292ba0871968df3271bf66512b8f6aacd89890))
* invert health score to 100=clean, 0=critical ([661cefe](https://github.com/arnaudmanaranche/remediation/commit/661cefe1d5acb635726a2aa7aa5b2f6b95a188b9))
* read CLI version from package.json instead of hardcoding it ([456afee](https://github.com/arnaudmanaranche/remediation/commit/456afeefd8b73d04c6e418e6d56d2c9980a49162))
