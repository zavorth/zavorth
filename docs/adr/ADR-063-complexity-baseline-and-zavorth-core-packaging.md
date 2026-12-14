# ADR-063 — Complexity Baseline Reconciliation & `@zavorth/core` Dual Packaging

- **Status**: Accepted
- **Date**: 2026-12-14
- **Authors**: Zavorth Core Architecture (Phase 0A)

## Context

1. **Complexity Baseline vs Test Ratchet Conflict**: `scripts/check-complexity-baseline.mjs` (ADR-003) previously enforced a monotonically decreasing ceiling on `testFiles` (`4108` in `config/complexity-baseline.json`), while `scripts/ddd-boundary-check.mjs` (`test-ratchet-baseline.json`) forbids shrinking test coverage. On `HEAD = 28240f6c0`, `tests/` contains `4154` files, causing `npm run gate` (`verify:arch`) to fail mechanically on every run and penalizing legitimate test additions.
2. **`@zavorth/core` Resolution Collision & Published Tarball (`npm pack`)**: Root `tsconfig.base.json` (`NodeNext`, CJS) and `scripts/register-zavorth-paths.cjs` mapped `@zavorth/core/*` to `src/core/*` (6 legacy transaction connectors), whereas `apps/zavorth-desktop`, `packages/zavorth-ui`, and `jest.config.js` mapped `@zavorth/core` to `packages/zavorth-core/src`. Furthermore, `packages/zavorth-core` declared `"type": "module"` without a build step and was omitted from root `package.json` `files[]` alongside `scripts/register-zavorth-paths.cjs`.
3. **ESM Typeless Warning in `dist/packages/code/shared/`**: Compiling `src/domain/modes/index.ts` emits ESM `.js` files under `dist/packages/code/shared/` without a sibling `package.json` declaring `"type": "module"`.

## Alternatives Considered

1. **Bump `testFiles` ceiling manually on every PR (ADR-057 pattern)**: Rejected because it creates recurring CI noise without measuring production complexity.
2. **Move `packages/code/shared/src/modes/` into `src/domain/modes/`**: Rejected because `package.json` `files[]` excludes `src/`, which would break `npm pack` and `packages/code` standalone TUI distribution.
3. **Keep `@zavorth/core` ESM-only**: Rejected because root `dist/` runs as CommonJS on Node >= 20 (`ERR_REQUIRE_ESM` / `TS1479`).

## Decision

1. Remove `testFiles` from the monotonically decreasing ceiling in `config/complexity-baseline.json` while retaining informative reporting in `scripts/check-complexity-baseline.mjs`. All production complexity metrics (`declaredWithoutBody`, `anyDisables`, `compositionAnyDisables`, `activeGates`, `contractVersions`, `staticGetInstances`, `buildScripts`) remain strictly monotonic.
2. Give `packages/zavorth-core` a zero-dependency dual CJS+ESM build (`dist/*.cjs`, `dist/*.mjs`, `dist/*.d.ts`) via `packages/zavorth-core/scripts/build.mjs`, re-map `src/core/*` to `@zavorth/connectors-core/*`, point `@zavorth/core` consistently to `packages/zavorth-core`, include `packages/zavorth-core/package.json`, `packages/zavorth-core/dist/**`, and `scripts/register-zavorth-paths.cjs` in root `package.json` `files[]`, and verify `require('@zavorth/core')` in `scripts/smoke-code-packaging.mjs`.
3. Keep shared mode specs in `packages/code/shared/src/modes/` and emit `dist/packages/code/shared/package.json` (`{ "type": "module" }`) during `runtime:build`.

## Consequences

- **Positive**: `npm run gate` is unblocked without weakening production-complexity ratchets; `@zavorth/core` works identically across Node 20 CJS, ESM, Vite, Vitest, Jest, `dist-standalone`, and `npm pack`; zero `[MODULE_TYPELESS_PACKAGE_JSON]` warnings.
- **Negative**: `runtime:build` runs the fast `packages/zavorth-core` build step before `tsc -p tsconfig.core.json` (~1–2s overhead).
- **Reversal Cost**: Low — self-contained in `packages/zavorth-core/scripts/build.mjs`, `config/complexity-baseline.json`, and alias configs.
