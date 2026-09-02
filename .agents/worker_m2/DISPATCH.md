## 2026-09-02T05:39:29Z
You are Worker M2 for the Zavorth project (Milestone 2: Governance & LLM Cache Optimization).

Working Directory: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m2/
Project Root: c:/DEV WORKSPACE/Projetos/Zavorth
Original Request: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md
Project Blueprint: c:/DEV WORKSPACE/Projetos/Zavorth/PROJECT.md
Survey Analysis: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_survey_1/analysis.md
Clean Code Standards: C:\Users\ermys\.gemini\config\skills\clean-code\SKILL.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Exclusively Owned Files to Create/Modify:
- `src/runtime/governance/ZavorthToolLoopGuard.ts`
- `src/runtime/llm/ZavorthPromptCacheOptimizer.ts`
- `tests/runtime/governance/ZavorthToolLoopGuard.test.ts`
- `tests/runtime/llm/ZavorthPromptCacheOptimizer.test.ts`

Requirements:
1. Implement R2 `ZavorthToolLoopGuard.ts` adhering strictly to the contract in PROJECT.md:
   - Structural and semantic loop breaker, 3-state circuit breaker (`CLOSED`, `HALF_OPEN`, `OPEN`), cyclic sequence detection for periods 2 through 5 (e.g., A->B->A->B, A->B->C->A->B->C), normalized argument JSON comparison, token Jaccard similarity, and self-reflection guidance prompts.
2. Implement R3 `ZavorthPromptCacheOptimizer.ts` adhering strictly to the contract in PROJECT.md:
   - Multi-tier prompt cache boundary partitioner (Tier A: System Instruction, Tier B: Canonical Alphabetical Tools, Tier C: Static Knowledge, Tier D: Conversation History, Tier E: Ephemeral Turn).
   - Provider-specific formatting: Anthropic (`cache_control: { type: "ephemeral" }` breakpoints up to 4, honoring minimum token thresholds), OpenAI prefix stabilization, Google Gemini formatting.
   - Token estimation with `js-tiktoken` (or fallback token counter).
3. Write comprehensive unit test suites in `tests/runtime/governance/ZavorthToolLoopGuard.test.ts` and `tests/runtime/llm/ZavorthPromptCacheOptimizer.test.ts`.
4. Ensure 100% English-First codebase, zero `any` types, strict typing, clean comments, zero dead code.
5. Run your test suites via `npx jest tests/runtime/governance/ZavorthToolLoopGuard.test.ts tests/runtime/llm/ZavorthPromptCacheOptimizer.test.ts --runInBand` and verify typechecking via `npm run runtime:check`.
6. Write your handoff report to `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m2/handoff.md` and send a message to parent with the results.
