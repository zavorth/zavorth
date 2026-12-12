# ADR-060: Append-Only Event-Sourced Session Log & Pure Projection

- **Date:** 2026-12-12
- **Status:** Accepted
- **Author:** Zavorth Architecture Team

## Context & Problem
Zavorth maintained three overlapping session state representations (realtime bus, gateway read-model, and desktop slices), lacking DSH's single immutable append-only session event log and pure `deriveMessages()` projection.

## Alternatives Considered
1. **Mutate JSON snapshots in place**: Prone to race conditions, partial writes, and irreversible history corruption.
2. **Append-Only JSONL (`SessionEventLog`) + Pure `deriveMessages()` (Chosen)**: Every turn delta, completion, and tool call is validated with Zod at the boundary and appended to `<sessionId>.v1.jsonl`; message history is deterministically folded via `deriveMessages()`.

## Decision
Implement `SessionEventLogProjection.ts` and `SessionEventLog.ts` under `src/domain/sessions/` and expose canonical read/append endpoints in `DesktopCanonicalApiRoutes.ts`.

## Consequences
- **Positive:** Deterministic replay, immutable audit trail, frozen derived message objects, zero `any`.
- **Negative:** Long-running sessions accumulate JSONL lines (mitigated by future snapshot compaction).

## Reversal Cost
Low: `SessionEventLog` is isolated behind `src/domain/sessions/` and additive to existing session stores.
