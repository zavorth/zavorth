# Worker M5 Dispatch

## 2026-09-02T05:39:29Z

### User Request / Assignment
You are Worker M5 for the Zavorth project (Milestone 5: Interactive Split-Screen Canvas Workspace UI).

Working Directory: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m5/
Project Root: c:/DEV WORKSPACE/Projetos/Zavorth
Original Request: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md
Project Blueprint: c:/DEV WORKSPACE/Projetos/Zavorth/PROJECT.md
Survey Analysis: c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_survey_3/analysis.md
Clean Code Standards: C:\Users\ermys\.gemini\config\skills\clean-code\SKILL.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Exclusively Owned Files to Create/Modify:
- `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.tsx`
- `src/ai-gateway/app/(zavorthControl)/control/ZavorthControlSurfaces.tsx`
- `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/useZavorthControlOperatorWorkbench.ts`
- `tests/ai-gateway/zavorthControl/ZavorthControlCanvasPanel.test.ts`

Requirements:
1. Implement R6 `ZavorthControlCanvasPanel.tsx` adhering strictly to the contract in PROJECT.md:
   - Resizable split-pane interactive canvas component with 6 tab modes:
     1. Code / Editor (with line numbers, syntax/copy, and terminal runner tray)
     2. Markdown Live Preview (with table & checklist formatting)
     3. Unified & Split Diff Viewer (with hunk actions)
     4. 2D Spatial Node Map (projecting control plane entities & diagrams)
     5. Session Artifacts Drawer (with instant previews & download)
     6. Execution Logs (with audit trace)
   - Wire `ZavorthControlCanvasPanel` into `CanvasSurface` in `src/ai-gateway/app/(zavorthControl)/control/ZavorthControlSurfaces.tsx`.
   - Sanitize Portuguese string in `useZavorthControlOperatorWorkbench.ts` (`nextAction: 'Open full readiness'`).
2. Write comprehensive unit test suite in `tests/ai-gateway/zavorthControl/ZavorthControlCanvasPanel.test.ts` (using `react-dom/server` `renderToStaticMarkup` or `@testing-library/react` to test JSX structure, tabs, and props).
3. Ensure 100% English-First codebase, zero `any` types, strict typing, clean comments, zero dead code.
4. Run your test suite via `npx jest tests/ai-gateway/zavorthControl/ZavorthControlCanvasPanel.test.ts --runInBand` and verify typechecking via `npm run runtime:check`.
5. Write your handoff report to `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m5/handoff.md` and send a message to parent with the results.
