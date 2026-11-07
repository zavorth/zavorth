# ADR-023 — Circle deliberation engine (Phase 6)

**Status:** Accepted (Phase 6). **Branch:** `feat/personas-unified`.

## Decision

Circles deliberate natively in the backend. One human topic fans out to
serial rounds (max 3) over the addressed seats (`@handle` or everyone),
each seat composing its own reply via the canonical `PersonaInvoker`.
The engine settles when a full addressed round passes, enforces hard caps
(10 messages/turn, 3 rounds), and stops immediately on `@human`
(`needsHuman`), which also surfaces in `attention.snapshot`.

- **Domain:** `src/domain/personas/Deliberation.ts` — pure mention parsing,
  addressed-seat resolution, settle detection, `@human` escalation;
  `advanceRound` in `Circle.ts` (3-round cap).
- **Application:** `PersonaService.deliberateCircle` — posts each seat reply
  with `postTurn` (append-only log), collects receipts, advances rounds.
  Paused circles fail fast; an unwired invoker throws `circle_invoke_unwired`.
- **Transport:** `circles.deliberate` (RPC + `CircleDeliberateSchema`) on the
  only wire, `/api/ws`. Desktop `CirclesBoard` gains a deliberate action
  calling the same RPC.
- **Out of scope:** Swarm escalation, per-member compress policy, relay
  cross-machine, vector memory (v1 substring contract stands).
