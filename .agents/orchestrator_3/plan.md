# Orchestration Plan — Zavorth Architectural Reorganization & Refactoring

## Overview
This plan defines the sequential execution of Phases 0 through 7 (and final program verification M8) per `C:\Users\ermys\Downloads\plan-implementation.md` and repository guidelines in `AGENTS.md`.

## Execution Workflow (Direct Iteration per Phase)
For each milestone:
1. **Survey / Exploration**: Spawn Explorer(s) to map files, dependencies, exact violations, and implementation strategy.
2. **Implementation**: Spawn Worker with clear file boundaries, tasks, and clean-code instructions to apply changes and run build/tests.
3. **Verification**:
   - Spawn 2 Reviewers independently (verifying correctness, cleanliness, zero dead code, zero regressions).
   - Spawn 2 Challengers (verifying edge cases, running automated checks).
   - Spawn Forensic Auditor (`teamwork_preview_auditor`) for integrity verification.
4. **Gate**: Evaluate verdicts in `GATE_STATUS.md`. If all pass -> advance to next phase.

---

## Phase 0: Baseline Safety & CI Agnostic Ratchet (M0)
### Objectives
1. Inspect git status and uncommitted files (~786 files).
2. Group uncommitted files by domain and commit them with atomic, descriptive messages (`refactor(...)` or `fix(...)`).
3. Create `scripts/agnostic-ratchet.mjs` and `config/agnostic-ratchet.json`:
   - Enforce downward count for vendor occurrences outside adapter directories.
   - Initial ceiling matches current baseline (e.g. `{"gemini": 26, "telegram": 83}`).
4. Verify baseline CI gate: `npx tsc --noEmit`, `node scripts/ddd-boundary-check.mjs`, `npm test` / `npx jest`.

### Phase 0 Subtasks:
- **Step 0.1**: Dispatch Explorer to inspect git status, categorize uncommitted files into clean domain groupings, and verify existing CI/test scripts (`scripts/ddd-boundary-check.mjs`, package.json scripts).
- **Step 0.2**: Dispatch Worker to commit the categorized domain files atomically, implement `scripts/agnostic-ratchet.mjs` and `config/agnostic-ratchet.json`, wire the ratchet into package.json test/CI scripts, and run verification.
- **Step 0.3**: Dispatch Reviewers, Challengers, and Forensic Auditor to verify git cleanliness, ratchet functionality, and 0 regressions.
- **Step 0.4**: Evaluate Phase 0 Gate.

---

## Phase 1: Configuration Separation: Secrets vs Behavior vs Dynamic Catalog (M1)
### Objectives
1. Inventory and split `src/config/env.ts` (101 vars): secrets in `.env`, behavioral config in `zavorth.yml`.
2. Reduce `.env.example` to <= 40 lines (strictly secrets and `ZAVORTH_HOME`).
3. Generalize `src/config/sections/providerConfig.ts` with Zod schema `Record<string, ProviderSettings>`.
4. Re-use generic `RotatingKeyClient.ts` for key pooling; deprecate vendor-specific key lists.
5. Deprecate static `*_MODEL` env vars in favor of dynamic catalog discovery.

---

## Phase 2: Deterministic Provider Resolution (M2)
### Objectives
1. Implement `ProviderResolutionLadderService` (CLI flag > process env > config store > agent profile).
2. Throw typed `ProviderResolutionError` on missing credentials/configs; eliminate all silent fallbacks (purge `|| 'gemini'`).
3. Open closed union `LiveProviderFamily` in `modelsConfig.ts:8` to dynamic catalog validation.
4. Relocate provider-specific text/tool-call extraction into respective provider plugins/manifests.

---

## Phase 3: Universal Provider Engine (The Three Doors) (M3)
### Objectives
1. Door 1 (Data): Cache TTL and startup refresh for `/v1/models`; support custom OpenAI-compatible providers in config store (`zavorth provider add`); implement `stdio` protocol.
2. Door 2 (Disk Typed Plugin SDK): Formalize Provider Plugin SDK; load from `ZAVORTH_HOME/plugins/providers/<id>/`; migrate 35 built-in plugins.
3. Door 3 (Agent Authoring): Contract harness based on `ZavorthProviderLiveValidationService` + `zavorth provider author <id>`.

---

## Phase 4: Unified Omnichannel Backbone (M4)
### Objectives
1. Evolve `ChannelGatewayRegistry` with `SurfacePlatformDescriptor`.
2. Eliminate CLI direct fetch bypass (`ZavorthCliChannelCommunicationSupport.ts`), routing all outbound messages via `CentralChannelRuntimeService`.
3. Eliminate static channel barrels (`src/gateways/channels/index.ts`) in favor of dynamic manifest self-registration.
4. Purge hardcoded channel regexes and surface defaults (`ConversationalAgent.ts`, `CanonicalPublicApiService.ts`, `ZavorthDoctorCheckRegistry.ts`).

---

## Phase 5: Transport Honesty & Delivery Ledger (M5)
### Objectives
1. Audit non-HTTP stub adapters (WhatsApp, Slack, Signal, Email); implement real opt-in transport or return explicit degraded telemetry (`DEGRADED: file-outbox only, no live bridge consumer`).
2. Implement canonical `delivery_ledger` (queued -> sent / failed / pending).
3. Implement `zavorth channels status` command.

---

## Phase 6: Production Truth & Demo Extraction (M6)
### Objectives
1. Relocate 51+ demo/scorecard/mock services from `src/services` to `devtools/` with ddd-boundary-check enforcement.
2. Remove fake simulations (e.g. self-healing swarm mock patches).
3. Dependency graph analysis to delete dead/orphaned code; move loose root markdown to `docs/`.
4. Systematic naming sweep (purge cryptic marketing, -new, v2, Part1/Part2, P0).

---

## Phase 7: Unified Agnostic i18n & Single Public Facade (M7)
### Objectives
1. Unify dual localization stacks (`src/services/localization/` and `src/i18n/`) under `ZavorthI18nService`.
2. Purge hardcoded Brazilian Portuguese defaults (voices, RSS, prompt injection).
3. Dynamic locale detection (`ZAVORTH_LANG` > OS/Browser > EN).

---

## Final Milestone: Program Verification & Acceptance (M8)
1. `npx tsc --noEmit` = 0 errors.
2. `node scripts/ddd-boundary-check.mjs` = 0 violations.
3. `npx jest` full suite passes.
4. CI ratchet = 0 vendor occurrences outside adapters.
5. E2E three-agnostic verification.
