# ADR-062: Profile-Scoped Lazy Tool Family Boot

- **Date:** 2026-12-12
- **Status:** Accepted
- **Author:** Zavorth Architecture Team

## Context & Problem
`createBootstrapToolRuntime` synchronously registered all 200+ tools (including channel/media, web ecosystem, governance, harness reflection, provider connect, and external-agent families) during startup even on the `core` profile, inflating boot time.

## Alternatives Considered
1. **Keep full synchronous registration on all profiles**: Simple, but delays HTTP/WS readiness on `core` boots.
2. **Defer non-core families on `core` profile with idempotent `ensureDeferredToolFamiliesLoaded()` + `setImmediate` unref'd hydration (Chosen)**: Core, developer, and command tools register synchronously so the executor is immediately usable; extended families register right after boot yields (or synchronously on demand).

## Decision
Add `BootstrapToolRuntimeOptions` (`profile`, `deferNonCoreFamilies`) to `src/bootstrap/bootstrapToolRuntime.ts` and pass `deferNonCoreFamilies: activeProfile === 'core'` from `src/bootstrap/bootstrapFoundation.ts`.

## Consequences
- **Positive:** Faster `core` profile boot while preserving 100% of tool availability via idempotent `ensureDeferredToolFamiliesLoaded()`.
- **Negative:** A tool from a deferred family called in the very first tick before `setImmediate` fires must trigger `ensureDeferredToolFamiliesLoaded()` (already unblocked by `setImmediate`).

## Reversal Cost
Trivial: pass `deferNonCoreFamilies: false` in `bootstrapFoundation.ts`.
