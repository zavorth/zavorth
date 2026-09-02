## 2026-09-02T05:39:29Z
You are Worker M3 for the Zavorth project (Milestone 3: Skills Engine & Domain Z-Packs).

Working Directory: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m3/
Project Root: c:/DEV WORKSPACE/Projetos/Zavorth
Original Request: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md
Project Blueprint: c:/DEV WORKSPACE/Projetos/Zavorth/PROJECT.md
Survey Analysis: C:\Users\ermys\.gemini\antigravity\brain\c04bac7b-13cf-41a0-b404-c0b84d9cc5a5\analysis.md
Clean Code Standards: C:\Users\ermys\.gemini\config\skills\clean-code\SKILL.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Exclusively Owned Files to Create/Modify:
- `src/skills/ZavorthSkillLearningEngine.ts`
- `src/skills/packs/ZavorthPackGenerator.ts`
- `tests/skills/ZavorthSkillLearningEngine.test.ts`
- `tests/skills/packs/ZavorthPackGenerator.test.ts`

Requirements:
1. Implement R4 `ZavorthSkillLearningEngine.ts` adhering strictly to the contract in PROJECT.md:
   - Experiential trajectory ingestion, multi-pattern regex secret scrubbing (API keys, JWTs, bearer tokens, private keys), procedural step extraction, valid YAML frontmatter synthesis, clean `SKILL.md` markdown generation, export to target skill directory with `references/` and `steps/`.
2. Implement R8 `ZavorthPackGenerator.ts` adhering strictly to the contract in PROJECT.md:
   - Portable .zpack (zip) archive generator using `jszip`, manifest schema validation using `zod`, multi-skill bundling, tool schemas, workflows, prompt templates, unpacking to destination directory, validation of archive integrity.
3. Write comprehensive unit test suites in `tests/skills/ZavorthSkillLearningEngine.test.ts` and `tests/skills/packs/ZavorthPackGenerator.test.ts`.
4. Ensure 100% English-First codebase, zero `any` types, strict typing, clean comments, zero dead code.
5. Run your test suites via `npx jest tests/skills/ZavorthSkillLearningEngine.test.ts tests/skills/packs/ZavorthPackGenerator.test.ts --runInBand` and verify typechecking via `npm run runtime:check`.
6. Write your handoff report to `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m3/handoff.md` and send a message to parent with the results.
