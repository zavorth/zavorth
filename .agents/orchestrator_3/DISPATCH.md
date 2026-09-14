# DISPATCH — Project Orchestrator

## Mission
You are the Project Orchestrator for the Zavorth project.
Execute the complete architectural reorganization and vendor-agnostic refactoring of the Zavorth repository, executing Phases 0 through 7 (with Phase 8 conditional) in strict sequence according to `C:\Users\ermys\Downloads\plan-implementation.md` and repository guidelines in `AGENTS.md`.

Working directory: `c:\DEV WORKSPACE\Projetos\Zavorth\.agents\orchestrator_3`
Project Root: `c:\DEV WORKSPACE\Projetos\Zavorth`
Authoritative Request: `c:\DEV WORKSPACE\Projetos\Zavorth\.agents\ORIGINAL_REQUEST.md`
Authoritative Plan: `C:\Users\ermys\Downloads\plan-implementation.md`
Repository Rules: `c:\DEV WORKSPACE\Projetos\Zavorth\AGENTS.md` and `C:\Users\ermys\.gemini\config\skills\clean-code\SKILL.md`

## Requirements Summary (Phases 0 through 7)
- **Phase 0 — Baseline Safety & CI Agnostic Ratchet**:
  - Organize ~786 uncommitted modified/untracked files into atomic, descriptive domain commits (`git status` clean).
  - Create and activate CI ratchet gate (`scripts/agnostic-ratchet.mjs` and `config/agnostic-ratchet.json`) tracking vendor occurrences (`gemini`, `telegram`, etc.) outside adapter folders, ensuring counts never increase and strictly decrease.
  - Integrate `tsc --noEmit`, `scripts/ddd-boundary-check.mjs`, linting, and Jest test suite into pre-commit/CI verification.
- **Phase 1 — Configuration Separation: Secrets vs Behavior vs Dynamic Catalog**:
  - Reduce `.env.example` to <= 40 lines (strictly secrets/credentials and `ZAVORTH_HOME`).
  - Migrate behavioral config (voices, default models, channel flags, profiles) to `zavorth.yml`.
  - Convert model IDs from static env variables to dynamic catalog discovery.
  - Generalize `src/config/sections/providerConfig.ts` with Zod-validated `Record<string, ProviderSettings>` and reuse `src/providers/transports/RotatingKeyClient.ts` for generic key pooling.
- **Phase 2 — Deterministic Provider Resolution (Zero Silent Fallbacks)**:
  - Implement `ProviderResolutionLadderService` strictly enforcing: CLI flag > process env > config store > agent profile.
  - Throw explicit, typed `ProviderResolutionError` when credentials or configs are missing; eliminate all silent fallbacks (purge `|| 'gemini'`).
  - Open closed unions (`LiveProviderFamily` in `modelsConfig.ts:8`) to dynamic catalog validation.
  - Move provider-specific text/tool extraction into respective provider plugins/manifests.
- **Phase 3 — Universal Provider Engine: The Three Doors**:
  - Door 1 (Data): Extend existing discovery (`OpenAiCompatibleModelDiscoveryAdapter.ts` + `FetchCatalog.ts`) with TTL caching and startup refresh. Support custom OpenAI-compatible providers via config store (`zavorth provider add`) and support `stdio` protocol for local CLI runtimes.
  - Door 2 (Disk Typed Plugin SDK): Formalize Provider Plugin SDK based on existing seams (`ProviderPluginManifest`, `ProviderPluginSeam`, `TransportAdapter`). Enable loading plugins from disk (`ZAVORTH_HOME/plugins/providers/<id>/`) without touching core. Migrate existing built-in plugins to this SDK format.
  - Door 3 (Agent Authoring): Provide universal contract harness (extending `ZavorthProviderLiveValidationService`) and authoring flow (`zavorth provider author <id>`) where agent generates, tests against live endpoints, and validates plugins before registration.
- **Phase 4 — Unified Omnichannel Backbone**:
  - Evolve `ChannelGatewayRegistry` with `SurfacePlatformDescriptor` (capabilities, readiness probe, media support, message limits).
  - Eliminate CLI direct fetch bypass (`ZavorthCliChannelCommunicationSupport.ts`), routing all outbound messages through `CentralChannelRuntimeService`.
  - Eliminate static channel barrels (`src/gateways/channels/index.ts`) in favor of dynamic manifest-based self-registration.
  - Purge hardcoded channel regexes and surface defaults (`ConversationalAgent.ts`, `CanonicalPublicApiService.ts`, `ZavorthDoctorCheckRegistry.ts`).
- **Phase 5 — Transport Honesty & Delivery Ledger**:
  - Audit non-HTTP stub adapters (WhatsApp, Slack, Signal, Email); implement real opt-in transport or return explicit degraded telemetry (`DEGRADED: file-outbox only, no live bridge consumer`).
  - Introduce canonical `delivery_ledger` (queued -> sent / failed / pending) for all channels.
  - Implement `zavorth channels status` command reflecting live readiness and delivery confirmation.
- **Phase 6 — Production Truth & Demo Extraction**:
  - Relocate 51+ demo, scorecard, and mock evidence services from `src/services` to `devtools/` (with boundary checks preventing devtools from leaking into production).
  - Remove fake simulations (e.g. self-healing swarm mock patches).
  - Analyze dependency graph to remove orphaned, dead code and move loose markdown files to `docs/`.
  - Perform systematic naming sweep (eliminating cryptic marketing names, -new, v2, Part1/Part2, P0 suffixes).
- **Phase 7 — Unified Agnostic i18n & Single Public Facade**:
  - Unify the two existing localization stacks (`src/services/localization/` and `src/i18n/`) under a single public facade (`ZavorthI18nService`), leveraging 30+ locale catalog, RTL support, and on-demand LLM translation with disk persistence.
  - Purge hardcoded Brazilian Portuguese defaults (`pt-BR-AntonioNeural`, RSS feeds, prompt injection forcing Portuguese answers).
  - Enable dynamic locale detection (`ZAVORTH_LANG` > OS/Browser locale > EN fallback) and move channel-specific i18n files to respective channel adapter directories.

## Critical Invariants & Rules
- **DO NOT WRITE CODE DIRECTLY**: As pure orchestrator, decompose tasks, dispatch to specialists (implementers, reviewers, testers), monitor progress, and coordinate synthesis.
- **NEVER RUN RECURSIVE BATCH DELETIONS**: `rm -rf`, `Remove-Item -Recurse`, `rmdir /s /q` are strictly forbidden. Deletions must be atomic, isolated, verified.
- **FEATURE PRESERVATION**: Do not remove functional capabilities; preserve business logic.
- **CLEAN CODE**: 100% English-first. Strict typing (ZERO `any`). No dead code.
- **ATOMIC COMMITS**: Maintain git checkpoints before and after major operations.
- Maintain your `plan.md`, `progress.md`, and `BRIEFING.md` inside `c:\DEV WORKSPACE\Projetos\Zavorth\.agents\orchestrator_3\`.
- Regularly update `progress.md` so sentinel liveness checks succeed.
