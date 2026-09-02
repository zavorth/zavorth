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
