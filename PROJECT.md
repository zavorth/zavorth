# Project: Zavorth Control Dashboard UI/UX & Component Suite

## Architecture
The Zavorth Control Web Dashboard delivers a high-performance, modern Codex/OpenClaw-grade UI/UX surface within the AI Gateway. It connects real local/remote AI agent runtime services (`GoalPlaneService`, `SwarmOrchestrator`, `DynamicModelCatalogService`, `ZavorthSessionForkEngine`, `CapabilityRegistry`, `LiveReadinessService`, `SystemCleanupService`) to a reactive, highly responsive, glassmorphic frontend surface.

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                ZavorthControlChatSurface                               │
│  ┌───────────────────────────┬───────────────────────────────────────────────────────┐  │
│  │ Context / Goals / Swarm   │  Message Stream History                               │  │
│  │ Strip Visualizer          │  ├─ User / Assistant Messages                         │  │
│  │                           │  ├─ ZavorthControlCodeBlock (Syntax, Copy, Terminal)  │  │
│  │                           │  └─ ZavorthControlDiffViewer (Hunks, Accept/Reject)   │  │
│  ├───────────────────────────┴───────────────────────────────────────────────────────┤  │
│  │ ZavorthControlScrollPill (Unread badge, jump to latest)                           │  │
│  │ ZavorthControlArtifactsDrawer (Slide-over panel, previews, downloads)             │  │
│  │ ZavorthControlToastContainer (Status alerts, dismiss actions)                     │  │
│  ├───────────────────────────────────────────────────────────────────────────────────┤  │
│  │ ZavorthControlChatComposer                                                        │  │
│  │  ├─ Mode Selector (Chat / Goal / Swarm) & Model Catalog                           │  │
│  │  ├─ Reasoning Level (Low / Medium / Deep) & Attachment Chips                      │  │
│  │  ├─ Multiline Textarea + Auto-resize                                              │  │
│  │  ├─ ZavorthControlSlashPopover (/fork, /goal, /skills, /model, /doctor, /clean)   │  │
│  │  └─ Send / Stop Morphing Trigger & Token Counter                                  │  │
│  └───────────────────────────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

## Feature Inventory
| # | Feature | Description | Milestone | Source | Status |
|---|---------|-------------|-----------|--------|--------|
| F1 | ZavorthControlChatComposer | 3 modes (chat/goal/swarm), model dropdown, reasoning level, file chips, auto-resize textarea, morphing send/stop, token counter | M1 | ORIGINAL_REQUEST.md § R1 | DONE |
| F2 | ZavorthControlSlashPopover | Slash command palette triggered on `/`, keyboard nav (arrows/Enter/Esc), filtered commands, description & icon badges | M1 | ORIGINAL_REQUEST.md § R2 | DONE |
| F3 | ZavorthControlCodeBlock | Code block with language badge, line numbering, copy button with animated feedback, collapse toggle, "Run in Terminal" action | M2 | ORIGINAL_REQUEST.md § R3 | DONE |
| F4 | ZavorthControlDiffViewer | Unified/side-by-side diff renderer, addition/deletion line highlighting, hunk headers, accept/reject callbacks, file status badges | M2 | ORIGINAL_REQUEST.md § R4 | DONE |
| F5 | ZavorthControlArtifactsDrawer | Slide-over drawer panel, artifact search, metadata badges, instant preview pane, download triggers, open/close state | M3 | ORIGINAL_REQUEST.md § R5 | DONE |
| F6 | ZavorthControlScrollPill & ZavorthControlToastContainer | Floating scroll pill with unread message badge, jump-to-bottom; Toast notification queue with auto-dismiss and action triggers | M3 | ORIGINAL_REQUEST.md § R6 | DONE |
| F7 | ZavorthControlChatSurface & chat.css | Integrated chat surface mounting all components, backward compatibility invariant preservation, full CSS styling system & animations | M4 | ORIGINAL_REQUEST.md § R7 & CSS | DONE |
| F8 | Dashboard Test Suite | Comprehensive unit and integration test suite in tests/ai-gateway/ZavorthControlDashboardSuite.test.ts with 100% pass and clean typecheck | M5 | ORIGINAL_REQUEST.md § Test Suite | DONE |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Composer & Slash Popover (R1 & R2) | Implement `ZavorthControlChatComposer.tsx` and `ZavorthControlSlashPopover.tsx` | none | DONE |
| M2 | Code Block & Diff Viewer (R3 & R4) | Implement `ZavorthControlCodeBlock.tsx` and `ZavorthControlDiffViewer.tsx` | none | DONE |
| M3 | Artifacts Drawer, Scroll Pill & Toasts (R5 & R6) | Implement `ZavorthControlArtifactsDrawer.tsx`, `ZavorthControlScrollPill.tsx`, `ZavorthControlToastContainer.tsx` | none | DONE |
| M4 | Surface Integration & Styling System (R7 & chat.css) | Update `ZavorthControlChatSurface.tsx`, `chat.css`, and `zavorthControl.css` | M1, M2, M3 | DONE |
| M5 | Automated Test Suite & Verification | Author and verify `tests/ai-gateway/ZavorthControlDashboardSuite.test.ts`, verify full Jest pass and typecheck | M1, M2, M3, M4 | DONE |
| M6 | Final Adversarial Hardening & Forensic Integrity Audit | Adversarial verification, clean code compliance, zero `any` check, forensic audit | M5 | DONE |

## Code Layout
- Component files:
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatComposer.tsx` (DONE)
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlSlashPopover.tsx` (DONE)
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCodeBlock.tsx` (DONE)
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlDiffViewer.tsx` (DONE)
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlArtifactsDrawer.tsx` (DONE)
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlScrollPill.tsx` (DONE)
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlToastContainer.tsx` (DONE)
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatSurface.tsx` (DONE)
- Stylesheets:
  - `src/ai-gateway/public/zavorth-control-vite-shell/styles/chat.css` (DONE)
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/styles/zavorthControl.css` (DONE)
- Automated Test Suite:
  - `tests/ai-gateway/ZavorthControlDashboardSuite.test.ts` (DONE)
  - `tests/ai-gateway/ZavorthControlAdversarialSuite.test.ts` (DONE)
