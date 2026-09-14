# Original User Request

## 2026-09-02T05:31:27Z

Implement, wire, and rigorously verify the 8 advanced architectural, resilience, and UI capabilities for Zavorth, ensuring 100% real core execution, production readiness, and strict adherence to clean-code standards (zero `any`, 100% English-first, zero mock facades, zero fragile regexes/keyword heuristics, language-agnostic logic).

Working directory: c:/DEV WORKSPACE/Projetos/Zavorth
Integrity mode: development

## Requirements

### R1. Subagent Lifecycle Supervisor with Deadlines & Heartbeats
Implement `src/runtime/agents/ZavorthSubagentLifecycleSupervisor.ts`:
- Enforces strict execution deadlines (`timeoutMs`), iteration turn budgets (`maxTurns`), and active heartbeat checks (`heartbeatIntervalMs`).
- Prevents subagent hanging/deadlock in Swarm; gracefully collects partial results and aborts stalled child runs without crashing the parent swarm.

### R2. Semantic & Structural Anti-Looping Circuit Breaker
Implement `src/runtime/governance/ZavorthToolLoopGuard.ts`:
- Tracks sliding window tool invocations.
- Detects repetitive or oscillating tool invocations using structural fingerprinting and semantic similarity rather than rigid string matching.
- Trips circuit breaker upon threshold breach, returning typed corrective steering hints for the LLM.

### R3. Multi-Provider Prompt Cache Boundary Optimizer
Implement `src/runtime/llm/ZavorthPromptCacheOptimizer.ts`:
- Analyzes and stabilizes prompt message segments into optimal cache-boundary tiers:
  1. Static system instruction prefixes.
  2. Immutable tool/schema definitions.
  3. Historical turns checkpoint.
  4. Dynamic user input.
- Emits provider-specific cache control markers (Anthropic `cache_control`, OpenAI prompt cache anchors, Gemini context caching).

### R4. Autonomous Experiential Skill Synthesizer
Implement `src/skills/ZavorthSkillLearningEngine.ts`:
- Ingests successful multi-turn execution traces from `ToolRegistry` and `CoreOrchestrator`.
- Synthesizes clean, reusable `SKILL.md` specifications with typed JSON schemas, procedural steps, and automated verification tests.
- Integrates with local `CapabilityRegistry` for dynamic registration and hot-reloading.

### R5. OS-Level E-Stop Process Tree Reaper
Implement `src/execution/ZavorthProcessKillswitch.ts`:
- Aggressive, reliable process tree termination across Windows (`taskkill /PID <pid> /T /F`) and POSIX (`process.kill(-pid, 'SIGKILL')`).
- Ensures zero zombie background processes and immediate release of OS file locks during task cancellation.

### R6. Interactive Split-Screen Canvas Workspace
Implement `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.tsx`:
- Split-screen workspace rendering live HTML/CSS previews, React components, markdown documents, and code artifacts.
- Controls: Split toggle, Live Sandbox runner, Fullscreen expand, and File Export, styled in Zavorth's dark luxury theme.

### R7. Universal Link & Media Unfurl Pipeline
Implement `src/services/media/ZavorthMediaUnfurlPipeline.ts`:
- Language-agnostic, multi-modal ingestion pipeline for URLs:
  - YouTube: extracts video metadata, timed transcripts, and chapter landmarks.
  - GitHub: extracts PR diffs, commits, and review discussions.
  - Web/PDF: extracts clean markdown text, tables, and document figures.
- Seamlessly feeds extracted context to LLM prompts and conversation timeline.

### R8. Agnostic "Z-Pack" Domain Marketplace & Generator
Implement `src/skills/packs/ZavorthPackGenerator.ts`:
- Programmatic and conversational generator for specialized domain packs (DevOps SRE, Growth, Security Auditor, Media Creator).
- Packages custom system prompts, specialized tools, workflow graphs, and automated evaluation rubrics into portable `.zpack` bundles.

## Acceptance Criteria

### Automated & Logic Verification
- [ ] Comprehensive test suites authored for each module in `tests/`:
  - `tests/runtime/ZavorthSubagentLifecycleSupervisor.test.ts`
  - `tests/runtime/ZavorthToolLoopGuard.test.ts`
  - `tests/runtime/ZavorthPromptCacheOptimizer.test.ts`
  - `tests/skills/ZavorthSkillLearningEngine.test.ts`
  - `tests/execution/ZavorthProcessKillswitch.test.ts`
  - `tests/services/ZavorthMediaUnfurlPipeline.test.ts`
  - `tests/skills/ZavorthPackGenerator.test.ts`
  - `tests/ai-gateway/ZavorthControlCanvasPanel.test.ts`
- [ ] 100% test pass rate across all new and baseline test suites via `npx jest`.
- [ ] Full TypeScript compilation passes with zero errors (`npx tsc --noEmit`).

### Production & Clean-Code Standards
- [ ] 100% English-First codebase (types, identifiers, comments, tests, commits).
- [ ] Strict typing policy: Zero `any` types.
- [ ] Zero mock facades: all modules wire into real underlying file systems, execution runtimes, and APIs.
- [ ] Resilient error handling and graceful degradation across all modules.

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

