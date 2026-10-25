# Changelog

All notable changes to Zavorth will be documented in this file.

## [Unreleased]

### modes-and-security

- Unified mode system cutover complete: SecurityTier is the single permission axis everywhere — the legacy `OperationalMode` enum, `ModeManager` and `ModeGuard` are deleted; `SecurityTierGuard` enforces through the gateway, executors and terminal tools, fail-closed
- `GlobalTierState` replaces the ModeManager persistence: same state file, accepts both tier vocabularies (state written by older builds still boots), fail-closed fallback on unknown values
- Deletion was gated by proof, not waiting: an exhaustive equivalence matrix (every operation, classified tool, command pattern and request shape, across all four tiers, both guards on one lockstep source) passed before the legacy was removed; the suite now pins the guard's permanent behavioral contract
- The pure mode domain lives in `@zavorth/shared` (ModeSpec, registry, resolver, composer, capability catalog, switch service, authoring): the backend and the CLI consume one package — no duplicated mode system anywhere
- CLI agent invariants derive from the shared specs: plan derives from `core/plan`; compose derives from `core/orchestrator` — orchestrators delegate execution (direct shell denied non-relaxably) and write only plan/workflow artifacts; `core/orchestrator` now authorizes its write tool via the `write_plan_file` capability (previously listed without authorization)
- `/mode` reports and audit surfaces speak the tier vocabulary (execute, workspace); the frozen legacy tier names (READ_ONLY, WORKSPACE, BUILD, PRIVILEGED) keep working as authority aliases and in persisted state files
- Migration-era types renamed to their true roles: `ModeAuthority` (was LegacyAuthorityBridge), `ModeCommandAdapter` (was LegacyModeCommandAdapter), `TierSink` (was LegacyModeSink); divergence records now carry `globalTier`/`composedTier`

### review-council

- Native skill `review-council`: multi-reviewer governed review with isolated specialist lenses (correctness, security, regression, policy), a blind robustness reviewer without intent briefing, cross-verification against real code, refutation round on disagreement, and an approval-gated fix loop bounded to five rounds

### review-council-engine

- Council engine rides on the governed review runtime: `ReviewCouncilPlanner` compiles five read-only reviewer roles (correctness, security, regression, policy, blind robustness) and feeds them through the existing agent orchestrator, verifier, policy gate, and receipts
- `ReviewCouncilModelPolicy` resolves one model per lens without ever forcing a provider: pinned role model, then pinned council model, then automatic pick from the provider catalog; an unsatisfiable pin degrades to automatic selection and is reported, and a reviewer resolving to the author model is flagged as reduced independence
- `ReviewCouncilReconciler` merges independent flags on the same location into one group with raised confidence, queues a refutation challenge with counter-evidence when lenses disagree on severity or the verifier cannot confirm a finding, keeps every verification dismissal with its reason, and returns approve/revise on surviving critical or high groups
- Finding dedupe is now per reviewer: the same reviewer reporting twice collapses, while two reviewers flagging the same defect stay distinct so the reconciler can count the agreement instead of losing it
- Governed review requests accept an explicit agent plan, so councils and single reviewers share one pipeline

### native-intelligence-pack

- Fixed native pack catalog invisibility: the 19 pack skills now use slug frontmatter names, and pack name normalization slugifies display names so `catalogVisible` matches — pack snapshot moved from `attention` to `passed` (19/19 visible, activation ready)
- Aligned 12 curated skill manifests with the pack contract (`requiresPolicyBroker`, `receiptsRequired`) and refreshed the pack test contract version

### skill-system

- Skill frontmatter names are human input, not slugs: new `SkillNameNormalizer` pipeline derives the canonical slug (unicode-aware accent folding, separator collapsing, symbol/emoji stripping, idempotent for existing slugs) and preserves the declared text as `displayName` — writing `name: Code Review` just works
- Replaced the reject-on-non-slug schema with normalize-then-validate: only structurally unusable names fail, with an explicit reason; aliases normalize to unique slugs
- Loaders and the skill catalog carry `displayName` (search now matches declared names); pack matching reuses the canonical normalizer instead of a local duplicate
- Removed the legacy `SkillLoader` bridge class and its forwarders: the two universal-skill bridge scripts now construct `CanonicalSkillLoader`, closing the F4-3b unification invariant
- Removed 356 auto-generated `auto_*` skill folders from the curated native library (duplicate generated output of `AutoSkillGeneratorService`, zero unique content; the generator remains in code)

### skill-sources

- Unified the skill drawers into one connected system: one loader, one catalog, one behavior; drawers differ only by trust and precedence
- Source precedence is explicit and trust-ordered (trusted > review > blocked, declared order breaks ties); on a name collision the higher-precedence drawer wins, identical copies deduplicate silently, and a conflicting shadow is logged with both paths instead of silently overriding
- Removed the dead `nexus-core` source entry (empty drawer, blocked by the allowlist, zero contribution) and documented the unified model in `config/skill-sources.json`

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
