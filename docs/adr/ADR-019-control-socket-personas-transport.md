# ADR-019: ControlSocket is the personas transport

**Date:** 2026-11-06  
**Status:** Accepted (Phase 2, contract defined in Phase 1)

## Context
Persona data is reachable only via CLI/wave command and dead IPC prototypes. Desktop needs a typed, authenticated, multiplexed channel.

## Alternatives
1. Keep `bots-ipc.ts` Electron handlers — rejected: never registered, raw JSON without schemas, silent downgrades.
2. New REST `/api/personas` — rejected: duplicates WS auth, reconnect and pub/sub already in the control socket.

## Decision
`personas.*` / `habits.*` / `circles.*` over `/api/ws` via `controlSocketDispatch`, with zod validation at the boundary. `bots-ipc.ts` becomes a transitional shim if needed, then dies (zero dead code).

## Consequences
- Positive: one transport, one auth, one event bus.
- Negative: control socket becomes more critical; reconnection policy must be explicit in the desktop SDK.

## Reversal cost
Medium — SDK wrappers would need a parallel REST implementation.
