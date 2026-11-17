# Cockpit SDK & Gateway Promotion Parity Debt

## 1. Overview and Invariant Context
During the surface unification initiative, the gateway client (`packages/gateway-client`) and protocol contracts (`packages/gateway-protocol`) were identified for promotion from inside the legacy cockpit architecture (`apps/zavorth-cockpit`) to the repository root. This document formalizes the promotion parity debt and cross-surface coupling invariants to ensure zero feature loss and zero regression when deprecating the legacy cockpit.

## 2. Identified Couplings & Debt Inventory

### Debt 1: Dependency on `@zavorth/normalization-core`
- **Location**: Resides within `apps/zavorth-cockpit/packages/normalization-core/`.
- **Consumer**: `@zavorth/sdk` (`apps/zavorth-cockpit/packages/sdk/package.json`).
- **Risk**: If the cockpit workspace is deleted or decoupled prematurely, `@zavorth/normalization-core` will be destroyed, causing unresolvable module errors in `@zavorth/sdk`.
- **Resolution Plan**: Before legacy cockpit sunset, `@zavorth/normalization-core` must be promoted either as an independent root package (`packages/normalization-core`) or absorbed into `@zavorth/core` with full backwards-compatible export contracts.

### Debt 2: Monolith TypeBox Schemas & Gateway Protocol Types
- **Location**: Intertwined between the monolithic backend in `apps/zavorth-cockpit/src/` and `@zavorth/gateway-protocol`.
- **Consumer**: The cockpit SDK imports specific protocol-level helpers and runtime contracts, notably:
  - `mergeChatStreamMessage`
  - `recoverTerminalReply`
  - `GatewayClientRequestOptions`
  - Subpath: `@zavorth/gateway-client/websocket-data`
- **Risk**: Previous promotion attempts exposed incomplete barrels (e.g. 7-line re-export barrels) that omitted these symbols and exports, breaking the SDK and relying on artificial tsconfig path aliases to suppress type errors.
- **Resolution Plan**: Canonical promotion requires full 1:1 file parity (63 files in `packages/gateway-client`, 392+ files in `packages/gateway-protocol`) and explicit package `exports` declarations covering subpaths like `websocket-data`.

### Debt 3: Scoped Build & Typecheck Calibration
- **Constraint**: The full cockpit workspace spans ~9,000 files. Running `tsc -p apps/zavorth-cockpit/tsconfig.json` requires >8GB RAM and causes out-of-memory (OOM) failures on resource-constrained development hardware (physical RAM limit of 7.7GB).
- **Persistent Scoped Configuration**:
  - `apps/zavorth-cockpit/tsconfig.sdk.json` is versioned as a permanent scoped configuration for the SDK and its direct dependencies, avoiding full monorepo traversal while preserving strict verification.
  - Verification gates during transitional phases are calibrated to:
    1. `pnpm cockpit:test` (`verify_dna_integrity.mjs`)
    2. `pnpm cockpit:build` (`apps/zavorth-cockpit/ui`)
    3. Full `cockpit:typecheck` is executed only as a formal exit gate at phase boundaries.
