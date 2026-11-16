# ADR-013: Transport Source of Truth and Gateway Client Decoupling

- Status: accepted
- Date: 2026-11-15
- Author: Unification Phase F0 Architecture

## Context

The repository historically maintained a monolithic `@zavorth/gateway-client` package that coupled core protocol state machines, Node.js WebSocket networking (`ws`), and platform-specific transport mechanics. As surface unification progressed, three decoupled packages were authored under `packages/` to enable clean inversion of control and platform isolation:
- `@zavorth/gateway-client-core`: Platform-agnostic protocol client logic, RPC correlation, subscription state machines, and typed wire abstractions.
- `@zavorth/gateway-client-desktop`: Electron IPC transport bridge and desktop platform adapters for Electron main and renderer processes.
- `@zavorth/gateway-client-web`: Browser runtime bridge and standard DOM WebSocket transport.

However, legacy backend and cockpit code continued to reference the monolithic `@zavorth/gateway-client`, leaving the split packages untracked and risking architectural divergence.

## Decision

We adopt option (a): **The three modular packages (`gateway-client-core`, `gateway-client-desktop`, and `gateway-client-web`) are declared the canonical source of truth for transport across all Zavorth surfaces.**

1. **Commit and Version the Modular Packages**:
   - `packages/gateway-client-core`: pure protocol engine.
   - `packages/gateway-client-desktop`: Electron IPC and desktop host bindings.
   - `packages/gateway-client-web`: Web and browser host bindings.
2. **Monolithic Compatibility Barrel**:
   - The monolithic `@zavorth/gateway-client` package is maintained as a deprecated backward-compatibility re-export barrel that re-exports `@zavorth/gateway-client-core`.
   - Existing consumers (such as `apps/zavorth-cockpit/packages/sdk`) remain functional without breaking changes or risky mass refactoring.
   - New applications (including `apps/zavorth-desktop`) consume `@zavorth/gateway-client-core` and `@zavorth/gateway-client-desktop` directly.
3. **No Untracked Packages**:
   - All three split packages are tracked in git under `packages/`, with strict TypeScript compilation and unit test guarantees.

## Consequences

- Zero runtime regressions for existing cockpit and backend consumers.
- Native desktop surfaces avoid coupling to Node-specific `ws` or browser-only APIs.
- Clean DDD separation between transport protocol core and host-specific I/O adapters.
