# Original User Request

## Initial Request — 2026-09-02T03:22:08Z

Implement and verify the complete modern Codex/OpenClaw-grade UI/UX suite for the Zavorth Web Dashboard, connecting 100% of all visual controls, buttons, and modes to real agent core services without mocks or simulated data.

Working directory: c:/DEV WORKSPACE/Projetos/Zavorth
Integrity mode: development

## Requirements

### R1. Modern Chat Composer with 3 Real Modes & Model/Reasoning Selector
Implement `ZavorthControlChatComposer.tsx` in `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/`:
- Mode Switcher connected to real execution paths:
  - ⚡ `chat`: Direct LLM streaming inference.
  - 🎯 `goal`: Decomposes mission via `GoalPlaneService` into subtasks.
  - 🛠️ `swarm`: Dispatches multi-agent workload to `SwarmOrchestrator`.
- Model & Reasoning selector connected to `DynamicModelCatalogService` (`gpt-5`, `claude-opus`, `gemini-2.5-pro`, `qwen-local`) and reasoning levels (`low`, `medium`, `deep`).
- Drag-and-drop file attachment chips with file-type icons and remove triggers.
- Morphing Send/Stop button with smooth state transition and cancellation feedback.

### R2. Interactive Slash Commands (`/`) Popover
Implement `ZavorthControlSlashPopover.tsx`:
- Triggered on `/` input with keyboard navigation (Up/Down, Enter, Esc).
- Wires directly into real services: `/fork` (ZavorthSessionForkEngine), `/goal` (GoalPlaneService), `/skills` (CapabilityRegistry), `/model` (DynamicModelCatalogService), `/doctor` (ReadinessMatrix), and `/clean` (SystemCleanupService).

### R3. In-Chat Code Blocks with Real Execution
Implement `ZavorthControlCodeBlock.tsx`:
- Language syntax badge, line numbers, and instant copy button with feedback animation.
- Interactive "Run in Terminal" button dispatching real shell commands to the local agent execution engine.

### R4. Real Git Diff & Hunk Viewer
Implement `ZavorthControlDiffViewer.tsx`:
- Visualizes code additions (+) and removals (-) with Accept/Reject hunk action callbacks.

### R5. Real Artifacts Slide-Over Drawer
Implement `ZavorthControlArtifactsDrawer.tsx`:
- Slide-over panel listing real files created/edited in the current session with metadata (size, timestamp, download trigger, text preview).

### R6. Floating Scroll-to-Bottom Pill & Toast Notification System
Implement:
- `ZavorthControlScrollPill.tsx`: Floating indicator showing `↓ Jump to latest` and unread count when scrolled up.
- `ZavorthControlToastContainer.tsx`: Glassmorphism toast notifications for real system actions.

### R7. Full Chat Surface Integration & Modern Stylesheet
Update `ZavorthControlChatSurface.tsx` and `src/ai-gateway/public/zavorth-control-vite-shell/styles/chat.css`:
- Mount all components with real data bindings from `viewModel` and runtime adapters.
- Apply modern dark/light contrast styling, glassmorphic touches, and smooth CSS keyframe animations.

## Acceptance Criteria

### Automated Test Verification
- [ ] All new components are covered by unit tests in `tests/ai-gateway/ZavorthControlDashboardSuite.test.ts`.
- [ ] Test suite executes and passes 100% via `npx jest tests/ai-gateway/ZavorthControlDashboardSuite.test.ts`.
- [ ] TypeScript typecheck passes cleanly with zero compilation errors (`npx tsc --noEmit`).

### Clean Code & Invariant Verification
- [ ] 100% English-first code, variables, comments, and tests.
- [ ] Strict typing policy: Zero `any` types.
- [ ] No fake or mocked responses: all buttons and modes trigger real agent capabilities.
- [ ] Preserves all existing test contracts and baseline capabilities without regressions.
