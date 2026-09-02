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
