# Scope: Architectural Reorganization and Vendor-Agnostic Refactoring of Zavorth

## Architecture
This project refactors the Zavorth repository to be 100% vendor-agnostic, language-agnostic, and clean per `plan-implementation.md` and `AGENTS.md`.

```
+----------------------------------------------------------------------------------------------------+
|                                    PHASE 0: BASELINE SAFETY & CI RATCHET                            |
|  - Group ~786 uncommitted changes into atomic domain commits; clean git status                    |
|  - Create scripts/agnostic-ratchet.mjs & config/agnostic-ratchet.json (enforce downward ratchet)   |
|  - Pre-commit/CI verification: tsc --noEmit, ddd-boundary-check.mjs, lint, jest                   |
+----------------------------------------------------------------------------------------------------+
                                                   |
+--------------------------------------------------v--------------------------------------------------+
|                                    PHASE 1: CONFIGURATION SEPARATION                               |
|  - .env.example <= 40 lines (only secrets + ZAVORTH_HOME)                                          |
|  - Behavioral config migrated to zavorth.yml                                                       |
|  - Dynamic catalog discovery replaces static model envs                                            |
|  - Generalize providerConfig.ts (Record<string, ProviderSettings>) + RotatingKeyClient.ts reuse     |
+----------------------------------------------------------------------------------------------------+
                                                   |
+--------------------------------------------------v--------------------------------------------------+
|                                    PHASE 2: DETERMINISTIC PROVIDER RESOLUTION                      |
|  - ProviderResolutionLadderService (CLI flag > process env > config store > agent profile)          |
|  - Explicit ProviderResolutionError on missing credentials (purge all || 'gemini' silent fallbacks)|
|  - Open LiveProviderFamily union; dynamic catalog validation                                       |
|  - Extract text/tool-call parsing into provider plugins                                            |
+----------------------------------------------------------------------------------------------------+
                                                   |
+--------------------------------------------------v--------------------------------------------------+
|                                    PHASE 3: UNIVERSAL PROVIDER ENGINE (THE THREE DOORS)            |
|  - Door 1: Data discovery cache + zavorth provider add + stdio protocol for CLI runtimes           |
|  - Door 2: Disk typed Plugin SDK (ZAVORTH_HOME/plugins/providers/<id>/) + migrate built-ins         |
|  - Door 3: Universal contract harness + zavorth provider author <id> flow                          |
+----------------------------------------------------------------------------------------------------+
                                                   |
+--------------------------------------------------v--------------------------------------------------+
|                                    PHASE 4: UNIFIED OMNICHANNEL BACKBONE                           |
|  - SurfacePlatformDescriptor in ChannelGatewayRegistry (readiness probe, capabilities, limits)     |
|  - Eliminate CLI direct fetch bypass -> route all messages via CentralChannelRuntimeService         |
|  - Manifest-based channel self-registration (remove static index.ts barrel)                         |
|  - Purge hardcoded channel regexes & surface defaults                                              |
+----------------------------------------------------------------------------------------------------+
                                                   |
+--------------------------------------------------v--------------------------------------------------+
|                                    PHASE 5: TRANSPORT HONESTY & DELIVERY LEDGER                    |
|  - Audit stub adapters (WhatsApp, Slack, Signal, Email); real transport or honest DEGRADED telemetry|
|  - Canonical delivery_ledger (queued -> sent / failed / pending)                                   |
|  - zavorth channels status CLI command                                                             |
+----------------------------------------------------------------------------------------------------+
                                                   |
+--------------------------------------------------v--------------------------------------------------+
|                                    PHASE 6: PRODUCTION TRUTH & DEMO EXTRACTION                     |
|  - Relocate 51+ mock/scorecard services to devtools/ (with boundary check)                         |
|  - Remove fake simulations (e.g. self-healing swarm mock patches)                                   |
|  - Purge dead/orphaned code; move loose root markdown to docs/                                     |
|  - Systematic naming sweep (purge cryptic marketing, -new, v2, Part1/Part2, P0)                    |
+----------------------------------------------------------------------------------------------------+
                                                   |
+--------------------------------------------------v--------------------------------------------------+
|                                    PHASE 7: UNIFIED AGNOSTIC I18N & SINGLE FACADE                  |
|  - Unify dual i18n stacks under single public facade (ZavorthI18nService)                          |
|  - Purge hardcoded pt-BR defaults (voices, RSS feeds, forced prompt language)                      |
|  - Dynamic locale detection: ZAVORTH_LANG > OS/Browser locale > EN fallback                        |
+----------------------------------------------------------------------------------------------------+
```

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Baseline Git Clean & Domain Commits | Commit ~786 uncommitted files grouped by DDD domain | M0 | plan §1 |
| 2 | CI Agnostic Ratchet | scripts/agnostic-ratchet.mjs + config/agnostic-ratchet.json downward enforcement | M0 | plan §1 |
| 3 | Verification Gate Integration | Pre-commit/CI: tsc, ddd-boundary-check, lint, jest | M0 | plan §1 |
| 4 | Secret vs Behavior Separation | .env.example <= 40 lines; behavioral config to zavorth.yml | M1 | plan §2 |
| 5 | Generic Provider Settings & Key Pool | providerConfig.ts Record<string, ProviderSettings>, RotatingKeyClient | M1 | plan §2 |
| 6 | Dynamic Model Catalog Integration | Deprecate static *_MODEL envs in favor of dynamic discovery | M1 | plan §2 |
| 7 | Deterministic Provider Resolution Ladder | ProviderResolutionLadderService: CLI > env > config > profile | M2 | plan §3 |
| 8 | Zero Silent Fallbacks & Explicit Errors | ProviderResolutionError; purge all 'gemini' defaults | M2 | plan §3 |
| 9 | Open Provider Catalog & Manifest Extraction | Dynamic validation replacing LiveProviderFamily; plugin parsers | M2 | plan §3 |
| 10 | Door 1: Data Discovery & stdio Protocol | TTL cache for /v1/models; zavorth provider add; stdio runner | M3 | plan §4 |
| 11 | Door 2: Disk Typed Provider Plugin SDK | ZAVORTH_HOME/plugins/providers/<id>/; migrate 35 built-ins | M3 | plan §4 |
| 12 | Door 3: Agent Authoring & Contract Harness | zavorth provider author; universal contract harness gate | M3 | plan §4 |
| 13 | SurfacePlatformDescriptor Evolution | ChannelGatewayRegistry descriptor with capabilities and probes | M4 | plan §5 |
| 14 | CLI Direct Fetch Bypass Elimination | Route CLI telegram/outbound through CentralChannelRuntimeService | M4 | plan §5 |
| 15 | Dynamic Channel Self-Registration | Remove static channels/index.ts barrel in favor of dynamic registration | M4 | plan §5 |
| 16 | Channel Regex & Default Purge | Purge regexes and hardcoded 'telegram' defaults in agents/api/doctor | M4 | plan §5 |
| 17 | Stub Transport Audit & Honest Telemetry | Real opt-in transport or DEGRADED status (no fake sent) | M5 | plan §6 |
| 18 | Canonical Delivery Ledger & CLI Status | delivery_ledger (queued->sent/failed/pending) + channels status CLI | M5 | plan §6 |
| 19 | Relocate 51+ Demo/Evidence Services | Move demo/scorecard services to devtools/ with ddd-boundary enforcement | M6 | plan §7 |
| 20 | Remove Simulations & Clean Dead Code | Remove fake self-healing patch simulation; purge orphaned code; root docs | M6 | plan §7 |
| 21 | Systematic Naming Sweep | Remove legacy/marketing suffixes (-new, v2, Part1/Part2, P0) | M6 | plan §7 |
| 22 | Unified i18n Single Public Facade | Unify src/i18n and src/services/localization under ZavorthI18nService | M7 | plan §8 |
| 23 | Purge Hardcoded pt-BR Defaults | Dynamic locale detection, purge pt-BR audio defaults, news RSS, prompts | M7 | plan §8 |
| 24 | Final E2E Three-Agnostic Program Verification | Full verification: tsc, lint, jest, ddd-boundary, ratchet=0, E2E mock | M8 | plan §11 |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M0 | Phase 0 — Baseline Safety & CI Agnostic Ratchet | Domain commits, agnostic ratchet script & config, CI verification pipeline | none | IN_PROGRESS |
| M1 | Phase 1 — Config Separation: Secrets vs Behavior | .env.example <= 40 lines, zavorth.yml, dynamic catalog, providerConfig.ts | M0 | PLANNED |
| M2 | Phase 2 — Deterministic Provider Resolution | ProviderResolutionLadderService, zero silent fallbacks, open LiveProviderFamily | M1 | PLANNED |
| M3 | Phase 3 — Universal Provider Engine (The Three Doors) | Door 1 (Data/stdio), Door 2 (Disk Plugin SDK), Door 3 (Agent Authoring & Harness) | M2 | PLANNED |
| M4 | Phase 4 — Unified Omnichannel Backbone | SurfacePlatformDescriptor, eliminate CLI bypass, dynamic registration, purge regexes | M3 | PLANNED |
| M5 | Phase 5 — Transport Honesty & Delivery Ledger | Audit stubs, delivery_ledger, zavorth channels status | M4 | PLANNED |
| M6 | Phase 6 — Production Truth & Demo Extraction | Relocate 51+ demo services to devtools/, remove fake simulation, dead code purge | M5 | PLANNED |
| M7 | Phase 7 — Unified Agnostic i18n & Single Public Facade | ZavorthI18nService, purge pt-BR hardcoding, dynamic locale detection | M6 | PLANNED |
| M8 | Final Program Verification & E2E Acceptance | tsc, lint, jest, ddd-boundary, ratchet=0, three-agnostic verification | M7 | PLANNED |
