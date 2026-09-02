## 2026-09-02T05:39:29Z

You are Worker M1 for the Zavorth project (Milestone 1: Runtime Resilience & Process Safety).

Working Directory: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m1/
Project Root: c:/DEV WORKSPACE/Projetos/Zavorth
Original Request: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md
Project Blueprint: c:/DEV WORKSPACE/Projetos/Zavorth/PROJECT.md
Survey Analysis: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_survey_1/analysis.md
Clean Code Standards: C:\Users\ermys\.gemini\config\skills\clean-code\SKILL.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Exclusively Owned Files to Create/Modify:
- `src/runtime/agents/ZavorthSubagentLifecycleSupervisor.ts`
- `src/execution/ZavorthProcessKillswitch.ts`
- `tests/runtime/agents/ZavorthSubagentLifecycleSupervisor.test.ts`
- `tests/execution/ZavorthProcessKillswitch.test.ts`

Requirements:
1. Implement R1 `ZavorthSubagentLifecycleSupervisor.ts` adhering strictly to the contract in PROJECT.md:
   - Heartbeat registration, periodic watchdog timer, configurable silence thresholds, status queries (`REGISTERED`, `RUNNING`, `STALLED`, `TIMED_OUT`, `KILLED`, `COMPLETED`, `FAILED`), hard deadline enforcement, termination callbacks, and clean disposal.
2. Implement R5 `ZavorthProcessKillswitch.ts` adhering strictly to the contract in PROJECT.md:
   - Cross-platform process tree discovery (`taskkill /T /F` on Windows, recursive tree / `pgrep` on Unix), active PID registry, graceful SIGTERM -> SIGKILL escalation with timeout, `emergencyStopAll`, robust error handling, zero external uninstalled dependencies.
3. Write comprehensive unit test suites in `tests/runtime/agents/ZavorthSubagentLifecycleSupervisor.test.ts` and `tests/execution/ZavorthProcessKillswitch.test.ts`.
4. Ensure 100% English-First codebase, zero `any` types, strict typing, clean comments, zero dead code.
5. Run your test suites via `npx jest tests/runtime/agents/ZavorthSubagentLifecycleSupervisor.test.ts tests/execution/ZavorthProcessKillswitch.test.ts --runInBand` and verify typechecking via `npm run runtime:check`.
6. Write your handoff report to `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m1/handoff.md` and send a message to parent with the results.
