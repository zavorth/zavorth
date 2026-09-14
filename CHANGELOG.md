# Changelog

All notable changes to Zavorth will be documented in this file.

## [Unreleased]

### learned-knowledge

- Learned Knowledge Plane flags, glossary, continuum inventory
- Conversation continuum capture on ConversationalAgent + AgentRun; tool `conversation_recall`
- CLI `zavorth knowledge status|recall|glossary|workflows`; health provider `conversation-continuum`
- Aliases `session_search` / `zavorth_session_search` retained; prefer `conversation_recall`
- Knowledge pillar — tool `knowledge_recall`, CLI `facts`/`consolidate` (preview-only), `/api/knowledge/*`, Control Knowledge card
- Health provider `knowledge-wiki`; promotion gate never silent-applies
- About you — `AboutYouService` snapshot, draft→approve store, CLI/API/Control, inject via `ZAVORTH_USER_MODEL=1`
- `LearnedKnowledgePlaneService` ranked pack + budgeted inject; CLI `knowledge pack`; API `/api/knowledge/pack`
- Learned Knowledge hub (4 cards) Control + Desktop; slash `/knowledge`; API `/api/knowledge/hub`; pt-BR i18n
- tenant path matrix, pillar forget, untrusted inject wrap, no-PII telemetry (`knowledge.*`)

### learning-loop

- Experience skill learning loop: multi-tool success → local skill drafts, reuse improves drafts, optional LLM procedure compact
- Feature flag `ZAVORTH_SKILL_LEARN_LOOP=0` disables drafts/nudges/inject without removing code
- CLI `zavorth learn` / `zavorth learning-loop`; chat `/learn`; smoke `npm run learning-loop:smoke`
- Isolated entry `src/services/experience-skill-learning/` for fast PR iteration
- learning-loop: i18n nudges (en/pt), reuse “N times” copy, rich status (promoted/top tools/last trigger), telemetry events, UI badge “N workflows learned”
- learning-loop: conservative defaults — no auto-install; `promote --dry-run` / `previewPromote` show destinations + SKILL.md preview without writing
- learning-loop: nudge cooldown on status (`ZAVORTH_SKILL_LEARN_NUDGE_COOLDOWN_MS`, default 15 min); home/status separates experience skill drafts (light plane) from preference/spine learning
- learning-loop: CLI/slash help + tips for forget, dry-run promote, and light-plane UX
- learning-loop: runtime recall — reuse score (`useCount`, `successCount`, `lastUsedAt`), score-sorted inject, full Procedure for similar goals
- learning-loop: promote writes `manifest.json` + optional `promoted-catalog.json` for SkillLoader discovery
- learning-loop: weekly metrics (draftsCreated / promotes / reuses) on status; `/learn run <id>` and CLI `run` surface governed procedure without tool execution
- learning-loop: cross-draft `search` (token FTS over title/tools/body) + light `buildUserLearningProfile` for agent inject

### model-runtime

- Canonical runtime unification: `CanonicalModelRuntime` contract; late-bound route resolution (provider/model/protocol/endpoint + `credentialRef`), single route receipt, failure taxonomy with actionable next steps
- Unified tool calling: capability policy (observed > catalog, confidence + TTL), validation boundary (declared names only, JSON repair, no fabrication), native/emulated identical normalized shape
- Official agent loop: per-round receipts + normalized `AgentTurnState` metrics; executor surfaces canonical route; `AgentLLMRuntime` is a facade (legacy cascade only via injected registries, usage-metriced)
- `RuntimeCompositionRoot`: one engine per process shared by CLI/desktop/dashboard/ACP/channels/bootstrap/services
- Gateway AI + external agents: `canonicalRoute` on certification, `TransportNegotiationPolicy` with visible `transportNotices` and canonical failure classification
- Resilience: bounded abort-aware backoff honoring Retry-After; per-provider circuit isolation; auth failures never hop providers
- Provider plugin seam (metadata + own client/protocol, capability declarations honored, credential refs only) — no new behavior env vars
- Diagnostics: `zavorth doctor model-runtime [--json]`, `ModelRuntimeDiagnosticsService` (route/capabilities/breakers/telemetry/per-surface metrics); docs: architecture + capabilities index + provider/troubleshooting runbooks + production checklist
- Native token streaming in the universal adapter (SSE for OpenAI-compatible, NDJSON for Ollama; reasoning deltas surfaced as stream metadata, visible failure on non-OK upstream) and canonical `responseFormat` enforcement via the structured-output boundary (JSON repair + schema validation, `malformed_response` on unrepairable output)
- Limitation close-out pass: live-canary `probe` capability evidence (resolver merges it over adapter/catalog guesses), bespoke non-HTTP transports routed canonically through the plugin seam (`protocol: bespoke`, URL-less route; Claude Agent SDK registered), `FallbackRouter` broken require fixed via static import, and E2E split into its own slow CI lane (`npm run test:ci:e2e`)
- Capability-plane integration pass: `execution.effort-route` now executes governed routes through `EffortRouteExecutorService` on `action.apply`; `SubagentDepthGate` is the single depth owner used by the subagent runtime; group channel turns carry participant attribution (`[Name]:` tags + roster metadata) through `CoreOrchestrator`; context-pressure telemetry recorded on every canonical runtime turn and surfaced in `zavorth doctor model-runtime`; revocable share links served by `GET /api/share/[token]`; wave-tagged `Onda4Tools` renamed to `CollaborationOpsTools` (English-first)

### Fixes

- Restored `isLatestSubagentReference` (stubbed to `false`, breaking the `latest`/`last` session shortcuts) and removed PT alias `ultimo` per language-agnostic doctrine
- Repaired systematically mojibake-corrupted `TelegramZavorthBridgeController` suite (committed `b`→`o` find-replace damage) and the `buildToolRegistry` import dropped by an orphan-cleanup commit
- `CompanionCore` mascot pose factory now rejects non-finite inputs (NaN leaked into renderer); stale suite re-targeted to the current animator API
- Telegram command bindings use a static import (runtime `await import` broke the CJS test lane); classification added for the new `cli.discover`/`cli.execute` node-host capabilities
- Stale expectations synced with intentional `c8030542b` dynamic-model behavior (Google GenAI model listing, Gemini TTS model id) and governed plugin unload confirmation; shared-state test pollution disabled via existing flags

## [2.0.0] - 2026-06-22

### Added — Agent Configuration (P0-P12)

- **Knowledge Injection** (`KNOWLEDGE.md` + `KnowledgeInjectionService`) — attach reference materials to agent context
- **Behavioral Rules** (`RULES.md` + `BehavioralRulesService`) — pattern-matched rules with severity levels (strict/prefer/suggest)
- **Tool Usage Policies** (`TOOL-POLICY.md` + `ToolPolicyService`) — fine-grained permissions (allow/ask/deny)
- **Domain Specialization** (`DOMAIN.md` + `DomainSpecializationService`) — 11 domains with intent-based resolution
- **Proactivity Policies** (`PROACTIVITY.md` + `ProactivityPolicyService`) — proactive behavior with quiet hours and severity
- **Error Handling Strategies** (`ERROR-HANDLING.md` + `ErrorHandlingService`) — per-category error recovery
- **Output Format Preferences** (`OUTPUT-FORMAT.md` + `OutputFormatService`) — response formatting per context
- **Workflow Templates** (`WORKFLOWS.md` + `WorkflowTemplateService`) — recurring task templates
- **Multi-Modal Preferences** (`MULTI-MODAL.md` + `MultiModalPreferencesService`) — modality usage preferences
- **Team Context** (`TEAM-CONTEXT.md` + `TeamContextService`) — team collaboration settings
- **Learning Style** (`LEARNING-STYLE.md` + `LearningStyleService`) — learning and explanation preferences
- **Time/Automation** (`TIME-AUTOMATION.md` + `TimeAutomationService`) — working hours and schedule

### Added — Setup Flow Improvements

- 4 new conditional setup questions (domain, learning-style, timezone, weekend-policy)
- Questions visibility-gated by experience profile (personal/creator see 8, developer sees 11, business/power see 12)
- CLI flags: `--domain`, `--learning-style`, `--timezone`, `--weekend-policy`

### Added — Trajectory Generation

- `ZavorthTrajectoryCaptureService` — real-time turn capture with tool stats and reasoning coverage
- `ZavorthBatchRunnerService` — parallel prompt processing with configurable concurrency
- Enhanced `ZavorthTrajectoryExportContract` with capture types
- CLI: `scripts/zavorth-trajectory.ts` with `--format`, `--batch`, `--stats`, `--export-path`
- Supports jsonl, sharegpt, alpaca formats with secret redaction

### Added — Skill Marketplace

- `ZavorthSkillMarketplaceService` — search, install, rate skills from `skill-library/native/`
- `config/marketplace-index.json` — 8 categories (dev, research, productivity, media, security, devops, communication, data)
- CLI: `scripts/zavorth-marketplace.ts` with list/search/install/info/rate/stats commands
- 6 tests passing

### Added — Brand

- Mascot the fox — visual identity, personality defined, brand guide created
- `docs/brand-guide.md` — visual identity, voice, colors, logo usage
- README rewritten with accessible language, comparison table, daily flow diagram

### Fixed

- PT→EN string assertions in 5 agent runtime tests (AgentRunServiceTrustSlider, AgentRunServiceUniversalIntentTrust, CoreMessageToolReconciliation, RunBudgetPolicy, ToolExposurePolicy)
- 10 pre-existing test failures (StateMachine, IntentRouter, GovernedReview, FabricCanary, SharedSurface x5, WebAppSurfaceRoute, SharedSurface.access)
- Race condition in `ZavorthBatchRunnerService` concurrent worker cursor
- Security: `persistToProjectDir` now requires approvalId
- Removed dead `escapeRegExp` functions from trajectory services

### Changed

- License: Proprietary → MIT
- Version: 1.1.0 → 2.0.0
- README: Technical manual → Accessible product page

## [1.1.0] - 2026-06-19

### Added

- Telegram controllers PT→EN migration with LLM intent classifier (Gemini)
- SQLCipher key rotation and unified coverage reports
