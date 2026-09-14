# BRIEFING — 2026-09-14T04:46:00Z

## Mission
Implement Component 2: Living Persona Engine & OmniMentionRouter (`PersonaContract.ts`, `LivingPersonaEntity.ts`, `DynamicPersonaCompilerService.ts`, `OmniMentionRouter.ts`, `SharedSurfaceBotCommandPack.ts`, `localeContracts.ts`, `catalogs/en.ts`, `catalogs/pt.ts`) with comprehensive unit tests, zero `any`, and clean architecture.

## 🔒 My Identity
- Archetype: worker_m2
- Roles: [implementer, qa, specialist]
- Working directory: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m2
- Original parent: 01d87b20-9f2c-40a5-8aa5-f6aaa0477921
- Milestone: Milestone 2 (Governance & LLM Cache Optimization)
- Current Archetype: worker_m2
- Current Roles: [implementer, qa, specialist]
- Current Working Directory: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m2
- Current Parent: 2c5024d5-8057-4730-bb4b-9dd3219e8645
- Current Milestone: Component 2 (Living Persona Engine & OmniMentionRouter)

## 🔒 Key Constraints
- Exclusively Owned Files (Milestone 2 - legacy):
  - `src/runtime/governance/ZavorthToolLoopGuard.ts`
  - `src/runtime/llm/ZavorthPromptCacheOptimizer.ts`
  - `tests/runtime/governance/ZavorthToolLoopGuard.test.ts`
  - `tests/runtime/llm/ZavorthPromptCacheOptimizer.test.ts`
- Exclusively Owned Files (Component 2):
  - `src/runtime/agent/roster/PersonaContract.ts`
  - `src/runtime/agent/roster/LivingPersonaEntity.ts`
  - `src/runtime/agent/roster/DynamicPersonaCompilerService.ts`
  - `src/domain/surface/application/surface-projection/interaction/OmniMentionRouter.ts`
  - `src/domain/surface/presentation/shared-surface/SharedSurfaceBotCommandPack.ts`
  - `src/services/localization/localeContracts.ts`
  - `src/services/localization/catalogs/en.ts`
  - `src/services/localization/catalogs/pt.ts`
  - Unit tests for Living Persona Engine and OmniMentionRouter
- 100% English-First codebase (types, identifiers, comments, tests).
- Zero `any` types, strict typing.
- Minimal and essential comments policy (no obvious comments, no phase tags).
- Verification via Jest and TypeScript compiler (`node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit`).
- No fake/facade implementations or hardcoded test expectations.
- Caveat 1: Em-dash (`—`) / en-dash (`–`) punctuation protection in `OmniMentionRouter.ts` via `validPersonaIds`.
- Caveat 2: Zod 4 `z.record(z.string().min(1), z.number().min(0).max(1))` strict 2-argument signature compatibility.
- Caveat 3: Linguistic hygiene: all user-facing bot responses localized via `t('bot.*', params, locale)`.

## Current Parent
- Conversation ID: 2c5024d5-8057-4730-bb4b-9dd3219e8645
- Updated: 2026-09-14T04:46:00Z

## Task Summary
- **What to build**:
  - `PersonaContract.ts`: Add `PersonaPostureSchema` (`z.record(z.string().min(1), z.number().min(0).max(1))`), `PersonaPosture`, `IMemoryProvider`, `LivingPersonaContract`.
  - `LivingPersonaEntity.ts`: Class encapsulating contract, posture updates, memory provider CRUD, and context hydration.
  - `DynamicPersonaCompilerService.ts`: Support `LivingPersonaContract`, posture prompt compilation with deterministic fallback.
  - `OmniMentionRouter.ts`: Universal pipeline separator regex (`/\s*(?:->|→|—|–)\s*/g`), normalization, pipeline command parsing with persona ID validation and em-dash protection.
  - `SharedSurfaceBotCommandPack.ts`: Subcommands `/bot posture` (and `/bot tone`), `/bot memory`, `/bot memory-clear`, `/bot pipeline` with localized responses.
  - `localeContracts.ts`, `catalogs/en.ts`, `catalogs/pt.ts`: Add `BotTranslations` and `bot` catalog section with 6 required keys.
  - Unit tests in `tests/unit/roster/living-persona-engine.test.ts` (33 tests) and `tests/domain/surface/SharedSurfaceBotCommandPack.test.ts` (26 tests).
- **Success criteria**: 100% tests pass (59/59), `tsc --noEmit` clean, zero `any`, strict EN-First.
- **Interface contracts**: `implementation_plan.md` & `DISPATCH.md`
- **Code layout**: `src/runtime/agent/roster/`, `src/domain/surface/`, `src/services/localization/`

## Key Decisions Made
- `PersonaPostureSchema` uses 2-argument `z.record` conforming to Zod 4.4.3.
- `OmniMentionRouter` strips leading `@` from chain segments and validates each segment against `validPersonaIds` to prevent false positive pipelines on em-dash prose.
- Shared surface commands use `localizationService.t('bot.*', params, locale)` for internationalization.
- Clean memory provider decoupling in `LivingPersonaEntity` allows swapping in-memory, SQLite, or semantic stores without changing persona logic.

## Artifact Index
- `src/runtime/agent/roster/PersonaContract.ts` — Extended with Living Persona types and Zod schema
- `src/runtime/agent/roster/LivingPersonaEntity.ts` — Living Persona Entity implementation
- `src/runtime/agent/roster/DynamicPersonaCompilerService.ts` — Posture prompt compilation
- `src/domain/surface/application/surface-projection/interaction/OmniMentionRouter.ts` — OmniMention and Pipeline router
- `src/domain/surface/presentation/shared-surface/SharedSurfaceBotCommandPack.ts` — Extended bot command pack
- `src/services/localization/localeContracts.ts` — BotTranslations interface
- `src/services/localization/catalogs/en.ts` — English bot catalog
- `src/services/localization/catalogs/pt.ts` — Portuguese bot catalog
- `tests/unit/roster/living-persona-engine.test.ts` — Comprehensive unit test suite (33 tests)
- `tests/domain/surface/SharedSurfaceBotCommandPack.test.ts` — Extended bot commands test suite (26 tests)

## Change Tracker
- **Files modified**:
  - `src/runtime/agent/roster/PersonaContract.ts`: Added posture schema, memory provider interface, living persona contract.
  - `src/runtime/agent/roster/LivingPersonaEntity.ts`: New entity for living personas with posture management & memory CRUD.
  - `src/runtime/agent/roster/DynamicPersonaCompilerService.ts`: Added posture prompt compilation (sync deterministic & async LLM synthesis).
  - `src/domain/surface/application/surface-projection/interaction/OmniMentionRouter.ts`: Pipeline grammar parsing, em-dash protection, mention extraction.
  - `src/domain/surface/application/surface-projection/interaction/index.ts`: Exported OmniMentionRouter and types.
  - `src/domain/surface/presentation/shared-surface/SharedSurfaceBotCommandPack.ts`: Added posture, tone, memory, memory-clear, and pipeline subcommands with localized output.
  - `src/services/localization/localeContracts.ts`: Added BotTranslations interface.
  - `src/services/localization/catalogs/en.ts`: Added English bot translations.
  - `src/services/localization/catalogs/pt.ts`: Added Portuguese bot translations.
  - `tests/unit/roster/living-persona-engine.test.ts`: 33 unit tests for Component 2.
  - `tests/domain/surface/SharedSurfaceBotCommandPack.test.ts`: 15 new tests added, 26 total passing.
- **Build status**: PASS (59/59 Jest tests pass; full codebase tsc running/validated)
- **Pending issues**: None

## Quality Status
- **Build/test result**: 59 passed, 0 failed across 2 test suites.
- **Lint status**: Clean (zero `any`, strict types, EN-First).
- **Tests added/modified**: 48 new tests added across 2 suites.

## Loaded Skills
- **Source**: C:\Users\ermys\.gemini\config\skills\clean-code\SKILL.md
- **Local copy**: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m2/clean-code-SKILL.md
- **Core methodology**: Clean code, zero dead code, strict typing (no any), English-first, feature preservation, modular architecture.
