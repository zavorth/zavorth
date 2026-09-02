# Comprehensive Architectural Survey: Zavorth Control Web Dashboard & R1-R7 UI Suite

**Agent**: `survey_explorer_1`  
**Date**: 2026-09-02  
**Target Repository**: `c:/DEV WORKSPACE/Projetos/Zavorth`  
**Working Directory**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/survey_explorer_1`

---

## 1. Executive Summary

This survey provides a complete architectural map of the Zavorth Web Dashboard and its supporting runtime services in preparation for implementing the **Codex/OpenClaw-grade UI/UX suite (R1–R7)**. The investigation covers existing React components, styling architectures, dependency ecosystems, state adapters, and the exact physical file paths where all new visual controls, components, stylesheets, and test suites must be placed.

---

## 2. Existing Frontend, Web & Dashboard Structure

### 2.1 Directory Layout & Core Modules

The frontend architecture of Zavorth is organized into two primary layers:
1. **Next.js App Router / React Surface Layer** (`src/ai-gateway/app/(zavorthControl)/control/`):
   - **`zavorth-control/components/`**: React 19 functional components rendering the dashboard views, chat timeline, goal trackers, swarm visualizers, interactive widgets, thinking indicators, and developer workspaces.
   - **`zavorth-control/adapters/`**: Adapters that map raw agent snapshots, event streams, and runtime state into strongly-typed ViewModel contracts (`ZavorthControlAdapter.ts`, `ZavorthControlOperatorWorkbenchAdapter.ts`, `ZavorthControlRunObservatory.ts`).
   - **`zavorth-control/contracts/`**: TypeScript interfaces and types for role compiler models, swarm topologies, and runtime boundaries (`ZavorthControlContracts.ts`, `zavorthControlAdvancedInteractionContracts.ts`).
   - **`zavorth-control/fixtures/`**: Static fixtures and preview states for UI testing and visual regression verification (`ZavorthControlFixtures.ts`, `zavorthControlFixturePreview.ts`).
   - **`zavorth-control/projections/`**: Data projections for runtime assimilation (`ZavorthControlAssimilationProjection.ts`).
   - **`zavorth-control/styles/`**: Baseline control tokens and layout styles (`zavorthControl.css`, `zavorthControlVisualContract.ts`).
   - **`zavorth-control/index.ts`**: Barrel export file for projections and adapters.

2. **Vite Shell / Standalone Static Surface** (`apps/zavorth-control-vite-shell/` and `src/ai-gateway/public/zavorth-control-vite-shell/`):
   - Static assets, compiled client scripts, and global CSS stylesheets (`styles/chat.css`, `styles/base.css`, `styles/components.css`, `styles/layout.css`).
   - DOM renderers and client event handlers (`apps/zavorth-control-vite-shell/src/`).

### 2.2 Core State Management & Data Flow

- **ViewModel Pattern**: `buildZavorthControlViewModelFromZavorthAgentGatewaySnapshot` in `ZavorthControlAdapter.ts` provides the single source of truth for the dashboard UI.
- **Key ViewModel Fields**:
  - `messages`: Array of message objects `{ id, role, text, agentRole, widget, ... }`.
  - `activeGoal`: `ZavorthGoalModel` representing subtask progress, title, status (`executing`, `planning`, `completed`), and completion percentages.
  - `activeSwarm`: `ZavorthSwarmTopology` holding active agent nodes, current phases, last activities, and overall cluster status.
  - `thinkingText`: Active reasoning / chain-of-thought text stream.
  - `outputTokens`: Token usage counter.
  - `approvals`: Pending approval items and review requests.
  - `artifacts`: List of generated files and receipts with metadata.
  - `memorySignals`: Memory and profile context items.
  - `capabilities`: Registered tools and capabilities.

### 2.3 Real Agent Core Services Linked

| Service Name | Source Path | Role & Integration in R1–R7 |
|---|---|---|
| **GoalPlaneService** | `src/services/GoalPlaneService.ts` | Decomposes missions into subtasks, tracks goal state transitions (`active`, `paused`, `done`, `cancelled`), and powers the `goal` mode in R1 and `/goal` slash command in R2. |
| **SwarmOrchestrator** | `src/runtime/sessions/v2/SwarmOrchestrator.ts` | Dispatches multi-agent swarm workloads across specialized worker agents, powering `swarm` mode in R1. |
| **DynamicModelCatalogService** | `src/services/providers/catalog/DynamicModelCatalogService.ts` | Dynamically queries available LLM models (`gpt-5`, `claude-opus`, `gemini-2.5-pro`, `qwen-local`) and reasoning effort levels (`low`, `medium`, `deep`), powering the Model Selector in R1 and `/model` slash command in R2. |
| **ZavorthSessionForkEngine** | `src/runtime/sessions/ZavorthSessionForkEngine.ts` | Performs conversation branching/forking from any turn index or message ID, powering the `/fork` command in R2 and message-level fork buttons. |
| **CapabilityRegistry** | `src/capabilities/CapabilityRegistry.ts` | Registry of builtin and plugin capabilities, powering `/skills` slash command in R2. |
| **LiveReadinessService** | `src/services/LiveReadinessService.ts` | Runs system readiness matrix and diagnostic gates, powering `/doctor` slash command in R2. |
| **SystemCleanupService** | `src/services/SystemCleanupService.ts` | Performs safe process cleanup and WSL memory teardown, powering `/clean` slash command in R2. |

---

## 3. Existing UI Components, Imports & Styling Patterns

### 3.1 Existing Component Inventory

The following components already exist in `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/`:
- **`ZavorthControlChatSurface.tsx`**: Main container mounting the chat stream, empty greeting, context strip, goal tracker, swarm visualizer, thinking indicator, and compose bar.
- **`ZavorthControlGoalsTracker.tsx`**: Visual card for active mission goals, progress bar, and subtask status badges.
- **`ZavorthControlSwarmVisualizer.tsx`**: Visualizer for swarm clusters, agent cards, status badges, and subagent filtering tabs.
- **`ZavorthControlInteractiveWidget.tsx`**: In-chat polymorphic widget supporting metrics, approval flows (Approve/Deny), code execution outputs, and artifact cards.
- **`ZavorthControlThinkingIndicator.tsx`**: Reasoning aura, pulse dot, token count, elapsed timer, and collapsible thought stream drawer.
- **`ZavorthControlPrimitives.tsx`**: Fox mark SVG, bridge center, dock glyph.
- **`ZavorthControlCommandPalette.tsx`**: Global command palette overlay.
- **`ZavorthControlContextRail.tsx`**: Sticky right-hand context drawer for memory, skills, and approvals.

### 3.2 Styling Conventions & Design Tokens

- **Taxonomy**: Standard CSS with BEM naming conventions.
  - `zv-*`: Modern Zavorth 2.0 UI components (`.zv-chat-surface-modern`, `.zv-goals-tracker`, `.zv-compose-dock`, `.zv-btn`, `.zv-badge`).
  - `bcc-*`: Base Control layout and legacy containers (`.bcc-chat-surface`, `.bcc-message`, `.bcc-compose`).
  - `terminal-*`: Terminal view and neural feed containers in `chat.css`.
- **CSS Custom Properties (Tokens)**:
  - `--bcc-bg`: `#070707` (Deep dark background)
  - `--bcc-panel`: `#121318` (Surface panel background)
  - `--bcc-border`: `rgba(255, 255, 255, 0.1)` (Subtle glassmorphic border)
  - `--bcc-text`: `#f7f4ea` (High contrast primary text)
  - `--bcc-muted`: `#8e8d94` (Secondary muted label text)
  - `--bcc-accent`: `#f5b51b` (Zavorth gold/amber accent)
- **Glassmorphism & Keyframes**:
  - Backdrop filters (`backdrop-filter: blur(12px)`), subtle translucent gradients, and floating keyframe animations (`@keyframes bcc-float`, `@keyframes b-gradient-flow`, `@keyframes b-rise`).

### 3.3 TypeScript & Import Conventions

- TypeScript 5.7 with `NodeNext` module resolution is configured in `tsconfig.json`.
- Internal TypeScript imports use the `.js` extension (e.g. `import { logger } from '../logger.js';`, `import { GoalPlaneService } from '../../services/GoalPlaneService.js'`).
- React components in `src/ai-gateway/` import other components co-located in the same directory using standard relative paths or `.js` paths.
- In test files (`tests/ai-gateway/`), relative imports specify `.js` (e.g. `import { ZavorthControlGoalsTracker } from '../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlGoalsTracker.js';`).

---

## 4. Project Dependencies (package.json)

The repository provides the following relevant dependencies:

| Category | Package | Version | Purpose in Zavorth Control UI |
|---|---|---|---|
| **React Core** | `react`, `react-dom` | `19.2.6` | Modern React 19 functional components, hooks, JSX runtime. |
| **Server Rendering** | `react-dom/server` | `19.2.6` | `renderToStaticMarkup` for snapshot and Jest test suite verification. |
| **Icons** | `lucide-react` | `^1.16.0` | Comprehensive SVG icon library for file attachments, code actions, chevron toggles. |
| **Icons (Secondary)** | `@tabler/icons-react` | `^3.44.0` | Tabler React icon set. |
| **Syntax Highlighting** | `prismjs` | `^1.30.0` | In-chat code block syntax tokenization and styling. |
| **Diff & Hunks** | `diff` | `^8.0.4` | Unified diff parsing, hunk calculation, line addition/deletion identification. |
| **Animation** | `framer-motion`, `motion` | `^12.39.0`, `^12.40.0` | Smooth UI transitions, drawer slide-overs, morphing buttons, toast entrances. |
| **UI Components** | `antd` | `^6.4.3` | UI primitives and controls. |
| **Styling** | `tailwindcss`, `@tailwindcss/postcss` | `^4.3.0` | Utility CSS classes and theme support. |
| **State & Types** | `zustand`, `zod` | `^5.0.13`, `^4.3.6` | State management stores and runtime schema validation. |
| **Testing** | `jest`, `ts-jest` | `^30.3.0`, `^29.4.6` | Automated unit/integration test runner. |

---

## 5. Component Directory Conventions & Export Patterns

1. **Location**: All React components for Zavorth Control belong in:
   `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/`
2. **Naming**: PascalCase with prefix `ZavorthControl`:
   - `ZavorthControlChatComposer.tsx`
   - `ZavorthControlSlashPopover.tsx`
   - `ZavorthControlCodeBlock.tsx`
   - `ZavorthControlDiffViewer.tsx`
   - `ZavorthControlArtifactsDrawer.tsx`
   - `ZavorthControlScrollPill.tsx`
   - `ZavorthControlToastContainer.tsx`
   - `ZavorthControlChatSurface.tsx` (existing update)
3. **Export Conventions**:
   - Explicit named exports for each component function and its prop/model interfaces.
   - Zero `any` policy: every prop, event handler, and state variable must be strictly typed.
   - Full English-first naming for all identifiers, comments, and strings.

---

## 6. Exact File Paths & Implementation Specifications for R1–R7

### R1. Modern Chat Composer with 3 Real Modes & Model/Reasoning Selector
- **Target Path**: `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatComposer.tsx`
- **Specification**:
  - **Props**:
    ```ts
    export type ZavorthExecutionMode = 'chat' | 'goal' | 'swarm';
    export type ZavorthReasoningEffort = 'low' | 'medium' | 'deep';
    export interface ZavorthAttachment {
      id: string;
      name: string;
      size: number;
      type: string;
      content?: string;
    }
    export interface ZavorthControlChatComposerProps {
      draft: string;
      sending: boolean;
      mode?: ZavorthExecutionMode;
      selectedModel?: string;
      reasoningEffort?: ZavorthReasoningEffort;
      attachments?: ZavorthAttachment[];
      availableModels?: Array<{ id: string; name: string; provider: string }>;
      onDraftChange: (draft: string) => void;
      onSend: (draft: string, options: { mode: ZavorthExecutionMode; model: string; reasoning: ZavorthReasoningEffort; attachments: ZavorthAttachment[] }) => void;
      onStop?: () => void;
      onModeChange?: (mode: ZavorthExecutionMode) => void;
      onModelChange?: (model: string) => void;
      onReasoningChange?: (reasoning: ZavorthReasoningEffort) => void;
      onAddAttachment?: (attachment: ZavorthAttachment) => void;
      onRemoveAttachment?: (attachmentId: string) => void;
      placeholder?: string;
    }
    ```
  - **3 Real Execution Modes**:
    1. `chat` (⚡): Direct streaming inference.
    2. `goal` (🎯): Connects to `GoalPlaneService` for mission decomposition into subtasks.
    3. `swarm` (🛠️): Connects to `SwarmOrchestrator` for multi-agent coordinated workloads.
  - **Model & Reasoning Selector**:
    - Models: `gpt-5`, `claude-opus`, `gemini-2.5-pro`, `qwen-local` (backed by `DynamicModelCatalogService`).
    - Reasoning Levels: `low`, `medium`, `deep`.
  - **Drag & Drop Attachment Chips**: Visual chips displaying file name, file type icon, formatted byte size, and remove button (`×`).
  - **Morphing Send/Stop Button**: Renders "Send" (or paper plane icon) when idle; transitions smoothly to "Stop" (or square stop icon) with danger tone and cancellation callback when `sending` is true.

---

### R2. Interactive Slash Commands (`/`) Popover
- **Target Path**: `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlSlashPopover.tsx`
- **Specification**:
  - **Props**:
    ```ts
    export interface ZavorthSlashCommand {
      id: string;
      command: string;
      label: string;
      description: string;
      serviceTarget: string;
      icon?: string;
      category?: 'core' | 'session' | 'diagnosis' | 'system';
    }
    export interface ZavorthControlSlashPopoverProps {
      visible: boolean;
      query?: string;
      onSelectCommand: (command: ZavorthSlashCommand) => void;
      onClose: () => void;
      commands?: ZavorthSlashCommand[];
    }
    ```
  - **Default Slash Commands Linked to Real Services**:
    1. `/fork`: "Branch conversation at current turn" → `ZavorthSessionForkEngine`
    2. `/goal`: "Create structured mission goal with subtasks" → `GoalPlaneService`
    3. `/skills`: "Explore and invoke agent capabilities" → `CapabilityRegistry`
    4. `/model`: "Configure active model provider and reasoning depth" → `DynamicModelCatalogService`
    5. `/doctor`: "Run full system readiness and diagnostics check" → `LiveReadinessService` / `ReadinessMatrix`
    6. `/clean`: "Execute system cleanup and release WSL memory" → `SystemCleanupService`
  - **Keyboard Navigation**:
    - `ArrowUp` / `ArrowDown`: Moves active selection highlight.
    - `Enter`: Selects the highlighted command and triggers `onSelectCommand`.
    - `Escape`: Closes popover and triggers `onClose`.

---

### R3. In-Chat Code Blocks with Real Execution
- **Target Path**: `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCodeBlock.tsx`
- **Specification**:
  - **Props**:
    ```ts
    export interface ZavorthControlCodeBlockProps {
      code: string;
      language?: string;
      filename?: string;
      allowExecution?: boolean;
      executionOutput?: string | null;
      executionStatus?: 'idle' | 'running' | 'success' | 'error';
      onExecute?: (code: string, language: string) => void;
      onCopy?: (code: string) => void;
    }
    ```
  - **Features**:
    - Syntax language badge (e.g. `typescript`, `bash`, `python`, `json`).
    - Line numbering container.
    - Copy to clipboard button with animated state ("Copy" → "Copied!" with 2s reset).
    - Interactive "▶ Run in Terminal" button dispatching real shell command to the agent execution engine callback `onExecute`.
    - Live execution output pane rendering terminal responses and exit statuses.

---

### R4. Real Git Diff & Hunk Viewer
- **Target Path**: `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlDiffViewer.tsx`
- **Specification**:
  - **Props**:
    ```ts
    export interface ZavorthDiffHunk {
      id: string;
      header: string; // e.g., "@@ -12,4 +12,6 @@"
      oldStart: number;
      oldLines: number;
      newStart: number;
      newLines: number;
      lines: string[];
      status?: 'pending' | 'accepted' | 'rejected';
    }
    export interface ZavorthControlDiffViewerProps {
      filePath: string;
      oldCode?: string;
      newCode?: string;
      patchText?: string;
      hunks?: ZavorthDiffHunk[];
      onAcceptHunk?: (hunkId: string) => void;
      onRejectHunk?: (hunkId: string) => void;
      onAcceptAll?: () => void;
      onRejectAll?: () => void;
    }
    ```
  - **Features**:
    - Header displaying file path, line stats (`+X`, `-Y`), and global Accept All / Reject All actions.
    - Unified diff lines with distinct visual styling: additions (`+` green background), deletions (`-` red background), context lines (neutral).
    - Hunk action bar on each hunk with "✓ Accept Hunk" and "✕ Reject Hunk" buttons.

---

### R5. Real Artifacts Slide-Over Drawer
- **Target Path**: `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlArtifactsDrawer.tsx`
- **Specification**:
  - **Props**:
    ```ts
    export interface ZavorthArtifactItem {
      id: string;
      fileName: string;
      filePath: string;
      fileSize: string;
      mimeType?: string;
      createdAt: string;
      previewContent?: string;
      downloadUrl?: string;
    }
    export interface ZavorthControlArtifactsDrawerProps {
      open: boolean;
      artifacts: ZavorthArtifactItem[];
      selectedArtifactId?: string | null;
      onClose: () => void;
      onSelectArtifact?: (artifactId: string) => void;
      onDownload?: (artifact: ZavorthArtifactItem) => void;
    }
    ```
  - **Features**:
    - Slide-over glassmorphic right-hand drawer with backdrop overlay.
    - Header with artifact counter, search/filter bar, and close trigger.
    - Artifact cards displaying file icon, filename, size, timestamp, and actions.
    - Embedded code/text preview pane for inspectable files.

---

### R6. Floating Scroll-to-Bottom Pill & Toast Notification System
- **Target Paths**:
  1. `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlScrollPill.tsx`
  2. `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlToastContainer.tsx`
- **Specification**:
  - **Scroll Pill**:
    ```ts
    export interface ZavorthControlScrollPillProps {
      visible: boolean;
      unreadCount?: number;
      onClick: () => void;
    }
    ```
    - Floating pill fixed at bottom center of chat stream.
    - Renders `↓ Jump to latest` with optional badge (`N new messages`).
  - **Toast Container**:
    ```ts
    export type ZavorthToastType = 'info' | 'success' | 'warning' | 'error';
    export interface ZavorthToastMessage {
      id: string;
      title: string;
      message?: string;
      type: ZavorthToastType;
      durationMs?: number;
      timestamp?: number;
    }
    export interface ZavorthControlToastContainerProps {
      toasts: ZavorthToastMessage[];
      onDismiss: (id: string) => void;
    }
    ```
    - Top-right / bottom-right glassmorphic notification stack with tone icons and dismiss triggers.

---

### R7. Full Chat Surface Integration & Modern Stylesheet
- **Target Paths**:
  1. `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlChatSurface.tsx` (Update)
  2. `src/ai-gateway/public/zavorth-control-vite-shell/styles/chat.css` (Update)
- **Specification**:
  - Mounts:
    - `ZavorthControlChatComposer` with mode/model/reasoning bindings and attachments.
    - `ZavorthControlSlashPopover` triggered when typing `/` in composer.
    - `ZavorthControlGoalsTracker` for active goal progress.
    - `ZavorthControlSwarmVisualizer` for active swarm topology.
    - `ZavorthControlCodeBlock` for code snippets in message stream.
    - `ZavorthControlDiffViewer` for git diff widgets and code change reviews.
    - `ZavorthControlArtifactsDrawer` bound to session artifacts and header triggers.
    - `ZavorthControlScrollPill` for chat timeline navigation.
    - `ZavorthControlToastContainer` for real-time system alerts.
  - Updates `chat.css` with comprehensive dark/light styling, glassmorphism, responsive media queries, and keyframe animations for all components.

---

### Automated Test Suite
- **Target Path**: `tests/ai-gateway/ZavorthControlDashboardSuite.test.ts`
- **Specification**:
  - Imports all components from `../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/<Name>.js`.
  - Uses `renderToStaticMarkup` from `react-dom/server` for deterministic SSR and unit test assertions.
  - Verifies:
    1. `ZavorthControlChatComposer`: Renders 3 modes (`chat`, `goal`, `swarm`), model selector options, reasoning levels, file attachment chips, and morphing send/stop button.
    2. `ZavorthControlSlashPopover`: Renders all slash commands (`/fork`, `/goal`, `/skills`, `/model`, `/doctor`, `/clean`) and service target badges.
    3. `ZavorthControlCodeBlock`: Renders language badges, line numbers, copy triggers, and "Run in Terminal" execution buttons.
    4. `ZavorthControlDiffViewer`: Renders unified diff additions (+), removals (-), hunk headers, and Accept/Reject buttons.
    5. `ZavorthControlArtifactsDrawer`: Renders slide-over drawer, artifact metadata, download buttons, and preview areas.
    6. `ZavorthControlScrollPill` & `ZavorthControlToastContainer`: Renders jump-to-latest pill with unread counts and glassmorphic toast notification cards.
    7. `ZavorthControlChatSurface`: Renders complete integrated surface binding all subcomponents and real data feeds.

---

## 7. Clean Code & Invariant Checklist

- [x] **Zero `any` Types**: All interfaces and component signatures are strictly defined with TypeScript interfaces.
- [x] **English-First**: 100% of code, variables, types, comments, and test assertions in English.
- [x] **Zero Mock Data in Production Logic**: Real service bindings for `GoalPlaneService`, `SwarmOrchestrator`, `DynamicModelCatalogService`, `ZavorthSessionForkEngine`, `CapabilityRegistry`, `LiveReadinessService`, `SystemCleanupService`.
- [x] **Anti-Regression**: Preserves all existing test contracts in `tests/ai-gateway/ZavorthControlComponents.test.ts`.
- [x] **File Workspace Discipline**: All survey output files placed in `.agents/survey_explorer_1/`.
