## 2026-09-02T03:31:25Z
You are worker_m2, an expert frontend engineer.
Your working directory is c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m2.
Skill available: C:\Users\ermys\.gemini\config\skills\clean-code\SKILL.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Context & Inputs:
- Read c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md
- Read c:/DEV WORKSPACE/Projetos/Zavorth/PROJECT.md
- Read c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_spec_miner_1/analysis.md
- Read c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_1/analysis.md

Your Exclusive Write Boundaries:
1. `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCodeBlock.tsx`
2. `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlDiffViewer.tsx`

Implementation Requirements:
1. `ZavorthControlCodeBlock.tsx` (R3):
   - Syntax badge with language name (e.g. ts, tsx, js, python, bash, json, etc.).
   - Line numbers display on the left margin.
   - Copy to clipboard button with animated checkmark/copied state feedback (guarded clipboard API).
   - Collapsible code block with expand/collapse toggle header.
   - Interactive "Run in Terminal" action button wired to `onRunInTerminal(code, language)` callback with execution status indicator ('idle' | 'running' | 'success' | 'failed').
   - Clean fallback formatting if syntax highlighter or language is unknown.
2. `ZavorthControlDiffViewer.tsx` (R4):
   - Visualizing code additions (`+`, green tint) and deletions (`-`, red tint), with unchanged context lines.
   - Unified and Side-by-Side (Split) view mode toggle.
   - Hunk headers (e.g., `@@ -1,5 +1,6 @@`).
   - File status header with filename and badges (created, modified, deleted).
   - Interactive `Accept` and `Reject` action buttons per hunk calling `onAcceptHunk(hunkId)` and `onRejectHunk(hunkId)`.
   - Raw diff parsing utility or direct hunk props support.

Strict Invariants:
- 100% English-first naming and comments.
- Strict TypeScript types, ZERO `any`, clean props interfaces exported.
- Safe browser guards (`typeof navigator !== 'undefined'`, `typeof window !== 'undefined'`).
- Verify compilation by running `npm run surfaces:check` or TypeScript check on the components.

Write your changes report to `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m2/changes.md` and handoff to `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m2/handoff.md`. Send message to parent (425d4756-89db-4bb1-b4ea-bdaeb60ccc9a) when done.
