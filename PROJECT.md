# Project: Zavorth 8 Advanced Capabilities

## Architecture
The Zavorth core architecture is modular, strictly typed (TypeScript, zero `any`), English-First, and provider-agnostic. The 8 advanced capabilities augment the runtime, governance, execution, intelligence, media, and operator control plane:

```
+---------------------------------------------------------------------------------------+
|                                    OPERATOR UI PLANE                                  |
|   ZavorthControlSurfaces <---> ZavorthControlCanvasPanel (R6: Split-Screen Canvas)   |
|   (Code Editor | Markdown Live Preview | Diff Viewer | Node Map | Artifacts | Logs)   |
+-------------------------------------------+-------------------------------------------+
                                            |
+-------------------------------------------v-------------------------------------------+
|                                RUNTIME & GOVERNANCE LAYER                             |
|  - ZavorthSubagentLifecycleSupervisor (R1): Heartbeats, silence timers & hard limits   |
|  - ZavorthToolLoopGuard (R2): Structural & semantic cyclic loop breaker (CLOSED/OPEN) |
|  - ZavorthPromptCacheOptimizer (R3): Multi-tier prompt cache boundary partitioner    |
|  - ZavorthProcessKillswitch (R5): Cross-platform OS process tree discovery & reaper  |
+-------------------------------------------+-------------------------------------------+
                                            |
+-------------------------------------------v-------------------------------------------+
|                            SKILLS, MEDIA & PACK ECOSYSTEM                             |
|  - ZavorthSkillLearningEngine (R4): Trajectory scrubber, pattern miner & SKILL.md gen  |
|  - ZavorthMediaUnfurlPipeline (R7): SSRF-safe OpenGraph/Readability/PDF dual format   |
|  - ZavorthPackGenerator (R8): Portable .zpack multi-skill marketplace bundle builder  |
+---------------------------------------------------------------------------------------+
```

## Feature Inventory
| # | Feature | Description | Milestone | Status |
|---|---------|-------------|-----------|--------|
| 1 | R1: Subagent Lifecycle Supervisor | Supervisor with watchdog interval, heartbeat registration, silence thresholds, status queries, and hard deadlines | M1 | DONE |
| 2 | R2: Anti-Looping Circuit Breaker | 3-state circuit breaker (`CLOSED`, `HALF_OPEN`, `OPEN`), cyclic sequence detection (periods 2-5), Jaccard similarity & reflection generator | M2 | DONE |
| 3 | R3: Prompt Cache Optimizer | Multi-tier prompt cache boundary partitioner (System, Tools, Knowledge, History, Ephemeral) for Anthropic, OpenAI, and Gemini | M2 | DONE |
| 4 | R4: Skill Learning Engine | Experiential trajectory ingestion, secret scrubbing, step extraction, YAML frontmatter synthesis, and SKILL.md packaging | M3 | DONE |
| 5 | R5: Process Killswitch & Tree Reaper | OS-level cross-platform process tree discovery, PID registry, graceful SIGTERM -> SIGKILL escalation, and emergency stop | M1 | DONE |
| 6 | R6: Interactive Canvas Panel | Split-screen React workspace component with 6 tabs (Editor, Markdown, Diff, Node Map, Artifacts, Logs) and responsive layout | M5 | DONE |
| 7 | R7: Media Unfurl Pipeline | SSRF-safe URL unfurler, HTML OpenGraph/Readability extraction, PDF text extraction, SQLite/memory cache, and dual LLM/UI format | M4 | DONE |
| 8 | R8: Agnostic Z-Pack Generator | Domain marketplace pack generator, .zpack zip packaging, schema validation, skill/tool/workflow bundling, and unpacker | M3 | DONE |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Runtime Resilience & Process Safety | R1 (Lifecycle Supervisor) & R5 (Process Killswitch) | none | DONE |
| M2 | Governance & LLM Cache Optimization | R2 (Tool Loop Guard) & R3 (Prompt Cache Optimizer) | none | DONE |
| M3 | Skills Engine & Domain Z-Packs | R4 (Skill Learning Engine) & R8 (Z-Pack Generator) | none | DONE |
| M4 | Universal Media Unfurl Pipeline | R7 (Media Unfurl Pipeline) | none | DONE |
| M5 | Interactive Canvas Workspace UI | R6 (ZavorthControlCanvasPanel + UI integration + i18n fix) | none | DONE |
| M6 | Comprehensive E2E Testing Suite | Tiers 1-4 Opaque-box E2E Integration Suite & `TEST_READY.md` | M1-M5 | DONE |
| M7 | E2E Verification & Forensic Integrity Gate | Full test suite execution (100% pass), tsc verification & forensic audit | M6 | DONE |

## Code Layout & Verified Artifacts
- `src/runtime/agents/ZavorthSubagentLifecycleSupervisor.ts` & `tests/runtime/agents/ZavorthSubagentLifecycleSupervisor.test.ts`
- `src/execution/ZavorthProcessKillswitch.ts` & `tests/execution/ZavorthProcessKillswitch.test.ts`
- `src/runtime/governance/ZavorthToolLoopGuard.ts` & `tests/runtime/governance/ZavorthToolLoopGuard.test.ts`
- `src/runtime/llm/ZavorthPromptCacheOptimizer.ts` & `tests/runtime/llm/ZavorthPromptCacheOptimizer.test.ts`
- `src/skills/ZavorthSkillLearningEngine.ts` & `tests/skills/ZavorthSkillLearningEngine.test.ts`
- `src/skills/packs/ZavorthPackGenerator.ts` & `tests/skills/packs/ZavorthPackGenerator.test.ts`
- `src/services/media/ZavorthMediaUnfurlPipeline.ts` & `tests/services/media/ZavorthMediaUnfurlPipeline.test.ts`
- `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.tsx`
- `src/ai-gateway/app/(zavorthControl)/control/ZavorthControlSurfaces.tsx`
- `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/useZavorthControlOperatorWorkbench.ts`
- `tests/ai-gateway/zavorthControl/ZavorthControlCanvasPanel.test.ts`
- `tests/e2e/ZavorthAdvancedCapabilitiesE2E.test.ts`
- `TEST_INFRA.md` & `TEST_READY.md`
