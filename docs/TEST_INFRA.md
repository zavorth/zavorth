# Zavorth Advanced Capabilities — Test Infrastructure & Architecture

## 1. Overview & Testing Philosophy

The Zavorth Advanced Capabilities test infrastructure provides rigorous, opaque-box, end-to-end integration and resilience testing for the 8 core architectural systems (R1 through R8).

### Core Principles
- **Opaque-Box E2E Testing**: Tests validate real system behaviors through public interface contracts and observable side effects, treating modules as black/opaque boxes without relying on internal private state or mocking facades.
- **Zero Mock Facades**: Tests wire into real underlying file systems, OS process controls, AST parsers, Zod validators, JSZip archives, and JSDOM/Readability pipelines.
- **Strict Typing Policy (Zero `any`)**: All test fixtures, inputs, assertions, and harness structures are 100% strictly typed TypeScript.
- **English-First (EN-First)**: 100% of test descriptions, variable names, assertions, and error messages are written in English.
- **Progressive Testability & Isolation**: Each test suite manages its own state, sets up isolated temporary workspaces, and cleans up artifacts upon completion.

---

## 2. 4-Tier Test Architecture

The E2E integration test suite (`tests/e2e/ZavorthAdvancedCapabilitiesE2E.test.ts`) is structured into 4 distinct verification tiers:

```
+---------------------------------------------------------------------------------------+
|                                    TIER 4: REAL-WORLD SCENARIOS                       |
|   End-to-End Autonomous Agent Lifecycle (Supervisor + LoopGuard + Cache + Skills)      |
+---------------------------------------------------------------------------------------+
                                            ^
                                            |
+---------------------------------------------------------------------------------------+
|                             TIER 3: CROSS-FEATURE INTERACTIONS                        |
|  - Supervisor (R1) + Process Killswitch (R5)     - LoopGuard (R2) + PromptCache (R3)  |
|  - SkillEngine (R4) + PackGenerator (R8)         - MediaUnfurl (R7) + Canvas (R6)     |
+---------------------------------------------------------------------------------------+
                                            ^
                                            |
+---------------------------------------------------------------------------------------+
|                            TIER 2: BOUNDARY & CORNER CASES                            |
|  - Zero/negative deadlines   - Huge prompt payloads (>100k)   - Cyclic loops (len > 5)|
|  - SSRF evasion (IPv6, hex)  - Corrupted .zpack / Traversal   - Malformed HTML/PDF    |
+---------------------------------------------------------------------------------------+
                                            ^
                                            |
+---------------------------------------------------------------------------------------+
|                              TIER 1: FEATURE COVERAGE (R1 - R8)                       |
|  R1: Supervisor  | R2: LoopGuard  | R3: PromptCache  | R4: SkillEngine                |
|  R5: Killswitch  | R6: Canvas     | R7: MediaUnfurl  | R8: PackGenerator              |
+---------------------------------------------------------------------------------------+
```

### Tier Descriptions
1. **Tier 1: Feature Coverage (R1 - R8)**
   - Complete primary behavior (happy-path) validation across all 8 capability modules.
   - Verifies compliance with interfaces defined in `PROJECT.md`.
2. **Tier 2: Boundary & Corner Cases**
   - Stress conditions, zero/negative bounds, oversized payloads, cyclic sequences with periods > 5.
   - Security evasion attempts: SSRF bypasses, directory traversal in archives, corrupted data buffers.
3. **Tier 3: Cross-Feature Interactions**
   - Multi-module composite workflows:
     * *R1 Supervisor + R5 Killswitch*: Automated reaping of OS child processes when a subagent times out or is killed.
     * *R2 LoopGuard + R3 PromptCache*: Circuit breaker reflection injection into dynamic prompt tiers while preserving static cached tiers.
     * *R4 SkillLearningEngine + R8 PackGenerator*: Synthesis of experiential trajectory into `.zpack` distribution package.
     * *R7 MediaUnfurl + R6 CanvasPanel*: Rich web media ingestion projected into split-screen interactive markdown and artifacts tabs.
4. **Tier 4: Real-World Scenarios**
   - Multi-turn autonomous agent execution simulating full mission lifecycle: supervisor governance, external research unfurling, loop prevention, multi-tier prompt caching, experiential skill extraction, packaging, and clean process termination.

---

## 3. Feature Inventory & Coverage Matrix

| Capability ID | Feature Name | Source Module | Primary Contract Interface | Coverage Tiers |
|---|---|---|---|---|
| **R1** | Subagent Lifecycle Supervisor | `src/runtime/agents/ZavorthSubagentLifecycleSupervisor.ts` | `ISubagentLifecycleSupervisor` | T1, T2, T3, T4 |
| **R2** | Anti-Looping Circuit Breaker | `src/runtime/governance/ZavorthToolLoopGuard.ts` | `IToolLoopGuard` | T1, T2, T3, T4 |
| **R3** | Multi-Provider Prompt Cache Optimizer | `src/runtime/llm/ZavorthPromptCacheOptimizer.ts` | `IPromptCacheOptimizer` | T1, T2, T3, T4 |
| **R4** | Autonomous Skill Learning Engine | `src/skills/ZavorthSkillLearningEngine.ts` | `ISkillLearningEngine` | T1, T2, T3, T4 |
| **R5** | OS Process Tree Reaper & Killswitch | `src/execution/ZavorthProcessKillswitch.ts` | `IProcessKillswitch` | T1, T2, T3, T4 |
| **R6** | Interactive Split-Screen Canvas Panel | `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.tsx` | `CanvasPanelProps` | T1, T2, T3, T4 |
| **R7** | Universal Media Unfurl Pipeline | `src/services/media/ZavorthMediaUnfurlPipeline.ts` | `IMediaUnfurlPipeline` | T1, T2, T3, T4 |
| **R8** | Agnostic Z-Pack Marketplace & Generator | `src/skills/packs/ZavorthPackGenerator.ts` | `IPackGenerator` | T1, T2, T3, T4 |

---

## 4. Test Runner Commands & Verification Procedures

### Running the E2E Test Suite
To execute the comprehensive 4-tier E2E test suite:
```powershell
npx jest tests/e2e/ZavorthAdvancedCapabilitiesE2E.test.ts --runInBand
```

### Running Unit Test Suites for Individual Capabilities
```powershell
# R1 & R5: Runtime Resilience & Process Safety
npx jest tests/runtime/agents/ZavorthSubagentLifecycleSupervisor.test.ts tests/execution/ZavorthProcessKillswitch.test.ts --runInBand

# R2 & R3: Governance & Prompt Cache Optimization
npx jest tests/runtime/governance/ZavorthToolLoopGuard.test.ts tests/runtime/llm/ZavorthPromptCacheOptimizer.test.ts --runInBand

# R4 & R8: Skill Learning Engine & Z-Pack Generator
npx jest tests/skills/ZavorthSkillLearningEngine.test.ts tests/skills/packs/ZavorthPackGenerator.test.ts --runInBand

# R7: Media Unfurl Pipeline
npx jest tests/services/media/ZavorthMediaUnfurlPipeline.test.ts --runInBand

# R6: Interactive Canvas Panel
npx jest tests/ai-gateway/zavorthControl/ZavorthControlCanvasPanel.test.ts --runInBand
```

### TypeScript Compilation & Type Safety Gate
```powershell
npm run runtime:check
```
*(Executes `tsc --noEmit` with 8GB heap allocation across the full project).*

---

## 5. Fixture & Test Environment Strategy

- **Isolated Temporary Workspaces**: File-based operations (skill exports, `.zpack` generation, SQLite database caching) use isolated temporary directories under `os.tmpdir()` cleaned up in `afterEach` / `afterAll` blocks.
- **Server-Side Render (SSR) Verification**: UI components are tested using React 19 SSR `renderToStaticMarkup` with mock DOM guards, verifying that components render cleanly without requiring full browser engines or jsdom browser emulation.
- **Deterministic Process Simulations**: Process tree tests spawn native node child processes (e.g. `node -e "setTimeout(()=>{}, 30000)"`) to test real PID tracking and SIGTERM/SIGKILL termination without affecting host system stability.
- **Adversarial Security Payloads**: Tests include real malicious patterns: SSRF IP encodings, zip slip directory traversals, huge recursive loops, and credential exposure trajectories.
