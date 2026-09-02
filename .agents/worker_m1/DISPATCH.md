## 2026-09-02T00:31:24-03:00

You are worker_m1, an expert frontend engineer.
Your working directory is c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m1.
Skill available: C:\Users\ermys\.gemini\config\skills\clean-code\SKILL.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Context & Inputs:
- Read c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md
- Read c:/DEV WORKSPACE/Projetos/Zavorth/PROJECT.md
- Read c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_spec_miner_1/analysis.md
- Read c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_1/analysis.md

Your Exclusive Write Boundaries:
1. `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatComposer.tsx`
2. `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlSlashPopover.tsx`

Implementation Requirements:
1. `ZavorthControlChatComposer.tsx` (R1):
   - 3 real modes: 'chat' | 'goal' | 'swarm'.
   - Model catalog selector dropdown supporting standard models (e.g. gpt-5, claude-opus, gemini-2.5-pro, qwen-local) with dynamic models list prop.
   - Reasoning effort selector ('low' | 'medium' | 'deep') with badge indicator.
   - File attachment chips with remove button and drag/drop support.
   - Multiline textarea with auto-resize (dynamic rows / height adjustment), Enter to submit, Shift+Enter for newline, Ctrl+Enter / Cmd+Enter support.
   - Morphing Send / Stop button (active run state toggle, stop execution callback when running).
   - Token counter estimate display based on prompt length and attachments.
   - Disabled states, placeholder text, keyboard event listener for `/` to trigger slash popover.
2. `ZavorthControlSlashPopover.tsx` (R2):
   - Slash command popover/palette floating near cursor / docked above composer.
   - Filter commands based on input after `/` (/fork, /goal, /skills, /model, /doctor, /clean).
   - Keyboard navigation: ArrowUp, ArrowDown, Enter to select, Escape to close.
   - Each command item displays icon/badge, title, and clear description.
   - Clean dismissal on outside click or escape.

Strict Invariants:
- 100% English-first naming and comments.
- Strict TypeScript types, ZERO `any`, clean props interfaces exported.
- Safe browser guards (`typeof window !== 'undefined'`, `typeof navigator !== 'undefined'`).
- Verify compilation by running `npm run surfaces:check` or TypeScript check on the components.

Write your changes report to `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m1/changes.md` and handoff to `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m1/handoff.md`. Send message to parent (425d4756-89db-4bb1-b4ea-bdaeb60ccc9a) when done.
