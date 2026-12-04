# ADR-021: CLI and channels share the canonical Persona store

**Date:** 2026-11-06  
**Status:** Accepted (Phase 3)

## Context
`/bot` (BuiltinWaveCommandDescriptors) and `@persona` mentions (SharedSurfaceBotCommandPack)
used the legacy `PersonaRegistryService` (`~/.zavorth/bots`, V1 `name`/`role` fields), while the
desktop ControlSocket now uses the canonical V2 store (`~/.zavorth/personas`). Two stores meant two truths.

## Alternatives
1. Keep dual stores with sync — rejected: sync bugs, seed collisions, divergent isolation enums.
2. Re-point entry points at the canonical `PersonaService` with a V2→V1 adapter for the task runner — accepted.

## Decision
CLI `bot.manage` and `SharedSurfaceBotCommandPack` now build a `createPersonasRuntime()`
(`PersonaDiskStore` + `CircleDiskStore` + `PersonaService` + `PersonaInvokerAdapter` +
`PersonaPipelineService`). Legacy `PersonaRegistryService` stays only for untouched callers (routine scheduler,
action handlers) until a later phase converges them; it is no longer the path for human-facing bot commands.

## Consequences
- `LegacyPersonaAdapter` is the single mapping point V2↔V1 (desktop/microvm→direct/external-sandbox,
  unknown isolation fails closed).
- `PersonaPipelineService` replaces `PersonaPipelineExecutor` on canonical paths; receipts stay sequential and fail-closed.

## Reversal cost
Medium: revert two entry points to the legacy registry; canonical data remains readable.
