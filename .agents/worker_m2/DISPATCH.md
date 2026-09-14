# Task Assignment: Worker Milestone 2 (Component 2: Living Persona Engine & OmniMentionRouter)

**Working Directory**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m2`
**Role**: teamwork_preview_worker
**Project Root**: `c:/DEV WORKSPACE/Projetos/Zavorth`
**Authoritative Request**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md`
**Implementation Plan**: `c:/DEV WORKSPACE/Projetos/Zavorth/implementation_plan.md`
**Project Document**: `c:/DEV WORKSPACE/Projetos/Zavorth/PROJECT.md`
**Survey Report**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_pillar1_2/pillar1_2_survey.md`
**Spec Report**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_spec_miner_pillar/spec_report.md`

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Scope & File Ownership (Exclusively Owned by Worker M2):
- `src/runtime/agent/roster/PersonaContract.ts`
- `src/runtime/agent/roster/LivingPersonaEntity.ts` (NEW)
- `src/runtime/agent/roster/DynamicPersonaCompilerService.ts`
- `src/domain/surface/application/surface-projection/interaction/OmniMentionRouter.ts` (NEW)
- `src/domain/surface/presentation/shared-surface/SharedSurfaceBotCommandPack.ts`
- `src/services/localization/localeContracts.ts` (Add `BotTranslations`)
- `src/services/localization/catalogs/en.ts` (Add `bot` catalog section)
- `src/services/localization/catalogs/pt.ts` (Add `bot` catalog section)
- Tests for Living Persona Engine and OmniMentionRouter

Key Implementation Details:
1. `PersonaContract.ts`:
   - `PersonaPostureSchema = z.record(z.string().min(1), z.number().min(0).max(1))`
   - `PersonaPosture = z.infer<typeof PersonaPostureSchema>`
   - `LivingPersonaContract` interface with `id`, `name`, `posture`, `compiledPosturePrompt?`, `memoryNamespace`, `isolationMode: PersonaIsolationMode`, `allowedTools: string[]`.
   - Preserve existing types and exports (`PersonaIsolationMode`, `PersonaRoutine`, `Persona`, etc.).
2. `LivingPersonaEntity.ts`:
   - `IMemoryProvider` interface with `query(namespace, text, limit?)`, `store(namespace, entry, metadata?)`, `clear(namespace)`.
   - `LivingPersonaEntity` class managing context hydration, posture prompt compilation, and memory querying/storage via `IMemoryProvider`.
3. `DynamicPersonaCompilerService.ts`:
   - Support `LivingPersonaContract` and compile posture into system prompt instructions with deterministic fallback (and optional LLM synthesis).
4. `OmniMentionRouter.ts`:
   - `PIPELINE_SEPARATOR_NORMALIZER_REGEX = /\s*(?:->|→|—|–)\s*/g`
   - `normalizePipelineSeparators(input: string): string`
   - `PipelineGrammarSchema = z.object({ chain: z.array(z.string().min(1)).min(2) })`
   - `parsePipelineCommand(input: string, validPersonaIds?: Set<string>): string[] | null`:
     - Normalizes separators (`->`, `→`, `—`, `–`).
     - Strips leading `@` from segments (`@bot1` -> `bot1`).
     - Parses with `PipelineGrammarSchema`.
     - CRUCIAL CAVEAT: If `validPersonaIds` is supplied, every segment must exist in `validPersonaIds`. If any segment is missing, return `null` so normal conversation using em-dashes is not falsely triggered as a pipeline.
5. `SharedSurfaceBotCommandPack.ts`:
   - Add subcommands `/bot posture`, `/bot memory`, `/bot pipeline` with responses localized via `t('bot.*', params, locale)`.
6. `localeContracts.ts` & `catalogs/en.ts` & `catalogs/pt.ts`:
   - Add `BotTranslations` in `localeContracts.ts`.
   - Add `bot` keys in `en.ts` and `pt.ts`: `toneUpdated`, `memoryInspected`, `memoryCleared`, `pipelineStarted`, `invalidSyntax`, `personaNotFound`.

Verification Requirements:
- Run affected and new unit tests.
- Verify typecheck: `node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit`.

## 2026-09-14T03:17:01Z
You are worker_m2.
Implement Component 2 (Living Persona Engine & OmniMentionRouter) strictly according to specifications:
1. PersonaContract.ts: PersonaPostureSchema with z.record(z.string().min(1), z.number().min(0).max(1)), LivingPersonaContract, reuse PersonaIsolationMode.
2. LivingPersonaEntity.ts: IMemoryProvider interface (query, store, clear), LivingPersonaEntity class for posture and memory management.
3. DynamicPersonaCompilerService.ts: compile posture into instructions with deterministic fallback.
4. OmniMentionRouter.ts: PIPELINE_SEPARATOR_NORMALIZER_REGEX, normalizePipelineSeparators, parsePipelineCommand with em-dash and en-dash support, strip leading @, and validate all segments against validPersonaIds to prevent false pipelines.
5. SharedSurfaceBotCommandPack.ts: add subcommands (/bot posture, /bot memory, /bot pipeline) with localized strings via t('bot.*', params, locale).
6. localeContracts.ts, catalogs/en.ts, catalogs/pt.ts: add BotTranslations and bot entries.
7. Unit tests for Living Persona Engine and OmniMentionRouter.
