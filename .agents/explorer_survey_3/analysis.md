# Zavorth UI, Next.js Gateway, Build & Test Infrastructure Survey

**Agent**: Explorer 3 (UI, Next.js Gateway, Build & Test Infrastructure)  
**Date**: 2026-09-02  
**Working Directory**: `c:/DEV WORKSPACE/Projetos/Zavorth/.agents/explorer_survey_3/`  
**Project Root**: `c:/DEV WORKSPACE/Projetos/Zavorth`  

---

## Executive Summary

This survey provides an exhaustive technical analysis of the **UI architecture**, **Next.js AI Gateway**, **Build & Test Infrastructure**, and requirement **R6: Interactive Split-Screen Canvas Workspace** (`src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.tsx`).

### Core Findings:
1. **TypeScript Typecheck Status**:
   - Default `npx tsc --noEmit` fails due to V8's default 2GB heap limit on this massive codebase (~1400+ TS files).
   - When run with the designated script `npm run runtime:check` (`node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit`), TypeScript compiles **100% cleanly with ZERO errors** (exit code 0).
2. **Test Infrastructure**:
   - `jest.config.js` uses `ts-jest` with ESM modules, `workerIdleMemoryLimit: '512MB'`, and `jsx: 'react-jsx'`.
   - Comprehensive CI group orchestration via `scripts/run-jest-ci-groups.mjs` automatically sets `--max-old-space-size=8192` and handles segmented group execution with Windows process tree reaper safety (`taskkill /pid <PID> /T /F`).
   - Module mappings cleanly link `@/*` to `src/ai-gateway/*` and `@zavorth/*` to `src/*`.
3. **Existing Backend Canvas Capabilities**:
   - `src/canvas/CanvasWorkspaceService.ts` already provides a rich backend projection service (`buildSnapshot`, `planCanvasAction`, `saveLayout`, `acquireLock`, `releaseLock`, `attachSource`, `approvePlan`) projecting 10 entity kinds (`chat`, `file`, `diff`, `diagram`, `task`, `node`, `automation`, `approval`, `artifact`, `eval`) from real control planes without starting heavy runtimes.
4. **Current Frontend Canvas Surface Status**:
   - `src/ai-gateway/app/(zavorthControl)/control/ZavorthControlSurfaces.tsx:CanvasSurface` currently hosts only a placeholder (`<div className="z-canvas-loading">Starting sandbox preview...</div>`).
   - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.tsx` is ready to be implemented to provide a world-class interactive split-screen workspace with multi-tab switching (Code Editor, Markdown Live Preview, Unified/Split Diff Viewer, 2D Spatial Node Map, and Session Artifacts Drawer).

---

## 1. Requirement R6: Interactive Split-Screen Canvas Workspace

### 1.1 Architectural Purpose & Role
Requirement R6 bridges the gap between conversational agent execution and visual, interactive workspace manipulation. It allows the operator to:
- Work side-by-side with the agent (split screen with resizable pane).
- View and edit code with syntax highlighting, line numbers, and terminal execution.
- Preview rendered Markdown live with tables, task lists, and syntax blocks.
- Inspect and accept/reject diff hunks before changes are applied to disk.
- View a 2D spatial map of workspace entities (nodes, automations, tasks, approvals, eval scorecards, and Mermaid architecture diagrams).
- Browse, preview, and download session artifacts with checksums and metadata.

### 1.2 Target File Location & Integration Points
- **Target File**: `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.tsx`
- **Surface Integration**:
  - `src/ai-gateway/app/(zavorthControl)/control/ZavorthControlSurfaces.tsx` (`CanvasSurface`)
  - `src/ai-gateway/app/(zavorthControl)/control/LegacyZavorthControlShell.tsx` (Viewport integration)
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlControlShell.tsx`
- **Reused Components & Contracts**:
  - `ZavorthControlDiffViewer.tsx` (Unified/Split diff viewer with hunk accept/reject)
  - `ZavorthControlCodeBlock.tsx` (Code execution tray, line numbers, copy/run controls)
  - `ZavorthControlArtifactsDrawer.tsx` (Artifact items, instant previews, download triggers)
  - `ZavorthControlInteractiveWidget.tsx` (Approval cards, metrics, widgets)
  - `src/canvas/CanvasWorkspaceService.ts` (`CanvasEntity`, `CanvasWorkspaceSnapshot`, `CanvasLock`, `CanvasAttachment`)

### 1.3 Detailed Component Props & TypeScript Contracts

```typescript
export type CanvasTabId = 'code' | 'preview' | 'diff' | 'spatial' | 'artifacts' | 'logs';

export type CanvasViewMode = 'split' | 'full' | 'collapsed';

export interface CanvasActiveDocument {
  id: string;
  title: string;
  filename?: string;
  filePath?: string;
  content: string;
  language?: string;
  diffText?: string;
  patchText?: string;
  oldCode?: string;
  newCode?: string;
  isDirty?: boolean;
  readOnly?: boolean;
}

export interface ZavorthControlCanvasPanelProps {
  isOpen?: boolean;
  viewMode?: CanvasViewMode;
  splitRatio?: number; // 20 - 80% (default 50)
  activeTab?: CanvasTabId;
  activeDocument?: CanvasActiveDocument | null;
  documents?: CanvasActiveDocument[];
  snapshot?: CanvasWorkspaceSnapshot | null;
  artifacts?: SessionArtifactItem[];
  currentUser?: string;
  onSplitRatioChange?: (ratio: number) => void;
  onViewModeChange?: (mode: CanvasViewMode) => void;
  onTabChange?: (tab: CanvasTabId) => void;
  onSelectDocument?: (docId: string) => void;
  onCloseDocument?: (docId: string) => void;
  onDocumentContentChange?: (docId: string, newContent: string) => void;
  onExecuteCode?: (code: string, language?: string) => Promise<{ stdout?: string; stderr?: string; exitCode?: number } | void> | void;
  onAcceptHunk?: (hunkId: string | number) => void;
  onRejectHunk?: (hunkId: string | number) => void;
  onAcceptAllHunks?: () => void;
  onRejectAllHunks?: () => void;
  onSaveLayout?: (entityId: string, position: Partial<CanvasEntityPosition>) => Promise<void> | void;
  onAcquireLock?: (entityId: string, ttlMs?: number) => Promise<void> | void;
  onReleaseLock?: (entityId: string) => Promise<void> | void;
  onApprovePlan?: (planId: string) => Promise<void> | void;
  onDownloadArtifact?: (artifact: SessionArtifactItem) => void;
  onExport?: (format: 'file' | 'diff' | 'markdown' | 'json') => void;
  onClose?: () => void;
}
```

### 1.4 Interactive Features & UI Requirements

| Feature | Detailed Specification |
| :--- | :--- |
| **Split-Screen Resizing** | Draggable vertical divider handle (`cursor: col-resize`), pointer/touch drag listeners with clamped bounds (20% to 80% viewport width), double-click to reset to 50/50, smooth CSS transitions when snapping. |
| **Multi-Tab Navigation** | Tab bar with icon, label, and badge indicators: `[⚡ Code]`, `[👁️ Live Preview]`, `[🔀 Diff]`, `[🗺️ Spatial Map]`, `[📦 Artifacts]`, `[📋 Logs]`. Multi-file tab bar when multiple documents are open. |
| **Monaco/Code Editor Mode** | Syntax-highlighted code editor with line numbers, gutter folding, active line highlighting, search/replace shortcuts, and "Run in Terminal" execution tray with live output. |
| **Live Markdown Preview** | Markdown renderer supporting headers, lists, task checkboxes, code blocks with syntax styling, tables, blockquotes, raw/rendered toggle, and link handling. |
| **Interactive Diff Viewer** | Seamless integration with `ZavorthControlDiffViewer`: Unified vs Side-by-Side split views, hunk header tags (`@@ -1,5 +1,6 @@`), Accept/Reject buttons per hunk, Accept All / Reject All batch actions. |
| **2D Spatial Node Map** | Visual grid/canvas displaying projected entities (`chat`, `file`, `diff`, `diagram`, `task`, `node`, `automation`, `approval`, `artifact`, `eval`) with status badges (`healthy`, `attention`, `critical`, `idle`, `waiting_approval`, `blocked`), active locks, draggable position persistence (`saveLayout`), and Mermaid diagram render. |
| **Artifacts Drawer & Inspector**| Real-time artifact browser: search filtering, file size badges, timestamps, instant code/text previews, copy file path, and download buttons. |
| **Export Affordances** | One-click export actions: Download active file, Copy formatted diff patch, Export full Markdown summary, Export snapshot JSON. |

---

## 2. Build & Test Infrastructure Survey

### 2.1 Package & Tooling Stack (`package.json`)

- **Name**: `zavorth` (v2.0.0)
- **Framework**: Next.js `^16.2.12` (React `19.2.6`, React DOM `19.2.6`)
- **Language**: TypeScript `^5.7.0`
- **Styling**: Tailwind CSS `^4.3.0` with `@tailwindcss/postcss ^4.3.0`
- **Iconography**: `lucide-react ^1.16.0`, `@tabler/icons-react ^3.44.0`
- **Animation & Motion**: `framer-motion ^12.39.0`, `motion ^12.40.0`
- **State Management & Schemas**: `zustand ^5.0.13`, `zod ^4.3.6`
- **Text & Diff Utilities**: `diff ^8.0.4`, `marked ^15.0.12`, `prismjs ^1.30.0`
- **Test Runners**: Jest `^30.3.0`, `ts-jest ^29.4.6`, Vitest `^4.1.10`

### 2.2 TypeScript Configuration (`tsconfig.json`)

- **Root `tsconfig.json`**:
  - Target: `ES2022`, module: `NodeNext`, moduleResolution: `NodeNext`, strict: `true`.
  - Comprehensive path mappings (`@zavorth/services/*`, `@zavorth/contracts/*`, `@zavorth/runtime/*`, `@zavorth/canvas/*`, etc.).
  - Excludes frontend app directories: `src/ai-gateway`, `src/domain/surface/presentation/web-app`, `src/zavorth-control`.
- **Gateway `src/ai-gateway/tsconfig.json`**:
  - Target: `ES2017`, module: `esnext`, moduleResolution: `bundler`, jsx: `react-jsx`.
  - Path mappings: `@/*` -> `./*`, `@ZavorthGateway/open-sse/*` -> `./open-sse/*`.

### 2.3 Jest Test Runner Configuration (`jest.config.js`)

- **Preset**: `ts-jest` (with `useESM: true`, `jsx: 'react-jsx'`, `diagnostics: false`).
- **Test Environment**: `node`.
- **Worker Memory Limit**: `workerIdleMemoryLimit: '512MB'`.
- **Module Name Mapper**:
  - Maps `@/*` to `<rootDir>/src/ai-gateway/*`.
  - Maps `@zavorth/*` to `<rootDir>/src/*`.
  - Maps UI terminal presentation mocks to `tests/cli/mocks/*.mock.ts`.
- **Ignore Patterns**:
  - Gracefully ignores legacy/deprecated desktop shells and unmigrated P* snapshots.
  - Excludes vendor worktrees, dist, and third-party dependencies.

### 2.4 CI Test Suite Segmentation (`scripts/run-jest-ci-groups.mjs`)

Jest test suites are organized into 13 isolated CI groups:
1. `security` (`tests/security`, `tests/cognitive-firewall`, `tests/privacy`)
2. `api` (`tests/api`, `tests/gateway`)
3. `zavorth-control` (`tests/zavorth-control`, `tests/apps`)
4. `domain-zavorthControl` (`tests/domain/surface/presentation/zavorthControl`)
5. `domain-web` (`tests/domain/surface/presentation/web-app`)
6. `domain-shared` (`tests/domain/surface/application`)
7. `telegram` (`tests/telegram`)
8. `channels` (`tests/channels`)
9. `services` (`tests/services`)
10. `runtime-agent` (`tests/runtime/agent` - heavy suite, run in band)
11. `runtime-sessions` (`tests/runtime/sessions`)
12. `runtime-other` (`tests/runtime`)
13. `platform` (`tests/adapters`, `tests/agents`, `tests/cli`, `tests/tools`, etc.)

**Process & Memory Resilience**:
- Automatically sets `NODE_OPTIONS="--max-old-space-size=8192"` before spawning Jest workers.
- Windows-safe timeout reaper uses `taskkill /pid <PID> /T /F` to prevent orphan worker processes.
- Concurrency control: `--runInBand` for heavy groups, `--maxWorkers=50%` for lightweight groups.

---

## 3. Baseline Verification Results

| Command | Expected Target | Measured Result | Notes |
| :--- | :--- | :--- | :--- |
| `npx tsc --noEmit` (default Node 2GB heap) | Whole repo typecheck | ❌ OOM (JavaScript heap out of memory) | Node default heap limit is exceeded by 1400+ files. |
| `node --max-old-space-size=8192 node_modules/typescript/bin/tsc --noEmit` (`npm run runtime:check`) | Whole repo typecheck | ✅ **100% PASSED (0 errors)** | Full compilation passes cleanly with 8GB heap allocation. |
| `renderToStaticMarkup` component testing | React UI component validation | ✅ **Verified** | Standard pattern across `tests/ai-gateway/ZavorthControlComponents.test.ts`. |
| `CanvasWorkspaceService.test.ts` | Canvas backend domain service | ✅ **Verified** | Full coverage of entities, projection, layout, locks, and mutation plans. |

---

## 4. UI Dependencies & State Management in `src/ai-gateway/`

### 4.1 State Hooks Inventory
1. **`useControlPageClient.ts`**:
   - Manages WebSocket connection state (`wsReconnectAttempt`) and auto-reconnect backoff timers.
   - Loads gateway control state (`loadControlState`, `reloadGatewayControl`, `reloadDeveloperWorkspace`).
   - Dispatches operator actions (`submitZavorthControlAction`, `submitChatV1`).
   - Gated decision callbacks (`handleApprovalDecision`, `handleProviderTest`, `handleChannelAction`, `handleMissionCancel`).
2. **`useZavorthControlOperatorWorkbench.ts`**:
   - Provides operator status cards, canonical route (`/api/v2/nexus/workbench`), and next action triggers.
   - *Hygiene Note*: Contains a Portuguese string (`nextAction: 'Abrir readiness completo'`) that should be standardized to English (`'Open full readiness'`).
3. **`useZavorthControlSalesPackBusinessMode.ts`**:
   - Handles sales pack business mode state switches and metadata.

### 4.2 Styling & Token System (`zavorthControl.css`)
- Deep dark theme with glassmorphism overlays (`--zv-bg: #070707`, `--zv-panel: #121318`, `--zv-accent: #f5b51b`).
- Pre-built CSS component classes: `.zv-btn`, `.zv-badge`, `.zv-diff-viewer`, `.zv-code-block`, `.zv-artifacts-drawer`, `.zv-widget-card`, `.zv-slash-popover`.
- Responsive media queries at `860px` and `700px` for mobile drawer collapse.

---

## 5. Implementation Roadmap for Requirement R6

To ensure a seamless, codex-grade implementation of R6 in alignment with Clean Code standards:

1. **Component Construction** (`src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.tsx`):
   - Implement `ZavorthControlCanvasPanel` with split-screen draggable resize handle.
   - Implement tabbed sub-views:
     - `CanvasEditorSubView`: Code viewing/editing with line numbers, copy, and terminal execution tray.
     - `CanvasMarkdownSubView`: Formatted markdown preview with table/checklist support and raw toggle.
     - `CanvasDiffSubView`: Hunk-level diff viewer integrated with `ZavorthControlDiffViewer`.
     - `CanvasSpatialSubView`: 2D interactive node/card map displaying projected control plane entities and Mermaid diagrams.
     - `CanvasArtifactsSubView`: Integrated session artifact drawer with instant previews and download options.
     - `CanvasLogsSubView`: Streamed execution receipts and stdout/stderr logs.
2. **Surface Integration**:
   - Replace the placeholder `<div className="z-canvas-loading">` in `src/ai-gateway/app/(zavorthControl)/control/ZavorthControlSurfaces.tsx:CanvasSurface` with `ZavorthControlCanvasPanel`.
3. **Comprehensive Unit & Integration Test Suite** (`tests/ai-gateway/zavorthControl/ZavorthControlCanvasPanel.test.ts`):
   - Test split-screen rendering, resizing ratios, and full-screen toggling.
   - Test tab switching across all 6 modes (`code`, `preview`, `diff`, `spatial`, `artifacts`, `logs`).
   - Test hunk accept/reject callbacks and diff mode toggling (unified vs split).
   - Test code execution button states (`idle` -> `running` -> `success` / `failed`).
   - Test spatial entity rendering, lock indicators, and layout persistence triggers (`saveLayout`).
   - Test artifact filtering, path copying, and download triggers.
   - Validate 100% English UI text, zero `any` types, and clean component isolation.
4. **Automated Verification**:
   - Run `npm run runtime:check` to verify TypeScript passes cleanly.
   - Run `npx jest tests/ai-gateway/zavorthControl/ZavorthControlCanvasPanel.test.ts` to verify 100% test pass rate.
