# ADR-057 — Test-file ratchet rebaseline to the current 4108-file corpus

- Status: Accepted
- Date: 2026-12-10
- Authors: OpenCode (CI stabilization), operator-approved scope

## Context

`scripts/check-complexity-baseline.mjs` implements the ADR-003 monotonic
ratchet. One of its metrics, `testFiles`, counts every `.ts`, `.tsx`, `.js` and
`.mjs` file under `tests/` and fails when the current value exceeds the ceiling
stored in `config/complexity-baseline.json`.

The ceiling was frozen at 4083 on 2026-12-09. Since then the merged CI work
added coverage for provider budgets, gateway flow controls, desktop surfaces and
the Jest/Vitest compatibility layer, bringing the corpus to 4108 files. Two of
those files are test infrastructure rather than test cases
(`tests/mocks/vitestShim.ts` and `tests/mocks/swarmOverlayRawCss.ts`); the rest
are regular suites that exercise runtime behaviour.

`testFiles` mixes production complexity (which must ratchet down) with the size
of the test corpus (which grows when coverage grows). Treating every added test
file as a complexity regression leaves only two outcomes: delete coverage or
bypass the gate. Both are worse than an explicit, documented rebaseline.

## Decision

Freeze `testFiles` at 4108 and refresh `updatedAt` in
`config/complexity-baseline.json`. Every other metric keeps its monotonic
ceiling and future increases still fail `verify:arch`.

This ADR authorizes only the one-time catch-up from 4083 to the corpus that is
already on the branch; it does not turn `testFiles` into a freely growing
metric. Adding test files still requires the same deliberate rebaseline and ADR
update.

## Consequences

- `Full Architecture & Invariants Gate` measures the real corpus instead of a
  stale ceiling.
- The two test-support files are documented as infrastructure, so a future
  review can move them out of `tests/` without losing the rationale.
- Production-complexity metrics (`anyDisables`, `staticGetInstances`,
  `contractVersions`, `activeGates`, `buildScripts`, `declaredWithoutBody`)
  remain untouched and monotonic.
