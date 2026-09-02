# Handoff Report: Zavorth Control Web Dashboard Architecture & Component Survey

**Agent**: `survey_explorer_1`  
**Milestone**: UI Survey & Architectural Mapping  
**Target Path**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_1/handoff.md`  
**Date**: 2026-09-02  
**Handoff Type**: Hard Handoff (Task complete)

---

## 1. Observation

1. **Frontend Component Architecture**:
   - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/`:
     - `ZavorthControlChatSurface.tsx` (Lines 1–247): Contains main chat surface rendering `ZavorthControlChatContextStrip`, `ZavorthControlGoalsTracker`, `ZavorthControlSwarmVisualizer`, `ZavorthControlThinkingIndicator`, message bubbles with avatars and fork action buttons, and legacy compose dock.
     - `ZavorthControlGoalsTracker.tsx` (Lines 1–110): Renders `ZavorthGoalModel` with progress bar and `ZavorthSubtaskItem` checklist.
     - `ZavorthControlSwarmVisualizer.tsx` (Lines 1–119): Renders `ZavorthSwarmTopology` with active agent cards, phases, and subagent filter tabs.
     - `ZavorthControlInteractiveWidget.tsx` (Lines 1–149): Renders widgets of kind `metric`, `approval`, `code-exec`, and `artifact`.
     - `ZavorthControlThinkingIndicator.tsx` (Lines 1–81): Renders animated thinking indicator, token counter, elapsed seconds, and collapsible thought stream drawer.
     - `ZavorthControlPrimitives.tsx` (Lines 1–18): Basic mascot and dock SVG primitives.
2. **Backend Service Implementations**:
   - `GoalPlaneService` at `src/services/GoalPlaneService.ts` (Lines 10–30): Exports `GoalPlaneStatus` (`active | paused | done | cancelled`), `GoalPlaneItem`, and `GoalPlaneSnapshot`.
   - `SwarmOrchestrator` at `src/runtime/sessions/v2/SwarmOrchestrator.ts`: Multi-agent orchestration engine.
   - `DynamicModelCatalogService` at `src/services/providers/catalog/DynamicModelCatalogService.ts` (Lines 31–50): Exports `ModelDefinition`, `ProviderDefinition`, and model catalog records.
   - `ZavorthSessionForkEngine` at `src/runtime/sessions/ZavorthSessionForkEngine.ts` (Lines 3–47): Exports `ZavorthSessionTranscriptMessage`, `ZavorthSessionLineage`, `ZavorthForkSessionInput`, and `ZavorthForkSessionResult`.
   - `CapabilityRegistry` at `src/capabilities/CapabilityRegistry.ts` (Lines 14–47): Exports `findByCommand`, `getAll`, and capability command lookups.
   - `LiveReadinessService` at `src/services/LiveReadinessService.ts` (Lines 1–45): System readiness evaluation and diagnostic matrix.
   - `SystemCleanupService` at `src/services/SystemCleanupService.ts` (Lines 7–15): Exports `CleanupResult` and safe process termination routines.
3. **Project Dependencies**:
   - `package.json` (Lines 1000–1070):
     - `react`: `19.2.6`
     - `react-dom`: `19.2.6`
     - `@types/react`: `^19.2.16`
     - `lucide-react`: `^1.16.0`
     - `@tabler/icons-react`: `^3.44.0`
     - `prismjs`: `^1.30.0`
     - `diff`: `^8.0.4`
     - `framer-motion`: `^12.39.0`
     - `motion`: `^12.40.0`
     - `antd`: `^6.4.3`
     - `tailwindcss`: `^4.3.0`
     - `zustand`: `^5.0.13`
     - `zod`: `^4.3.6`
     - `jest`: `^30.3.0`
     - `ts-jest`: `^29.4.6`
4. **Stylesheets**:
   - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/styles/zavorthControl.css` (Lines 1–10): Root CSS tokens `--bcc-bg: #070707; --bcc-panel: #121318; --bcc-border: rgba(255,255,255,0.1); --bcc-text: #f7f4ea; --bcc-muted: #8e8d94; --bcc-accent: #f5b51b;`.
   - `src/ai-gateway/public/zavorth-control-vite-shell/styles/chat.css` (Lines 1–100): High-definition neural feed, composer dock, and terminal presentation styles.
5. **Existing Automated Test Baseline**:
   - Command `npx jest tests/ai-gateway/ZavorthControlComponents.test.ts` passed 5/5 tests in 2.059s.
   - Test pattern uses `import { renderToStaticMarkup } from 'react-dom/server'` and relative imports ending in `.js`.

---

## 2. Logic Chain

1. From **Observation 1**, the Zavorth Control dashboard components are co-located in `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/`. Therefore, all new components for R1, R2, R3, R4, R5, and R6 must be created in this directory to maintain architectural cohesion and match existing import paths.
2. From **Observation 2**, real backend agent services (`GoalPlaneService`, `SwarmOrchestrator`, `DynamicModelCatalogService`, `ZavorthSessionForkEngine`, `CapabilityRegistry`, `LiveReadinessService`, `SystemCleanupService`) have explicit, strongly-typed public interfaces ready for direct visual wiring without mocks.
3. From **Observation 3**, the project already includes `prismjs` for code syntax highlighting, `diff` for git diff calculation and hunk generation, `lucide-react` for UI icons, and `react` 19.2.6 with `react-dom/server` for rendering. No additional external packages are required.
4. From **Observation 4**, the visual design system uses CSS tokens (`--bcc-accent`, `--bcc-panel`, `--bcc-border`, `--bcc-bg`, etc.) and `chat.css`. New component classes must follow the `zv-*` BEM convention with glassmorphic accents, dark/light contrast, and keyframe animations.
5. From **Observation 5**, the test suite `tests/ai-gateway/ZavorthControlDashboardSuite.test.ts` must use `renderToStaticMarkup` from `react-dom/server` with `.js` import specifiers to test all R1–R7 components deterministically under Jest and `ts-jest`.

---

## 3. Caveats

- **No Caveats**: All component directories, services, dependencies, styles, and test runners were directly inspected in the codebase.

---

## 4. Conclusion

The repository is fully prepared for implementing the Codex/OpenClaw-grade UI/UX suite (R1–R7). The concrete file layout is:

1. **R1**: `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatComposer.tsx`
2. **R2**: `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlSlashPopover.tsx`
3. **R3**: `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCodeBlock.tsx`
4. **R4**: `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlDiffViewer.tsx`
5. **R5**: `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlArtifactsDrawer.tsx`
6. **R6**:
   - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlScrollPill.tsx`
   - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlToastContainer.tsx`
7. **R7**:
   - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatSurface.tsx` (Update)
   - `src/ai-gateway/public/zavorth-control-vite-shell/styles/chat.css` (Update)
8. **Automated Test Suite**:
   - `tests/ai-gateway/ZavorthControlDashboardSuite.test.ts`

---

## 5. Verification Method

To independently verify this survey:
1. Inspect `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_1/analysis.md`.
2. Inspect the component source directory:
   `view_file src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatSurface.tsx`
3. Run the baseline component test suite:
   ```powershell
   npx jest tests/ai-gateway/ZavorthControlComponents.test.ts
   ```
4. Confirm dependencies in `package.json` (`react: 19.2.6`, `prismjs: ^1.30.0`, `diff: ^8.0.4`, `lucide-react: ^1.16.0`).
