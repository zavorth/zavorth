# ADR-020: PersonaDiskStore is the canonical store

**Date:** 2026-11-06  
**Status:** Accepted (Phase 2)

## Context
Legacy `PersonaRegistryService` writes `~/.zavorth/bots/<id>/persona.json` (V1, `name`/`role`/`avatar`),
while the new domain is V2 (`id`/`displayName`/`vocation`/`face`). Two registries writing the same
directory with different file shapes caused silent downgrades and seed collisions.

## Alternatives
1. Extend the legacy registry in place — rejected: it keeps V1 field names and cannot express Face/Home/Habits typed.
2. Fresh `~/.zavorth/personas` with migration — accepted.

## Decision
`PersonaDiskStore` at `~/.zavorth/personas/<id>/persona.json` (V2, atomic tmp+rename, IDENTITY/SOUL sidecars).
On first initialize it migrates `~/.zavorth/bots/<id>/persona.json` (V1) to V2, then seeds the four
defaults. `CircleDiskStore` mirrors the layout at `~/.zavorth/circles/<id>/circle.json`.

## Consequences
- Legacy `PersonaRegistryService` stays as the CLI path during Phase 3; the new store is the desktop
  ControlSocket path after Phase 2.
- Consumers must call one store per surface until Phase 3 converges them.

## Reversal cost
Medium: stores are behind `PersonaRepository` / `CircleRepository` ports; swapping the directory is config-only.
