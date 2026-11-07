# ADR-027 — Personas cutover (Phase 10)

**Status:** Accepted (Phase 10). **Branch:** `feat/personas-unified`. **Tag:** `before-personas-unified`.

## Decision

The unified Personas system is the only bot path. Dead prototypes are deleted
after the smoke proof (`tests/e2e/personas-smoke.test.ts`: forge 3, pinned
homes, circle with `@human`, habits, Thea/Swarm, restart persistence).

- **Deleted:** `app/bots/*` (3), `agents-studio.tsx`, `store/bots.ts` (+ test),
  `electron/bots-ipc.ts` (+ test). Each had zero live consumers outside the
  dead chain (verified by literal-text consumer grep).
- **Kept:** `plugins/zavorth-agents/` as behavior reference; the live surface
  is `app/personas/` over `personas.*` RPC. No hermes line is copied.
- **Rollback:** `before-personas-unified` tag + `docs/cutover/personas.md`
  runbook. Re-run the smoke test after any revert.
