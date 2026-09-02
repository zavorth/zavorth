## 2026-09-02T03:39:28Z
You are worker_m4, an expert fullstack and design systems engineer.
Your working directory is c:/DEV WORKSPACE/Projetos/Zavorth/.agents/worker_m4.
Skill available: C:\Users\ermys\.gemini\config\skills\clean-code\SKILL.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_preview_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Context & Inputs:
- Read c:/DEV WORKSPACE/Projetos/Zavorth/.agents/ORIGINAL_REQUEST.md
- Read c:/DEV WORKSPACE/Projetos/Zavorth/PROJECT.md
- Read c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_spec_miner_1/analysis.md
- Read c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_1/analysis.md
- Inspect the newly created components:
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatComposer.tsx`
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlSlashPopover.tsx`
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCodeBlock.tsx`
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlDiffViewer.tsx`
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlArtifactsDrawer.tsx`
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlScrollPill.tsx`
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlToastContainer.tsx`

Your Exclusive Write Boundaries:
1. `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatSurface.tsx`
2. `src/ai-gateway/public/zavorth-control-vite-shell/styles/chat.css`
3. `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/styles/zavorthControl.css`

Implementation Requirements:
1. `ZavorthControlChatSurface.tsx` (R7):
   - Mount and wire all components: `ZavorthControlChatComposer`, `ZavorthControlSlashPopover`, `ZavorthControlCodeBlock`, `ZavorthControlDiffViewer`, `ZavorthControlArtifactsDrawer`, `ZavorthControlScrollPill`, `ZavorthControlToastContainer`.
   - Support rendering message history with formatted text, code blocks, diffs, interactive widgets, goals tracker, swarm visualizer, thinking indicator.
   - CRITICAL INVARIANT PRESERVATION: Ensure existing tests (`tests/ai-gateway/ZavorthControlComponents.test.ts` and `tests/ai-gateway/zavorthControl/ZavorthControlChatFirstProductShell.test.ts`) continue to pass 100%! Preserve markers like `ZavorthControlEmptyChatGreeting`, `data-active-run-state`, `In progress`, `Stop`, `Queue`, `View receipt`, and existing prop interfaces (`ZavorthControlChatSurfaceProps`).
   - Wire callbacks: mode changes, model selections, reasoning levels, slash commands, run terminal executions, accept/reject diff hunks, artifact previews/downloads, toasts dismiss/actions.
2. `chat.css` and `zavorthControl.css`:
   - Complete styling rules for all components: `.zv-composer`, `.zv-slash-popover`, `.zv-code-block`, `.zv-diff-viewer`, `.zv-artifacts-drawer`, `.zv-scroll-pill`, `.zv-toast-container`, and `.zv-*` modifiers.
   - Refined design tokens: `--bcc-bg`, `--bcc-panel`, `--bcc-border`, `--bcc-text`, `--bcc-muted`, `--bcc-accent`, `--bcc-accent-glow`, `--zv-code-bg`, `--zv-diff-add-bg`, `--zv-diff-del-bg`, etc.
   - Glassmorphism, backdrop-filters, subtle gradients, border glows, smooth keyframe animations (`@keyframes zv-pulse`, `@keyframes zv-slide-in`, `@keyframes zv-fade-in`, `@keyframes zv-spin`).
   - Responsive layout for desktop and mobile screens.

Strict Invariants:
- 100% English-first naming and comments.
- Strict TypeScript types, ZERO `any`.
- Safe browser guards for SSR (`typeof window !== 'undefined'`, `typeof navigator !== 'undefined'`).
- Test existing test suites (`npx jest tests/ai-gateway/ZavorthControlComponents.test.ts`) to ensure 0 regressions.
- Verify TypeScript compilation (`npm run runtime:check` or `npm run surfaces:check`).
