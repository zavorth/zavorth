# Plan: Zavorth 8 Advanced Capabilities

## Overview
Implement, wire, and verify 8 advanced capabilities in Zavorth:
1. R1: Subagent Lifecycle Supervisor with Deadlines & Heartbeats (`src/runtime/agents/ZavorthSubagentLifecycleSupervisor.ts`)
2. R2: Semantic & Structural Anti-Looping Circuit Breaker (`src/runtime/governance/ZavorthToolLoopGuard.ts`)
3. R3: Multi-Provider Prompt Cache Boundary Optimizer (`src/runtime/llm/ZavorthPromptCacheOptimizer.ts`)
4. R4: Autonomous Experiential Skill Synthesizer (`src/skills/ZavorthSkillLearningEngine.ts`)
5. R5: OS-Level E-Stop Process Tree Reaper (`src/execution/ZavorthProcessKillswitch.ts`)
6. R6: Interactive Split-Screen Canvas Workspace (`src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.tsx`)
7. R7: Universal Link & Media Unfurl Pipeline (`src/services/media/ZavorthMediaUnfurlPipeline.ts`)
8. R8: Agnostic "Z-Pack" Domain Marketplace & Generator (`src/skills/packs/ZavorthPackGenerator.ts`)

## Execution Strategy
1. **Phase 0: Survey**:
   - Spawn 3 Explorers to investigate current codebase structure, existing runtime/execution/skills/governance/media/ui files, build & test infrastructure (`package.json`, `tsconfig.json`, `jest.config.js`), and existing conventions.
2. **Phase 1: Project Blueprint (`PROJECT.md`)**:
   - Synthesize survey findings into detailed architecture, interfaces, feature inventory, milestones, and code layout.
3. **Phase 2: Milestone Decomposition & Subagent Execution**:
   - Subagents for R1-R8 implementation, testing, review, challenge, and forensic audit.
4. **Phase 3: Integration & Final Verification**:
   - Ensure all unit & integration tests pass with 100% rate (`npx jest`), and TypeScript check (`npx tsc --noEmit`) passes cleanly with zero errors.
