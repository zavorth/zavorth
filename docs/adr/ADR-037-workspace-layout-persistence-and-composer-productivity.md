# ADR-037: Workspace Layout Persistence, Prompt History, and Command Palette Supercharging

- **Status**: Accepted
- **Date**: 2026-11-19
- **Authors**: Antigravity Architecture Engineering
- **Context**: Zavorth Desktop Workspace Experience (`apps/zavorth-desktop`)

---

## 1. Context and Problem

Users of Zavorth Desktop customize their workspace layout (opening/closing the tool pane, adjusting its width between 360px and 920px, and switching between tools like Terminal, Files, and Browser). Currently, reloading the page or switching workspaces resets these preferences, returning the pane to default values and requiring repetitive manual realignment.

Furthermore, engineering workflows require frequent prompt refinement (repeating or tweaking previous commands), attaching external context (code snippets, logs, config files), and rapid keyboard command orchestration without reaching for the mouse. Without keyboard-driven prompt history (`↑`/`↓` recall), native drag-and-drop ingestion, and integrated Command Palette (`Ctrl+K`) tool routing, users face friction switching between the file explorer and keyboard input.

---

## 2. Alternatives Considered

1. **Ad-hoc State inside React Components (`useState` only)**:
   - *Pros*: Quickest to code.
   - *Cons*: Volatile. Resets on reload or navigation. Does not provide native desktop feel. Fails clean architecture (couples storage directly into UI rendering).

2. **Full Central Database / Gateway IPC Sync for UI transient state**:
   - *Pros*: Could sync across multiple devices.
   - *Cons*: Overkill for transient local window layout. Adds network overhead, latency, and unnecessary failure modes if the Gateway is starting up.

3. **Dedicated Schema-Validated Local Storage Adapter + Reactive Nanostore (Selected)**:
   - *Pros*: Instant synchronous load during component hydration (zero layout shift/jank), offline-first, schema-validated boundary (rejects corrupt/outdated values), reactive Nanostore `$workspaceLayout` synchronizing UnifiedWorkspace with Command Palette, zero vendor lock-in. Isolated in `src/core/workspace/workspaceLayoutStorage.ts`.

---

## 3. Decision

1. **Workspace Layout Persistence**:
   - Create a typed, bounded domain module `workspaceLayoutStorage.ts` with strict schema validation.
   - Persist `isRightPaneOpen`, `rightPanelTab`, and `rightPaneWidth` under key `zavorth:workspace:layout`.
   - Constrain width strictly between `MIN_PANE_WIDTH = 360` and `MAX_PANE_WIDTH = 920`. If corrupt or unparseable, safely degrade to sane defaults.
   - Expose reactive Nanostore `$workspaceLayout` with atomic helper actions `toggleRightPane()`, `openRightPaneTab(tab)`, `closeRightPane()`, and `setRightPaneWidthAction(width)`.

2. **Composer Prompt History**:
   - Create `usePromptHistory` hook in `src/presentation/zones/composer/usePromptHistory.ts`.
   - On `ArrowUp` when the textarea cursor is at position 0 / first line or empty: recall preceding prompt and cache current draft.
   - On `ArrowDown`: advance towards newer prompts or restore the draft text.
   - Syncs with session history from `sessionsStore` and in-flight prompts.

3. **Drag-and-Drop Ingestion**:
   - Implement `onDragOver`, `onDragLeave`, and `onDrop` handlers on the composer and chat containers.
   - Ingest dropped files cleanly into `pasteAttachments` with size caps (under 1MB direct text extraction, or reference metadata), rendering clear dismissible chips.
   - Connect all visual feedback strings to `@zavorth/ui` i18n catalog across 37 locales.

4. **Command Palette Integration (Bloco 2)**:
   - Wire `CommandPaletteModal` to `$workspaceLayout` with instant keyboard actions:
     * `action-toggle-right-panel`: Toggles tool pane (`Ctrl+Shift+B`)
     * `action-open-terminal`: Switches to terminal view and opens pane
     * `action-open-files`: Switches to file explorer and opens pane
     * `action-open-browser`: Switches to local dev server browser preview
     * `action-open-changes`: Switches to Git working tree changes / diff
     * `action-toggle-split`: Toggles side-by-side split screen view
     * `action-theme-dark`, `action-theme-light`, `action-theme-system`: Instant appearance theme switching via `setDisplayPreference('mode', ...)`.
   - 100% of user copy declared in `@zavorth/ui` catalog across all 37 locales. Zero hardcoded strings.

5. **FilesPane Empty State Hub (Bloco 3)**:
   - When no file is currently selected in the Files explorer, replace the dead blank state with an active productivity hub.
   - Includes quick-action shortcuts: "Search" (auto-expands and focuses filename/grep search input) and "Terminal" (switches to terminal pane).
   - Displays clear keyboard shortcuts (`Ctrl+Shift+B` to toggle panel) and full localization across 37 locales.

6. **Sidebar Split Screen Discovery (Bloco 4)**:
   - Make split screen discovery natural and effortless directly from the conversations sidebar.
   - On hovering any session row (standard or pinned), display an "Open beside" split icon button (`IconLayoutColumns`) with localized tooltip `workspace.splitEditorHint`.
   - Clicking it or `Alt+Click` triggers `onSelectSession(id, true)` which immediately mounts the dual side-by-side chat view.

---

## 4. Consequences and Reversal Cost

- **Positive**: Native desktop UX; instant restore of user layout preferences; zero flicker; rapid prompt iteration; effortless file attachment; universal keyboard command palette navigation.
- **Negative**: Adds local storage state keys that must be versioned.
- **Reversal Cost**: Low. The storage schema is isolated behind pure functions `loadWorkspaceLayout()` and `saveWorkspaceLayout()`.

---

## 5. Mandatory Architecture Challenge Questions (20/20)

### A. Purpose and Necessity
1. **What real problem does this architecture solve?**
   It eliminates layout reset frustration on page reload and enables rapid, keyboard-centric prompt iteration, frictionless file attachment, and instant tool navigation.
2. **Are we accepting the requirement without questioning?**
   No. We evaluated whether layout belongs in backend sync vs local storage; local storage is the correct tier for single-device window geometry.
3. **Is this complexity necessary now?**
   Yes. These are core ergonomics expected of any tier-1 IDE (VS Code, Cursor, Antigravity).

### B. Use Cases (From Light to Extreme)
4. **Lightest use case**: A user types a single prompt in a fresh session and leaves the panel closed. Zero overhead.
5. **Expected everyday use case**: Developer works with Terminal open at 520px, refines prompts with `↑`, opens files via `Ctrl+K`, and drags a test file into the composer.
6. **Most extreme edge case**: User drops 50 files simultaneously, or a 500MB binary file, while localStorage is full or disabled (private browsing mode).
   *Mitigation*: File drops are bounded by count and size caps. If `localStorage` throws `QuotaExceededError` or is unavailable, pure in-memory fallback engages gracefully without throwing.
7. **10x to 100x load**: Rapidly pressing `↑` / `↓` across 1,000 sent prompts or spamming `Ctrl+K` commands.
   *Mitigation*: Prompt history operates in O(1) indexed array lookup. Command palette filters in O(N) where N < 100.
8. **Critical component down**: Gateway offline or Electron bridge disconnected.
   *Mitigation*: Layout persistence, prompt history, and command palette navigation are 100% local-first and function without any active network or backend connection.
9. **Malformed user input**: Corrupted localStorage JSON or invalid tab strings (e.g. `"malicious_tab"`).
   *Mitigation*: Schema validation strictly validates `rightPanelTab` against the union `'terminal' | 'files' | 'browser' | 'changes' | 'session' | 'studio' | 'widget'`. Invalid values revert to default.
10. **Concurrent modifications**: Two browser tabs running Vite dev server.
    *Mitigation*: Last write wins via atomic `setItem`; state is isolated per tab in React state.

### C. Coupling and Swapping ("Heart Swap")
11. **Which layers depend on concrete systems?**
    Only the low-level `localStorage` API call, which is wrapped in a testable, injectable interface.
12. **Which interfaces are exposed?**
    `WorkspaceLayoutState`, `loadWorkspaceLayout()`, `saveWorkspaceLayout()`, `$workspaceLayout`, and action helpers.
13. **What breaks if we replace localStorage tomorrow?**
    Nothing in the UI. Only the internal implementation of `workspaceLayoutStorage.ts` would change. Reversal cost is < 1 hour.
14. **Is there a single point of failure?**
    No. Storage failure safely degrades to default in-memory state.

### D. User Simplicity
15. **What does the user see and interact with?**
    Clean visual layout that simply "remembers" where they left it, intuitive `↑`/`↓` arrow navigation in the input, instant `Ctrl+K` commands, and a subtle dashed glow when dragging files over the composer.
16. **Does configuration require technical knowledge?**
    Zero configuration. It works out of the box.
17. **Would a non-technical user understand it?**
    Yes, it behaves identically to standard messaging apps and desktop terminals.

### E. Honesty and Limitations
18. **What are the real limitations?**
    Direct text ingestion via drag-and-drop is capped at 500KB per file to prevent DOM freeze. Large binaries should be referenced by workspace path rather than inlined into chat text.
19. **Are we omitting any important limitations?**
    No. Binary files (e.g. `.exe`, `.zip`) are not parsed as plaintext; their name and path metadata are attached.
20. **Maintenance cost in 6/12/24 months**:
    Near zero. Pure functions and typed contracts ensure zero drift.
