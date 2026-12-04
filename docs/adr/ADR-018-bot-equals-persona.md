# ADR-018: Bot = Persona (canonical)

**Date:** 2026-11-06  
**Status:** Accepted (Phase 1)

## Context
Three bot runtime models coexist (desktop profile roster / Persona / Spark) with divergent enums, different storage roots and no migration between them.

## Alternatives
1. **Bot as new entity** — duplicates the persona registry, memory, pipeline and compiler. Rejected.
2. **Bot as alias of Persona** — pollutes the domain with UI language. Rejected.

## Decision
`Persona` is the single canonical aggregate. “Bot” is presentation language only. Spark is the isolation runtime reached via `IsolationPort`, not a second entity in v1.

## Consequences
- Positive: one store, one memory, one pipeline, one roster projection.
- Negative: high reversal cost — roster, habits and circles all assume `Persona`.

## Reversal cost
High. Migrating away requires a new aggregate and a data migration of every `persona.json`.
