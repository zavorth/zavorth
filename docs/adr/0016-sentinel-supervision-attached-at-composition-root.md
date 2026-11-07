# ADR: Sentinel supervision is attached at the composition root, not by the accessor

- Status: accepted
- Date: 2026-11-06
- Author: audit session (branch `checkpoint/env-boundary-repair`)

## Context

The sentinel harness is a process singleton shared by five subsystems (channel
runtime, tool circuit breaker, subagent swarm, persona runners, resident
status). It can supervise its daemon in a separate process - which is what lets
the watchdog survive a compromised or crashed agent - or inside the agent
process.

The class exposed **two** factories: `create({ supervisor })` and
`getInstance()`. Every consumer calls `getInstance()`, and nothing anywhere in
the repository called `create()` - so the out-of-process supervisor was built
and never attached. The documented `ZAVORTH_SENTINEL_IN_PROCESS` escape existed
only in a comment. `ZavorthActionHandlersResident` therefore reported
`sentinelAttached: false` on every host, forever.

A second defect was found while tracing this: `resetSentinelHarnessForTesting()`
cleared a module-local variable that nothing read, so a test asking for a fresh
harness received the previous one.

## Alternatives considered

1. **Wire `create({ supervisor })` in the boot.** Rejected: it constructs a
   *different* instance from `getInstance()`. The five consumers would keep
   receiving an unsupervised harness, so the supervisor would be attached to an
   object nobody uses. It would look fixed and change nothing.
2. **Make the domain accessor resolve the policy itself.** Rejected: the
   supervisor is `SentinelDaemonProcessLauncher`, which lives in
   `src/infrastructure/security/daemon/`. Having the domain depend on
   infrastructure inverts the layering and risks an import cycle.
3. **A module-level supervisor factory registered by the boot.** Viable, but it
   introduces a mutable global for a decision that has exactly one correct
   moment - the first composition. Accepted as the fallback if a future consumer
   needs to compose without the boot.

## Decision

`getInstance(options?)` becomes the single accessor and accepts an optional
supervisor. **The first caller in the process decides**; a supervisor offered
after the instance exists is ignored rather than applied to one caller, because
two answers to one question is how a security plane acquires a private, silent
twin.

`create()` is deleted (zero references in the repository, verified across
`src/`, `tests/` and `git grep`). Two factories for one decision is exactly the
shape that let the gap hide.

The composition root owns the policy, in a new module
`src/bootstrap/sentinelSupervision.ts`:

- `resolveSentinelSupervision()` reads the policy, builds the launcher when the
  host can run one, and hands back the shared harness plus the reason.
- `auto` isolates and **degrades to in-process with a logged reason** when the
  supervisor cannot be built. Fail-closed would turn hardening into boot
  downtime; fail-open would turn a gap into a lie.

The policy lives in `src/shared/config/sections/sentinelConfig.ts`
(`sentinel.mode: auto | out-of-process | in-process`, default `auto`), with
`ZAVORTH_SENTINEL_IN_PROCESS` as the documented escape. Environment only for
now: the `zavorth.yml` key would require touching the fail-closed persisted
config schema, which is a separate change with a separate blast radius.

## Consequences

Positive:

- The five consumers now share one supervised authority without any of them
  changing.
- `ZavorthActionHandlersResident` can report `sentinelAttached: true` on a host
  that can spawn.
- The degrade is visible in the boot log instead of silent.
- `resetSentinelHarnessForTesting()` now actually resets.

Negative / open:

- The supervisor is attached by the boot. A suite that constructs the harness
  directly, without the boot, still gets in-process - which is why the launcher
  suite now performs the composition the boot performs, and says so at the call
  site.
- `zavorth.yml` has no `sentinel` key yet; the policy is environment-only.
- The out-of-process path is exercised in production and by the launcher suite,
  but the harness has no independent liveness check yet (see the Phase 3 note).

## Reversal cost

Low. The supervisor is an optional constructor argument on a single class; the
policy is one pure function over two environment variables. Removing the wiring
restores the previous behaviour with no data or schema migration.

## Verification

- `tests/bootstrap/sentinelSupervision.test.ts` - 12 tests: mode parsing, the
  escape, unknown-mode handling, launcher attachment, the shared-instance
  guarantee, the isolation refusal, and the in-process default.
- `tests/domain/security/sentinel/SentinelHarnessComposition.test.ts` - green
  with no changes, confirming the accessor change did not alter existing
  behaviour.
- `tests/infrastructure/security/daemon/SentinelDaemonProcessLauncher.test.ts` -
  green; the "production harness out-of-process" assertion holds unchanged, with
  the composition made explicit at the call site.
