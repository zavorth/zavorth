# Specification Analysis: Zavorth Control Dashboard UI/UX Suite (R1-R7, chat.css, Test Suite)

- **Date**: 2026-09-02
- **Author**: `survey_spec_miner_1` (Specification Mining Specialist)
- **Target Surfaces**:
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/`
  - `src/ai-gateway/public/zavorth-control-vite-shell/styles/chat.css`
  - `src/ai-gateway/app/(zavorthControl)/control/zavorth-control/styles/zavorthControl.css`
  - `tests/ai-gateway/ZavorthControlDashboardSuite.test.ts`

---

## 1. Executive Summary & Specification Scope

The objective is to specify the complete Codex/OpenClaw-grade UI/UX suite for the Zavorth Web Dashboard. All visual controls, buttons, selectors, drawers, code blocks, diff viewers, and mode switchers connect to real agent core services without fake data or mocks.

### Core Component Roster
1. **R1**: `ZavorthControlChatComposer.tsx` — 3 real execution modes (`chat`, `goal`, `swarm`), model catalog picker (`gpt-5`, `claude-opus`, `gemini-2.5-pro`, `qwen-local`), reasoning levels (`low`, `medium`, `deep`), drag-and-drop file attachment chips, multiline auto-resizing input, key combination handling, morphing Send/Stop button, token counting.
2. **R2**: `ZavorthControlSlashPopover.tsx` — Triggered on `/` input, keyboard navigation (Up/Down, Enter/Tab, Esc), filtering, direct service wiring (`/fork`, `/goal`, `/skills`, `/model`, `/doctor`, `/clean`), glassmorphic popover styling.
3. **R3**: `ZavorthControlCodeBlock.tsx` — Syntax badge, line numbers, instant copy with animated feedback, collapsible content, interactive "Run in Terminal" execution button wired to local agent runner.
4. **R4**: `ZavorthControlDiffViewer.tsx` — Code additions (+) / deletions (-) rendering, unified & side-by-side mode toggle, line numbering, file metadata header, individual & batch Accept/Reject hunk callbacks.
5. **R5**: `ZavorthControlArtifactsDrawer.tsx` — Slide-over drawer listing real session artifacts/files, metadata badges (size, timestamp, hash/type), instant text/code preview pane, download triggers, filter/search.
6. **R6**: `ZavorthControlScrollPill.tsx` & `ZavorthControlToastContainer.tsx` — Floating scroll pill with unread message counter & scroll threshold detection; glassmorphic toast notification queue supporting auto-dismiss, manual dismiss, and action buttons.
7. **R7**: `ZavorthControlChatSurface.tsx` & `chat.css` — Full unified surface mounting R1-R6 components with real data bindings from `viewModel` and runtime adapters, modern contrast tokens, glassmorphic styling, responsive layout, and CSS keyframe animations.
8. **Test Suite**: `tests/ai-gateway/ZavorthControlDashboardSuite.test.ts` — Comprehensive unit test suite with 100% coverage across all R1-R7 components and real mock fixture scenarios.

---

## 2. Features Discovered Table

| # | Category | Feature | Description | Inputs | Outputs | Error Behavior | Discovered Via |
|---|----------|---------|-------------|--------|---------|----------------|----------------|
| 1 | R1 Composer | Mode Switcher | Switches between 3 real execution modes (`chat`, `goal`, `swarm`) | `mode: 'chat' \| 'goal' \| 'swarm'`, `onModeChange(mode)` | Active mode badge, aria-selected state, placeholder adaptation | Defaults to `chat` if unknown mode provided | ORIGINAL_REQUEST.md § R1 |
| 2 | R1 Composer | Model & Reasoning Selector | Dropdown/popover selecting LLM model (`gpt-5`, `claude-opus`, `gemini-2.5-pro`, `qwen-local`) and reasoning level (`low`, `medium`, `deep`) | `selectedModel: string`, `reasoningLevel: 'low' \| 'medium' \| 'deep'`, `models: ModelOption[]`, `onModelChange()`, `onReasoningChange()` | Updated model state, visible chip with model & reasoning tags | Fallback to default model if catalog entry missing | ORIGINAL_REQUEST.md § R1 |
| 3 | R1 Composer | Multiline Auto-Resize Input | Textarea that expands vertically up to max-height as content grows | `draft: string`, `placeholder?: string`, `onChange(text)` | Dynamic `height` style on textarea, clean scrolling on overflow | Clamps min height (44px) and max height (220px) | ORIGINAL_REQUEST.md § R1 |
| 4 | R1 Composer | Attachment Chips | Drag-and-drop / file picker chips showing file icon, name, size, and remove trigger | `attachments: AttachmentItem[]`, `onAddAttachment(files)`, `onRemoveAttachment(id)` | Rendered chips with type icons, remove button (✕) | Rejects files exceeding size limit (>25MB) with error event | ORIGINAL_REQUEST.md § R1 |
| 5 | R1 Composer | Morphing Send/Stop Button | Button that displays "Send" with send icon in idle mode, and morphs into "Stop" with cancel icon/aura while sending | `sending: boolean`, `disabled?: boolean`, `onSend(draft, attachments, mode)`, `onStop()` | Click triggers `onSend` when idle, `onStop` when sending | Button disabled when draft & attachments are empty or disabled prop true | ORIGINAL_REQUEST.md § R1 |
| 6 | R1 Composer | Token Counter / State Display | Displays estimated prompt tokens or character count and active state indicator | `draft: string`, `tokenCount?: number`, `maxTokens?: number` | Formatted counter (e.g. `124 tokens` or `420 / 4096`) | Clamps to 0 if negative, shows warning color if exceeding limit | ORIGINAL_REQUEST.md § R1 |
| 7 | R2 Slash Popover | Slash Trigger & Filtering | Activates menu when prompt begins with or contains `/`, filtering commands interactively | `isOpen: boolean`, `query: string`, `commands: SlashCommandItem[]`, `onSelect(cmd)` | Filtered command list popover anchored above composer | Closes popover if query matches no commands or user presses Esc | ORIGINAL_REQUEST.md § R2 |
| 8 | R2 Slash Popover | Keyboard Navigation | Navigate commands via ArrowUp, ArrowDown; select via Enter or Tab; dismiss via Esc | Keyboard events (`keydown` on composer textarea or popover) | Highlighted active item index, selection dispatch, key event cancellation | Out of bounds indices wrap around or clamp cleanly | ORIGINAL_REQUEST.md § R2 |
| 9 | R2 Slash Popover | Real Service Slash Commands | Pre-configured commands: `/fork` (ForkEngine), `/goal` (GoalPlane), `/skills` (CapabilityRegistry), `/model` (Catalog), `/doctor` (ReadinessMatrix), `/clean` (Cleanup) | `commandId: string`, `params?: string` | Dispatches specific service intent to runtime bridge | Displays error toast if service is unavailable | ORIGINAL_REQUEST.md § R2 |
| 10 | R3 Code Block | Syntax Highlighting & Line Numbers | Formatted code container with language badge and gutter line numbers | `code: string`, `language: string`, `showLineNumbers?: boolean` | Formatted `<pre><code>` with numbered lines and syntax header | Fallbacks to plain text if language is unknown | ORIGINAL_REQUEST.md § R3 |
| 11 | R3 Code Block | Instant Copy with Feedback | Copies code snippet to system clipboard with temporary animated confirmation | `code: string` | Clipboard update, button text transforms to "Copied!" with icon for 2s | Handles clipboard permission denial gracefully with tooltip | ORIGINAL_REQUEST.md § R3 |
| 12 | R3 Code Block | Terminal Execution Button | "Run in Terminal" button dispatching real shell command to agent execution engine | `code: string`, `language: string`, `onRunInTerminal?: (code: string) => Promise<void>` | Action dispatch, execution spinner state, output display | Captures execution error and renders stderr in result tray | ORIGINAL_REQUEST.md § R3 |
| 13 | R3 Code Block | Collapsible Block | Collapse/expand toggle for long code blocks (>20 lines) | `collapsible?: boolean`, `defaultCollapsed?: boolean` | Toggles expanded/collapsed height with line count badge | Preserves copy and run actions even when collapsed | ORIGINAL_REQUEST.md § R3 |
| 14 | R4 Diff Viewer | Git Diff Addition/Deletion Visualizer | Visualizes unified or split diff with line numbers and added (+)/deleted (-) highlights | `diffText: string` or `hunks: DiffHunk[]`, `filePath: string`, `viewMode?: 'unified' \| 'split'` | Colored diff rows with line numbers, +/- symbols, syntax styling | Displays fallback "No changes detected" if empty diff | ORIGINAL_REQUEST.md § R4 |
| 15 | R4 Diff Viewer | Hunk Accept/Reject Actions | Interactive buttons per diff hunk to accept or reject code modifications | `onAcceptHunk(hunkId)`, `onRejectHunk(hunkId)`, `onAcceptAll()`, `onRejectAll()` | Updates hunk visual state (accepted: muted green, rejected: strikethrough), triggers callbacks | Prevents duplicate action dispatch on already resolved hunks | ORIGINAL_REQUEST.md § R4 |
| 16 | R4 Diff Viewer | File Status & Stats Header | Header displaying filename, change status (modified/added/deleted), and `+X / -Y` line stats | `filePath: string`, `status: 'modified' \| 'added' \| 'deleted'`, `addedLines: number`, `deletedLines: number` | File header chip with status badge and numerical delta pills | Sanitizes long file paths with ellipsis | ORIGINAL_REQUEST.md § R4 |
| 17 | R5 Artifacts Drawer | Slide-Over Artifacts Drawer | Slide-over panel toggled from header or context bar displaying session artifacts | `isOpen: boolean`, `artifacts: ArtifactItem[]`, `onClose()`, `onSelectArtifact(id)` | Animated slide-over container from right edge with backdrop | Closes smoothly on backdrop click, close button, or Esc | ORIGINAL_REQUEST.md § R5 |
| 18 | R5 Artifacts Drawer | Artifact Metadata & Filtering | File list with extension icons, byte sizes, creation timestamps, and search filter | `artifacts: ArtifactItem[]`, `filterQuery?: string` | Filtered artifact cards with download, preview, and copy path buttons | Shows empty state "No artifacts generated yet in this session" | ORIGINAL_REQUEST.md § R5 |
| 19 | R5 Artifacts Drawer | In-Drawer Preview Pane | Code / Markdown / Text preview of selected artifact directly inside the drawer | `selectedArtifact: ArtifactItem \| null`, `onDownload(artifact)` | Rendered file preview with syntax highlighting and download trigger | Displays "Binary preview unavailable" for non-text formats | ORIGINAL_REQUEST.md § R5 |
| 20 | R6 Scroll Pill | Floating Scroll-to-Bottom Indicator | Floating pill appearing when user scrolls up >120px from bottom of chat feed | `show: boolean`, `unreadCount: number`, `onClick()` | Floating pill button: `↓ Jump to latest` with unread count badge | Auto-hides when user scrolls back to bottom | ORIGINAL_REQUEST.md § R6 |
| 21 | R6 Toast Container | Glassmorphism Toast Queue | Stacked toast notification system for system events, approvals, and errors | `toasts: ToastMessage[]`, `onDismiss(id)`, `onAction(id, actionKey)` | Animated toast stack in bottom-right or top-right viewport corner | Auto-dismisses after duration (default 5000ms), dismissible via ✕ | ORIGINAL_REQUEST.md § R6 |
| 22 | R7 Chat Surface | Unified Chat Surface Layout | Integrates ChatFeed, ContextStrip, GoalsTracker, SwarmVisualizer, Composer, Popover, Drawer, Toasts | `viewModel: Record<string, unknown>`, `sending: boolean`, `draft: string`, callbacks | Complete interactive chat experience mounting all sub-components | Fallbacks to empty greeting when messages array is empty | ORIGINAL_REQUEST.md § R7 |
| 23 | chat.css Styling | Modern Design System & CSS Tokens | Complete CSS stylesheet with dark/light theme variables, glassmorphism, responsive queries, and keyframe animations | CSS stylesheet (`chat.css` + `zavorthControl.css`) | Styled modern interface compliant with `--bcc-*` and `--zv-*` tokens | Gracefully degrades on browsers without backdrop-filter | ORIGINAL_REQUEST.md § R7 |
| 24 | Test Suite | Dashboard Unit Test Suite | Comprehensive automated unit test suite verifying R1 through R7 components | `tests/ai-gateway/ZavorthControlDashboardSuite.test.ts` | 100% passing unit tests for static rendering and interaction behaviors | Fails test if any component markup or contract is missing | ORIGINAL_REQUEST.md Acceptance Criteria |

---

## 3. Edge Cases & Boundary Conditions

| # | Feature | Input / Condition | Observed / Required Behavior |
|---|---------|-------------------|-----------------------------|
| 1 | Composer Auto-Resize | Empty draft (`""`) | Heights resets to minimum height (44px) without extra white space. |
| 2 | Composer Auto-Resize | Multi-page text paste (>500 lines) | Textarea expands to max-height (220px) and smoothly activates vertical scrollbar without overflowing layout. |
| 3 | Composer Submit | `Enter` key pressed while `shiftKey === true` | Inserts newline character `\n` without submitting the message. |
| 4 | Composer Submit | `Enter` key pressed without `shiftKey` while draft has only whitespace (`"   "`) | Event prevented, submit NOT triggered, draft remains unmodified. |
| 5 | Composer Submit | `Enter` key pressed with valid draft | Submits draft, triggers `onSend(draft, attachments, mode)`, clears textarea (if controlled). |
| 6 | Composer Mode Switch | Switched to `goal` mode | Composer placeholder updates to "Define your mission goal...", mode badge changes to 🎯 `goal`. |
| 7 | Composer Mode Switch | Switched to `swarm` mode | Composer placeholder updates to "Describe swarm task for multi-agent dispatch...", mode badge changes to 🛠️ `swarm`. |
| 8 | Slash Popover Trigger | User types `/` in draft | Opens slash popover positioned above input frame with all commands displayed. |
| 9 | Slash Popover Filter | User types `/fo` | Filters commands list in real-time to `/fork` (Fork conversation). |
| 10 | Slash Popover Filter | User types `/unknowncommand` | Displays "No matching commands found" or hides popover gracefully without error. |
| 11 | Slash Popover Key Nav | User presses `ArrowDown` at last item | Selection wraps around to the first item (circular navigation). |
| 12 | Slash Popover Key Nav | User presses `ArrowUp` at first item | Selection wraps around to the last item. |
| 13 | Slash Popover Escape | User presses `Escape` key | Closes popover and returns focus to composer textarea without deleting draft. |
| 14 | Code Block Copy | User clicks copy button repeatedly | Resets copy timer, keeps "Copied!" confirmation active for 2000ms after the last click. |
| 15 | Code Block Run | User clicks "Run in Terminal" on `bash` block | Dispatches command to `onRunInTerminal`, displays inline execution badge "Running...", updates with exit code when resolved. |
| 16 | Diff Viewer Hunk Action | User clicks "Accept" on hunk #1 | Hunk #1 background changes to soft green tint, status badge shows "Accepted", `onAcceptHunk(1)` is invoked. |
| 17 | Diff Viewer Hunk Action | User clicks "Reject" on hunk #2 | Hunk #2 background changes to muted gray/red, status badge shows "Rejected", `onRejectHunk(2)` is invoked. |
| 18 | Diff Viewer All Actions | User clicks "Accept All" in header | All hunks marked accepted, `onAcceptAll()` called. |
| 19 | Artifacts Drawer Empty | `artifacts: []` | Drawer renders empty state graphic: "No artifacts generated yet in this session". |
| 20 | Artifacts Drawer Selection | User clicks an artifact card | Opens inline preview pane with file contents and active selection highlight. |
| 21 | Scroll Pill Threshold | User is at bottom (scroll offset < 100px) | Pill is hidden (`opacity: 0`, `pointer-events: none`). |
| 22 | Scroll Pill Threshold | User scrolls up >150px and 3 new messages arrive | Pill appears with `↓ Jump to latest` and badge showing `3`. Clicking smooth-scrolls to bottom and clears badge. |
| 23 | Toast Auto-Dismiss | Toast spawned with duration 5000ms | Toast animates in, stays visible, and automatically triggers `onDismiss(id)` after 5000ms. |
| 24 | Toast Manual Dismiss | User clicks ✕ button on toast | Instantly animates out and removes toast from queue. |
| 25 | Chat Surface Backward Compatibility | `viewModel` contains `messages: []` | Renders `ZavorthControlEmptyChatGreeting` with profile language or default greeting. |
| 26 | Chat Surface Backward Compatibility | `data-active-run-state` attribute | Maintained on run controls (`in-progress` when sending, `ready` when idle). |
| 27 | Chat Surface Backward Compatibility | Required buttons | Preserves "Stop", "Queue", "View receipt" buttons in `ZavorthControlRunControls`. |

---

## 4. Component Interfaces & TypeScript Type Contracts

### R1. `ZavorthControlChatComposer.tsx`

```typescript
export type ZavorthExecutionMode = 'chat' | 'goal' | 'swarm';
export type ZavorthReasoningLevel = 'low' | 'medium' | 'deep';

export interface ZavorthAttachmentItem {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  url?: string;
  previewUrl?: string;
}

export interface ZavorthModelOption {
  id: string;
  label: string;
  provider: string;
  contextWindow?: number;
  reasoningSupport?: boolean;
}

export interface ZavorthControlChatComposerProps {
  draft?: string;
  mode?: ZavorthExecutionMode;
  selectedModel?: string;
  reasoningLevel?: ZavorthReasoningLevel;
  availableModels?: ZavorthModelOption[];
  attachments?: ZavorthAttachmentItem[];
  sending?: boolean;
  disabled?: boolean;
  tokenCount?: number | null;
  maxTokens?: number;
  placeholder?: string;
  onDraftChange?: (draft: string) => void;
  onSend?: (payload: {
    draft: string;
    mode: ZavorthExecutionMode;
    model: string;
    reasoning: ZavorthReasoningLevel;
    attachments: ZavorthAttachmentItem[];
  }) => void;
  onStop?: () => void;
  onModeChange?: (mode: ZavorthExecutionMode) => void;
  onModelChange?: (modelId: string) => void;
  onReasoningChange?: (level: ZavorthReasoningLevel) => void;
  onAddAttachments?: (files: FileList | File[]) => void;
  onRemoveAttachment?: (attachmentId: string) => void;
  onSlashTrigger?: (query: string) => void;
}
```

### R2. `ZavorthControlSlashPopover.tsx`

```typescript
export interface ZavorthSlashCommand {
  id: string;
  command: string; // e.g. '/fork'
  title: string;   // e.g. 'Fork Conversation'
  description: string;
  category: 'session' | 'mission' | 'runtime' | 'system';
  icon?: string;
  shortcut?: string;
  actionId: 'fork' | 'goal' | 'skills' | 'model' | 'doctor' | 'clean' | string;
}

export interface ZavorthControlSlashPopoverProps {
  isOpen: boolean;
  query: string;
  commands?: ZavorthSlashCommand[];
  selectedIndex?: number;
  onSelectCommand: (command: ZavorthSlashCommand) => void;
  onClose: () => void;
}
```

### R3. `ZavorthControlCodeBlock.tsx`

```typescript
export interface ZavorthControlCodeBlockProps {
  code: string;
  language?: string;
  fileName?: string;
  showLineNumbers?: boolean;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  allowExecution?: boolean;
  onRunInTerminal?: (code: string, language: string) => Promise<{ stdout?: string; stderr?: string; exitCode?: number } | void>;
  onCopy?: (code: string) => void;
}
```

### R4. `ZavorthControlDiffViewer.tsx`

```typescript
export type ZavorthDiffHunkStatus = 'pending' | 'accepted' | 'rejected';

export interface ZavorthDiffHunk {
  id: string | number;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  header: string;
  lines: Array<{
    type: 'add' | 'delete' | 'context';
    content: string;
    oldLineNumber?: number;
    newLineNumber?: number;
  }>;
  status?: ZavorthDiffHunkStatus;
}

export interface ZavorthControlDiffViewerProps {
  filePath: string;
  oldPath?: string;
  fileStatus?: 'modified' | 'added' | 'deleted' | 'renamed';
  hunks: ZavorthDiffHunk[];
  viewMode?: 'unified' | 'split';
  allowHunkActions?: boolean;
  onAcceptHunk?: (hunkId: string | number) => void;
  onRejectHunk?: (hunkId: string | number) => void;
  onAcceptAll?: () => void;
  onRejectAll?: () => void;
  onToggleViewMode?: (mode: 'unified' | 'split') => void;
}
```

### R5. `ZavorthControlArtifactsDrawer.tsx`

```typescript
export interface ZavorthArtifactItem {
  id: string;
  name: string;
  path?: string;
  fileType: string;
  sizeBytes: number;
  createdAt: string;
  content?: string;
  downloadUrl?: string;
  turnIndex?: number;
  checksum?: string;
}

export interface ZavorthControlArtifactsDrawerProps {
  isOpen: boolean;
  artifacts: ZavorthArtifactItem[];
  selectedArtifactId?: string | null;
  onClose: () => void;
  onSelectArtifact?: (artifactId: string) => void;
  onDownloadArtifact?: (artifact: ZavorthArtifactItem) => void;
  onCopyPath?: (path: string) => void;
}
```

### R6. `ZavorthControlScrollPill.tsx` & `ZavorthControlToastContainer.tsx`

```typescript
// Scroll Pill
export interface ZavorthControlScrollPillProps {
  visible: boolean;
  unreadCount?: number;
  label?: string;
  onClick: () => void;
}

// Toast System
export type ZavorthToastTone = 'info' | 'success' | 'warning' | 'error' | 'action';

export interface ZavorthToastMessage {
  id: string;
  title: string;
  description?: string;
  tone?: ZavorthToastTone;
  durationMs?: number; // default 5000
  action?: {
    label: string;
    onClick: () => void;
  };
}

export interface ZavorthControlToastContainerProps {
  toasts: ZavorthToastMessage[];
  position?: 'bottom-right' | 'top-right' | 'bottom-left' | 'top-left';
  onDismiss: (id: string) => void;
}
```

### R7. `ZavorthControlChatSurface.tsx`

```typescript
export interface ZavorthControlChatSurfaceProps {
  draft?: string;
  sending?: boolean;
  onSend?: (draft: string) => void;
  onDraftChange?: (draft: string) => void;
  onStop?: () => void;
  onQueue?: () => void;
  onViewReceipt?: () => void;
  onForkSession?: (messageId: string, turnIndex: number) => void;
  viewModel?: Record<string, unknown>;
  onExecuteCode?: (code: string, language: string) => Promise<void>;
  onAcceptHunk?: (hunkId: string | number) => void;
  onRejectHunk?: (hunkId: string | number) => void;
  onDownloadArtifact?: (artifact: ZavorthArtifactItem) => void;
  toasts?: ZavorthToastMessage[];
  onDismissToast?: (id: string) => void;
}
```

---

## 5. CSS Styling Specifications & Design Tokens

### Token Palette (`--bcc-*` & `--zv-*`)
- `--bcc-bg`: `#070707` (Deep obsidian black background)
- `--bcc-panel`: `#121318` (Dark slate glass container)
- `--bcc-border`: `rgba(255, 255, 255, 0.08)` (Subtle crisp border)
- `--bcc-border-active`: `rgba(245, 181, 27, 0.4)` (Accent border highlight)
- `--bcc-text`: `#f7f4ea` (Off-white high contrast readable text)
- `--bcc-muted`: `#8e8d94` (Muted secondary text)
- `--bcc-accent`: `#f5b51b` (Zavorth gold/amber brand accent)
- `--bcc-accent-glow`: `rgba(245, 181, 27, 0.15)`
- `--bcc-success`: `#10b981` (Emerald green for additions/success)
- `--bcc-danger`: `#ef4444` (Coral red for deletions/errors)
- `--bcc-info`: `#3b82f6` (Azure blue for info/models)
- `--bcc-radius-sm`: `6px`
- `--bcc-radius-md`: `12px`
- `--bcc-radius-lg`: `18px`
- `--bcc-radius-full`: `9999px`

### Keyframe Animations
1. `@keyframes zv-fade-in`: Opacity 0 -> 1 with translateY(6px -> 0px).
2. `@keyframes zv-pulse-aura`: Glow opacity oscillation (0.4 -> 0.8) for thinking/sending states.
3. `@keyframes zv-slide-left`: Drawer slide from translateX(100% -> 0%).
4. `@keyframes zv-toast-enter`: Slide in from bottom + fade in.
5. `@keyframes zv-toast-exit`: Slide out to right + fade out.

---

## 6. Real Agent Services Wiring Map

| Slash Command / Mode | Service Bound | Operation Dispatched |
|----------------------|---------------|----------------------|
| Mode: `chat` | Direct LLM Inference | Streams model response to chat timeline |
| Mode: `goal` | `GoalPlaneService` | Decomposes mission prompt into subtasks hierarchy |
| Mode: `swarm` | `SwarmOrchestrator` | Allocates multi-agent cluster and spawns subagent roles |
| Command: `/fork` | `ZavorthSessionForkEngine` | Creates new session branch from active message turn |
| Command: `/goal` | `GoalPlaneService` | Activates goal decomposition wizard |
| Command: `/skills` | `CapabilityRegistry` | Launches skill inspection / capability browser |
| Command: `/model` | `DynamicModelCatalogService` | Cycles or opens model catalog selector |
| Command: `/doctor` | `ReadinessMatrix` | Runs diagnostics on providers, channels, and dependencies |
| Command: `/clean` | `SystemCleanupService` | Clears scratch data and resets conversation context |
| Code Block: "Run in Terminal" | Local Agent Runner Bridge | Executes shell command in sandbox and returns execution stdout/stderr |
| Diff Viewer: Accept/Reject | Workspace Patch Applier | Applies or discards git hunk patch directly |
| Artifacts Drawer: Download | File System Export Service | Generates downloadable blob for selected file artifact |

---

## 7. Test Suite Requirements: `ZavorthControlDashboardSuite.test.ts`

The test suite must reside at `tests/ai-gateway/ZavorthControlDashboardSuite.test.ts` and test 100% of R1-R7 components via standard React server rendering (`renderToStaticMarkup`) and unit assertions:

1. **R1 Composer Suite**:
   - Renders with default mode (`chat`) and switch to `goal` and `swarm`.
   - Renders model options (`gpt-5`, `claude-opus`, etc.) and reasoning levels (`low`, `medium`, `deep`).
   - Renders file attachment chips with icons and remove buttons.
   - Verifies morphing button: renders "Send" when `sending: false`, renders "Stop" with active styling when `sending: true`.
   - Verifies token count display.

2. **R2 Slash Popover Suite**:
   - Renders when `isOpen: true` with filtered command list.
   - Shows all required commands: `/fork`, `/goal`, `/skills`, `/model`, `/doctor`, `/clean`.
   - Highlights active keyboard selected item.

3. **R3 Code Block Suite**:
   - Renders language badge, formatted code content, line numbers.
   - Renders copy button.
   - Renders "Run in Terminal" execution button when `allowExecution: true`.
   - Renders collapsible toggle when `collapsible: true`.

4. **R4 Diff Viewer Suite**:
   - Renders added (`+`) and deleted (`-`) lines with line numbers.
   - Renders file status header (`modified`, `+12 / -4`).
   - Renders Accept and Reject hunk buttons with hunk indices.
   - Supports unified and split view markup.

5. **R5 Artifacts Drawer Suite**:
   - Renders slide-over panel when `isOpen: true`.
   - Lists artifacts with name, size badge, and timestamp.
   - Renders preview pane and download trigger.
   - Renders empty state when artifact list is empty.

6. **R6 Scroll Pill & Toast Suite**:
   - Scroll Pill: Renders `↓ Jump to latest` and unread badge count when `visible: true`.
   - Toast Container: Renders toast notifications with correct tones (`info`, `success`, `warning`, `error`).
   - Verifies action button and dismiss trigger rendering in toast card.

7. **R7 Full Chat Surface Integration Suite**:
   - Integrates and mounts all components into `ZavorthControlChatSurface`.
   - Preserves backward compatibility: `ZavorthControlEmptyChatGreeting`, `data-active-run-state`, `In progress`, `Stop`, `Queue`, `View receipt`.
   - Verifies rendering of mixed content: goals, swarms, messages, widgets, code blocks, diffs, thinking indicators.

---

## 8. Verification & Execution Plan

1. **Type Safety Gate**: Execute `npm run runtime:check` (`tsc --noEmit`) to verify zero TypeScript errors.
2. **Unit Test Gate**: Execute `node --experimental-vm-modules node_modules/jest/bin/jest.js tests/ai-gateway/ZavorthControlDashboardSuite.test.ts --runInBand` to verify all test suites pass with 100% green status.
3. **Regression Gate**: Execute `node --experimental-vm-modules node_modules/jest/bin/jest.js tests/ai-gateway/ZavorthControlComponents.test.ts tests/ai-gateway/zavorthControl/ZavorthControlChatFirstProductShell.test.ts --runInBand` to guarantee zero regressions against existing contracts.
