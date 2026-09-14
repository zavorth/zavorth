# Original User Request

## Initial Request — 2026-09-02T05:31:59Z

You are the Project Orchestrator for the Zavorth project.

Your Working Directory: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/orchestrator
Project Root: c:/DEV WORKSPACE/Projetos/Zavorth
Authoritative Request File: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md

Mission:
Implement, wire, and rigorously verify the 8 advanced architectural, resilience, and UI capabilities for Zavorth:
R1. Subagent Lifecycle Supervisor with Deadlines & Heartbeats (`src/runtime/agents/ZavorthSubagentLifecycleSupervisor.ts`)
R2. Semantic & Structural Anti-Looping Circuit Breaker (`src/runtime/governance/ZavorthToolLoopGuard.ts`)
R3. Multi-Provider Prompt Cache Boundary Optimizer (`src/runtime/llm/ZavorthPromptCacheOptimizer.ts`)
R4. Autonomous Experiential Skill Synthesizer (`src/skills/ZavorthSkillLearningEngine.ts`)
R5. OS-Level E-Stop Process Tree Reaper (`src/execution/ZavorthProcessKillswitch.ts`)
R6. Interactive Split-Screen Canvas Workspace (`src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.tsx`)
R7. Universal Link & Media Unfurl Pipeline (`src/services/media/ZavorthMediaUnfurlPipeline.ts`)
R8. Agnostic "Z-Pack" Domain Marketplace & Generator (`src/skills/packs/ZavorthPackGenerator.ts`)

Mandatory Clean Code & Quality Standards:
- Read and adhere to the Clean Code Skill at C:\Users\ermys\.gemini\config\skills\clean-code\SKILL.md and user global rules in AGENTS.md.
- 100% English-First codebase (types, identifiers, comments, tests, commits).
- Strict typing policy: ZERO `any` types.
- Zero mock facades: all modules must wire into real underlying file systems, execution runtimes, and APIs.
- Comprehensive test suites in `tests/` for all 8 modules.
- 100% test pass rate across new and baseline test suites via `npx jest`.
- Full TypeScript compilation passes with zero errors (`npx tsc --noEmit`).

Operational Instructions:
- Maintain your `plan.md`, `progress.md`, and `BRIEFING.md` inside `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/orchestrator/`.
- Decompose, dispatch to specialist subagents (implementers, reviewers, testers), monitor progress, and coordinate until completion.
- When done, ensure all tests pass and `npx tsc --noEmit` succeeds, then deliver your completion report and handoff.md.

## 2026-09-14T02:20:54Z

Implement the complete 4-pillar architectural evolution of Zavorth following implementation_plan.md to the letter in c:/DEV WORKSPACE/Projetos/Zavorth, ensuring 100% language-agnostic logic, zero hardcoded UI strings, zero regex for intent, cryptographic anti-TOCTOU, living personas, polyglot dynamic code mode, and universal background task plane. Working directory: c:/DEV WORKSPACE/Projetos/Zavorth. Integrity mode: development.

## 2026-09-14T17:54:55Z

# Teamwork Project Prompt

Complete architectural reorganization and vendor-agnostic refactoring of the Zavorth repository, executing Phases 0 through 7 (with Phase 8 conditional) in strict sequence according to C:\Users\ermys\Downloads\plan-implementation.md and repository guidelines in AGENTS.md.

Working directory: c:\DEV WORKSPACE\Projetos\Zavorth
Integrity mode: development

## Requirements

### R1. Phase 0 — Baseline Safety & CI Agnostic Ratchet
- Organize the ~786 uncommitted modified/untracked files into atomic, descriptive domain commits (git status clean).
- Create and activate the CI ratchet gate (scripts/agnostic-ratchet.mjs and config/agnostic-ratchet.json) tracking vendor occurrences (gemini, telegram, etc.) outside adapter folders, ensuring counts never increase and strictly decrease.
- Integrate typecheck (tsc --noEmit), ddd-boundary-check.mjs, linting, and Jest test suite into the pre-commit/CI verification.

### R2. Phase 1 — Configuration Separation: Secrets vs Behavior vs Dynamic Catalog
- Reduce .env.example to <= 40 lines (strictly secrets/credentials and ZAVORTH_HOME).
- Migrate behavioral configuration (voices, default models, channel flags, profiles) to zavorth.yml.
- Convert model IDs from static env variables to dynamic catalog discovery.
- Generalize src/config/sections/providerConfig.ts with Zod-validated Record<string, ProviderSettings> and reuse src/providers/transports/RotatingKeyClient.ts for generic key pooling.

### R3. Phase 2 — Deterministic Provider Resolution (Zero Silent Fallbacks)
- Implement ProviderResolutionLadderService strictly enforcing: CLI flag > process env > config store > agent profile.
- Throw explicit, typed ProviderResolutionError when credentials or configs are missing; eliminate all silent fallbacks (purge || 'gemini').
- Open closed unions (LiveProviderFamily in modelsConfig.ts:8) to dynamic catalog validation.
- Move provider-specific text/tool extraction into respective provider plugins/manifests.

### R4. Phase 3 — Universal Provider Engine: The Three Doors
- Door 1 (Data): Extend existing discovery (OpenAiCompatibleModelDiscoveryAdapter.ts + FetchCatalog.ts) with TTL caching and startup refresh. Support custom OpenAI-compatible providers via config store (zavorth provider add) and support the stdio protocol for local CLI runtimes.
- Door 2 (Disk Typed Plugin SDK): Formalize the Provider Plugin SDK based on existing seams (ProviderPluginManifest, ProviderPluginSeam, TransportAdapter). Enable loading plugins from disk (ZAVORTH_HOME/plugins/providers/<id>/) without touching the core. Migrate existing built-in plugins to this SDK format.
- Door 3 (Agent Authoring): Provide a universal contract harness (extending ZavorthProviderLiveValidationService) and authoring flow (zavorth provider author <id>) where the agent generates, tests against live endpoints, and validates plugins before registration.

### R5. Phase 4 — Unified Omnichannel Backbone
- Evolve ChannelGatewayRegistry with SurfacePlatformDescriptor (capabilities, readiness probe, media support, message limits).
- Eliminate CLI direct fetch bypass (ZavorthCliChannelCommunicationSupport.ts), routing all outbound messages through CentralChannelRuntimeService.
- Eliminate static channel barrels (src/gateways/channels/index.ts) in favor of dynamic manifest-based self-registration.
- Purge hardcoded channel regexes and surface defaults (ConversationalAgent.ts, CanonicalPublicApiService.ts, ZavorthDoctorCheckRegistry.ts).

### R6. Phase 5 — Transport Honesty & Delivery Ledger
- Audit non-HTTP stub adapters (WhatsApp, Slack, Signal, Email); implement real opt-in transport or return explicit degraded telemetry (DEGRADED: file-outbox only, no live bridge consumer).
- Introduce a canonical delivery_ledger (queued -> sent / failed / pending) for all channels.
- Implement zavorth channels status command reflecting live readiness and delivery confirmation.

### R7. Phase 6 — Production Truth & Demo Extraction
- Relocate 51+ demo, scorecard, and mock evidence services from src/services to devtools/ (with boundary checks preventing devtools from leaking into production).
- Remove fake simulations (e.g. self-healing swarm mock patches).
- Analyze dependency graph to remove orphaned, dead code and move loose markdown files to docs/.
- Perform systematic naming sweep (eliminating cryptic marketing names, -new, v2, Part1/Part2, P0 suffixes).

### R8. Phase 7 — Unified Agnostic i18n & Single Public Facade
- Unify the two existing localization stacks (src/services/localization/ and src/i18n/) under a single public facade (ZavorthI18nService), leveraging the 30+ locale catalog, RTL support, and on-demand LLM translation with disk persistence.
- Purge hardcoded Brazilian Portuguese defaults (pt-BR-AntonioNeural, RSS feeds, prompt injection forcing Portuguese answers).
- Enable dynamic locale detection (ZAVORTH_LANG > OS/Browser locale > EN fallback) and move channel-specific i18n files to their respective channel adapter directories.

## Acceptance Criteria

### Automated Quality Gates
- [ ] npx tsc --noEmit completes with 0 errors across the entire repository.
- [ ] node scripts/ddd-boundary-check.mjs passes with 0 boundary violations.
- [ ] Full Jest test suite passes without regressions.
- [ ] CI Ratchet reports exactly 0 occurrences of vendor names (gemini, telegram) outside adapter directories.

### Architecture & Hygiene
- [ ] Zero silent fallbacks to Gemini or any default vendor when credentials/configs are missing.
- [ ] All message sending paths (CLI, Telegram, other channels) route through CentralChannelRuntimeService.
- [ ] .env.example contains only credentials and ZAVORTH_HOME (<= 40 lines).
- [ ] Zero dead code, no batch recursive deletions (rm -rf / Remove-Item -Recurse), and strict preservation of existing capabilities.
- [ ] 100% of code, comments, commit messages, and documentation in English (EN-First).
- [ ] Single public translation facade operational, with git grep "pt-BR" src/ -- ':(exclude)i18n' returning 0.

