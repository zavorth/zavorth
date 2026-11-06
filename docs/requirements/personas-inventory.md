# Personas — Phase 0 Inventory (Zavorth audit)

**Status:** Phase 0, Task A complete. Evidence: read-only inspection, line counts, three real `tsc --noEmit` runs, literal-text consumer grep.

## Verdict table

| Area | Verdict | Reason |
|---|---|---|
| `plugins/zavorth-agents/` (136 files, 21.9k LOC source) | **KEEP as behavior reference — REWRITE skeleton** | Compiles clean, registered, but it is a behavior source, not the final surface |
| `app/bots/*` (3 files) | **DELETE** | All 3 fail typecheck (`Sparkles`, `Edit3`); only dead consumer |
| `app/agents/agents-studio.tsx` | **DELETE** | 8 TS errors, zero consumers, broken transitive use cases |
| `app/agents/index.tsx` | **KEEP** (rename) | Live subagent tree viewer, unrelated to bots |
| `app/bot-screen/*` | **KEEP** (rename to `screen/`) | Live pane, registered in `controller.tsx`, 0 TS errors |
| `store/bots.ts` + `bots.test.ts` | **DELETE** | 10 TS errors; `window.zavorthDesktop.bots` bridge never declared/injected — fallback only, never persists |
| `electron/bots-ipc.ts` | **DELETE** (after Phase 2) | `registerBotsIpc()` never called — handlers never bound |
| `src/.../agent/roster/*` (8 files) | **KEEP — canonical persona stack** | 0 TS errors, 9 production consumers, owns `~/.zavorth/bots/persona.json` |
| `gateway/zavorth-gateway-control-socket/*` | **KEEP** (add methods) | Live, but zero `persona.*`/`circle.*` methods on the wire |
| `src/domain/ecosystem/sparks/*` | **KEEP — canonical isolation** | Live; `SparkDefinition` is the near-superset of `Persona` |
| `SwarmScalePlaneService.ts` | **KEEP** | 1843 LOC, 0 TS errors, 8+ consumers |
| `bootstrap/sparkComposition.ts` | **KEEP** | Live DI wiring |
| `bootstrap/companionComposition.ts` | **REWRITE** | 3 TS errors; `companion.thea` never registered (always `unknown`) |

## Cross-cutting issues the unification must fix

1. **Four divergent `isolationMode` enums** (`Persona.Contract`, `BotPersona`, `bots-ipc`, `SparkContracts`) with a concrete data-loss path: `bots-ipc` downgrades unknown modes to `'direct'` (silent). Phase 1 makes unknown fail closed.
2. **Two registries write to `~/.zavorth/bots` with different seeds** (`PersonaRegistryService`: executor/researcher/architect/security-evaluator vs `bots-ipc`: database-specialist/security-specialist/devops-kubernetes/web-navigator). Phase 1 unifies into a single `PersonaRepository` port + one canonical store.
3. **`Spark` is stored at `~/.zavorth/sparks/<id>/spark.json`, `Persona` at `~/.zavorth/bots/<id>/persona.json`** — near-superset stored separately, no migration. Phase 1 merges into `Persona` with an explicit Spark bridge in Phase 8.
4. **Three runtime models** coexist (desktop roster profile / Persona / Spark). Unification target: `Persona` is the aggregate; Spark is the isolation runtime; roster is a projection.

## Migration order (evidence-backed)

1. Canonical contract: merge `Spark ⊃ Persona ⊃ desktop BotPersona` into Phase 1 domain (`src/domain/personas/`).
2. Canonical store: pick `PersonaRegistryService` semantics (persona.json + IDENTITY.md + SOUL.md) behind the `PersonaRepository` port.
3. Canonical transport: `personas.*`/`circles.*` on the control socket (Phase 2).
4. Retire dead surfaces after the new surface is wired with E2E evidence (phase 9), not before.

## Unknowns (explicitly not resolved in Phase 0)

- Whether `~/.zavorth/bots/persona.json` exists on any real machine.
- Whether `window.zavorthDesktop.bots` was ever intended design vs abandoned.
- Runtime behaviour of the current roster plugin (compiles/registers, no runtime trace captured).
