# ADR-056 — TypeScript project references: base/core/check-core split

- Status: Accepted
- Date: 2026-12-10
- Authors: OpenCode (Muse Ember), operator-approved scope (Wave 1)

## Context

The root `tsconfig.json` was a single strict program over `src/**` with ad-hoc
excludes (ai-gateway, web-app, apps), several satellite configs extending it
with divergent overrides, and check scripts that re-ran the full program at
8192 MB heap. There was no incremental build graph: every check paid the
whole monolith.

## Alternatives considered

1. Keep the monolith and only tune heap/incremental flags.
   Rejected: does not isolate the ai-gateway surface, keeps one 7,000+ file
   program as the unit of change, and leaves satellite configs extending a
   moving root.
2. Convert every project (all packages, apps, tests) to composite emit
   projects immediately.
   Rejected for this slice: check-only projects (`noEmit`, e.g. zavorth-core,
   zavorth-ui, tests) cannot be build references without emit conversion,
   which would destabilize their own toolchains (vite/bundler packages, the
   packages/code ratchet). The ledger requires incremental per-package
   slices with a `tsc -b` timing gate per slice.
3. Split by shared layers first: one `tsconfig.base.json` (compilerOptions +
   paths), one composite emit project for the core runtime
   (`tsconfig.core.json`, output layout preserved), one incremental noEmit
   twin (`tsconfig.check-core.json`) with identical include/exclude, and the
   root file becomes a solution referencing the emit graph (core +
   plugin-sdk). Check-only projects keep standalone configs repointed at the
   base/check twin. Chosen.

## Decision

- `tsconfig.base.json`: shared compilerOptions and path aliases, moved
  verbatim from the old root config.
- `tsconfig.core.json`: composite emit project (src + devtools, same
  excludes as before, `dist/` layout preserved via rootDir `.`).
- `tsconfig.check-core.json`: noEmit twin of core with identical
  include/exclude and an incremental tsbuildinfo cache — this is what
  `typecheck`/`runtime:check` run.
- Root `tsconfig.json`: solution file (`files: []`) referencing the emit
  graph (`tsconfig.core.json`, `packages/plugin-sdk` — gained
  `composite: true`). It carries minimal `compilerOptions` solely so ts-jest
  (which reads the root config) keeps `esModuleInterop` semantics.
  `runtime:build` builds the core project; `typecheck:build` builds the
  whole solution.
- Satellite configs repoint: emit satellites (ops, scripts, node-mesh) extend
  the base; check satellites (webapp, ai-gateway check, tests, twilio)
  extend check-core. The ai-gateway keeps its own strict:false Next.js
  config untouched — full strictness there is the separate C3 decision.
- A Jest graph test (`tests/scripts/tsconfig-project-references.test.ts`)
  pins the structure so regressions fail in the normal test run.

## Consequences

Positive: incremental checks reuse `.tsbuildinfo`; the emit graph can grow
slice by slice (next: packages with emit builds); the ai-gateway surface is
explicitly outside the core program by construction, not by exclude-list
accident.

Negative: include/exclude lists exist twice (core + check-core) until the
check twin can extend the composite project; `tsc -b` timing validation is
deferred to the per-slice gates (this slice was validated by tests, not by a
full build, per operator constraint).

## Reversal cost

Low: configuration-only change. Restoring the monolith is moving the base
options back into the root file and reverting script pointers.

## Challenge questions (condensed)

- Purpose: incremental, isolated typechecking without destabilizing emit
  layout or check-only packages. Simpler alternatives (heap tuning) do not
  isolate surfaces.
- Extremes: missing referenced project or composite misconfiguration fails
  the graph test; a broken core build surfaces in `typecheck:build`, not in
  silent runtime drift (output layout pinned by the born-in-Docker test).
- Coupling: consumers keep importing through unchanged path aliases; only
  config files and two script entries move.
- Maintenance: each future package conversion is one reference + one
  composite flag, gated by the same graph test.
