import { createSignal, Show, For } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";

export type OverviewSubView =
  | "overview"
  | "review"
  | "files"
  | "terminal"
  | "extensions"
  | "subagents"
  | "tasks"
  | "goals"
  | "artifacts";

export interface SovereignOverviewPanelProps {
  onClose: () => void;
  onOpenStudio?: () => void;
}

export function SovereignOverviewPanel(props: SovereignOverviewPanelProps) {
  const [activeSubView, setActiveSubView] = createSignal<OverviewSubView>("overview");
  const [terminalInput, setTerminalInput] = createSignal("");
  const [terminalHistory, setTerminalHistory] = createSignal<string[]>([
    "Windows PowerShell 5.1",
    "Direitos Autorais (C) Microsoft Corporation. Todos os direitos reservados.",
    "",
    "PS C:\\DEV WORKSPACE> node scratch/serve-cockpit.cjs",
    "[Zavorth Cockpit Preview Server]",
    "  Listening on http://127.0.0.1:3333",
    "  Serving dist/control-ui",
    "  Status: Ready (200 OK)",
  ]);

  const [activeTab, setActiveTab] = createSignal<"powershell" | "cockpit-server">("powershell");
  const [fileSearch, setFileSearch] = createSignal("");
  const [copiedNotification, setCopiedNotification] = createSignal("");

  const showToast = (msg: string) => {
    setCopiedNotification(msg);
    setTimeout(() => setCopiedNotification(""), 2200);
  };

  const handleRunCommand = (cmd?: string) => {
    const textToRun = cmd || terminalInput().trim();
    if (!textToRun) return;
    setTerminalHistory((prev) => [
      ...prev,
      `PS C:\\DEV WORKSPACE> ${textToRun}`,
      textToRun.startsWith("npm test")
        ? "✓ 48 tests passed (0 failed) [1.24s]"
        : textToRun.startsWith("git status")
        ? "On branch feat/zavorth-desktop-sovereign-cleanroom\nChanges not staged for commit:\n  modified: SovereignChatView.tsx\n  modified: SovereignComposer.tsx"
        : textToRun.startsWith("ls") || textToRun.startsWith("dir")
        ? "apps/  packages/  scratch/  package.json  README.md"
        : `Command executed: ${textToRun} (exit code 0)`,
    ]);
    setTerminalInput("");
  };

  return (
    <aside
      class={`sv-overview-panel ${
        activeSubView() !== "overview" ? "sv-overview-expanded" : ""
      }`}
    >
      {/* Toast Notification */}
      <Show when={copiedNotification()}>
        <div class="sv-overview-toast">{copiedNotification()}</div>
      </Show>

      {/* 1. Main Overview View (Matching reference image) */}
      <Show when={activeSubView() === "overview"}>
        <div class="sv-overview-header">
          <span class="sv-overview-title">Overview</span>
          <div style={{ display: "flex", "align-items": "center", gap: "6px" }}>
            <button
              type="button"
              class="sv-icon-btn-ghost"
              title="Overview settings"
              onClick={() => showToast("Overview preferences")}
            >
              <SovereignIcon name="more-vertical" size={14} />
            </button>
            <button
              type="button"
              class="sv-icon-btn-ghost"
              title="Close Overview"
              onClick={props.onClose}
            >
              <SovereignIcon name="close" size={13} />
            </button>
          </div>
        </div>

        <div class="sv-overview-body">
          {/* A. Top Navigation Items */}
          <div class="sv-overview-nav-group">
            <button
              type="button"
              class="sv-overview-nav-btn"
              onClick={() => setActiveSubView("review")}
            >
              <SovereignIcon name="review" size={14} color="#8b949e" />
              <span>Review</span>
            </button>

            <button
              type="button"
              class="sv-overview-nav-btn"
              onClick={() => setActiveSubView("files")}
            >
              <SovereignIcon name="file" size={14} color="#8b949e" />
              <span>Files</span>
            </button>

            <button
              type="button"
              class="sv-overview-nav-btn"
              onClick={() => setActiveSubView("terminal")}
            >
              <SovereignIcon name="terminal" size={14} color="#8b949e" />
              <span>Terminal</span>
            </button>

            <button
              type="button"
              class="sv-overview-nav-btn"
              onClick={() => setActiveSubView("extensions")}
            >
              <div style={{ display: "flex", "align-items": "center", gap: "10px" }}>
                <SovereignIcon name="extension" size={14} color="#8b949e" />
                <span>Extensions</span>
              </div>
              <SovereignIcon name="chevron-right" size={11} color="#6e7681" />
            </button>
          </div>

          <div class="sv-overview-separator" />

          {/* B. Subagents Section */}
          <div class="sv-overview-section">
            <div
              class="sv-overview-section-header"
              onClick={() => setActiveSubView("subagents")}
            >
              <span class="sv-overview-section-title">Subagents</span>
              <span class="sv-overview-section-count">1</span>
            </div>
            <div
              class="sv-overview-item-row"
              onClick={() => setActiveSubView("subagents")}
            >
              <div class="sv-overview-item-bullet" />
              <div class="sv-overview-item-main">
                <span class="sv-overview-item-name">release-scout</span>
                <span class="sv-overview-item-sub">Active · Model inherit</span>
              </div>
            </div>
          </div>

          {/* C. Background Tasks Section */}
          <div class="sv-overview-section">
            <div
              class="sv-overview-section-header"
              onClick={() => setActiveSubView("tasks")}
            >
              <span class="sv-overview-section-title">Background Tasks</span>
              <span class="sv-overview-section-count">2</span>
            </div>
            <div class="sv-overview-item-row" onClick={() => setActiveSubView("tasks")}>
              <span class="sv-overview-task-prompt">&gt;_</span>
              <span class="sv-overview-item-name" style={{ flex: 1 }}>
                Start cockpit preview server
              </span>
              <span class="sv-overview-task-dot" title="Running on :3333" />
            </div>
            <button
              type="button"
              class="sv-overview-see-all-btn"
              onClick={() => setActiveSubView("tasks")}
            >
              See all
            </button>
          </div>

          {/* D. Goals Section */}
          <div class="sv-overview-section">
            <div
              class="sv-overview-section-header"
              onClick={() => setActiveSubView("goals")}
            >
              <span class="sv-overview-section-title">Goals</span>
              <span class="sv-overview-section-count">3</span>
            </div>
            <div class="sv-overview-item-row" onClick={() => setActiveSubView("goals")}>
              <SovereignIcon name="check" size={12} color="#10b981" />
              <span class="sv-overview-item-name">Clean-room Sovereign Cockpit</span>
            </div>
            <button
              type="button"
              class="sv-overview-see-all-btn"
              onClick={() => setActiveSubView("goals")}
            >
              See all
            </button>
          </div>

          {/* E. Artifacts Section */}
          <div class="sv-overview-section">
            <div
              class="sv-overview-section-header"
              onClick={() => setActiveSubView("artifacts")}
            >
              <span class="sv-overview-section-title">Artifacts</span>
              <span class="sv-overview-section-count">5</span>
            </div>
            <div
              class="sv-overview-item-row"
              onClick={() => setActiveSubView("artifacts")}
            >
              <SovereignIcon name="file-text" size={12} color="#8b949e" />
              <span class="sv-overview-item-name">Visual Evidence Sovereign Cockpit</span>
            </div>
            <div
              class="sv-overview-item-row"
              onClick={() => setActiveSubView("artifacts")}
            >
              <SovereignIcon name="file-text" size={12} color="#8b949e" />
              <span class="sv-overview-item-name">Cleanroom Phase 0 1 Delivery</span>
            </div>
            <div
              class="sv-overview-item-row"
              onClick={() => setActiveSubView("artifacts")}
            >
              <SovereignIcon name="file-text" size={12} color="#8b949e" />
              <span class="sv-overview-item-name">Teamwork Prompt 0fe27db6 7dd7...</span>
            </div>
            <div
              class="sv-overview-item-row"
              onClick={() => setActiveSubView("artifacts")}
            >
              <SovereignIcon name="file-text" size={12} color="#8b949e" />
              <span class="sv-overview-item-name">Final Cockpit Reconstruction Report</span>
            </div>
            <button
              type="button"
              class="sv-overview-see-all-btn"
              onClick={() => setActiveSubView("artifacts")}
            >
              See all
            </button>
          </div>
        </div>
      </Show>

      {/* 2. SubView: Terminal (Matching reference image 2) */}
      <Show when={activeSubView() === "terminal"}>
        <div class="sv-subview-header">
          <button
            type="button"
            class="sv-subview-back-btn"
            onClick={() => setActiveSubView("overview")}
          >
            <SovereignIcon name="arrow-left" size={13} />
            <span>Overview</span>
          </button>
          <span class="sv-subview-header-title">Terminal</span>
          <button
            type="button"
            class="sv-icon-btn-ghost"
            onClick={props.onClose}
            title="Close"
          >
            <SovereignIcon name="close" size={13} />
          </button>
        </div>

        <div class="sv-terminal-view-layout">
          {/* Terminal Tabs Bar */}
          <div class="sv-terminal-tabs-bar">
            <div
              class={`sv-terminal-tab ${activeTab() === "powershell" ? "sv-active" : ""}`}
              onClick={() => setActiveTab("powershell")}
            >
              <SovereignIcon name="terminal" size={12} />
              <span>powershell.exe</span>
            </div>
            <div
              class={`sv-terminal-tab ${activeTab() === "cockpit-server" ? "sv-active" : ""}`}
              onClick={() => setActiveTab("cockpit-server")}
            >
              <span class="sv-task-indicator-dot" />
              <span>serve-cockpit</span>
            </div>
            <button
              type="button"
              class="sv-terminal-add-tab-btn"
              onClick={() => handleRunCommand("echo New session started")}
              title="New Terminal"
            >
              +
            </button>
          </div>

          {/* Terminal Output Buffer */}
          <div class="sv-terminal-console-body">
            <For each={terminalHistory()}>
              {(line) => (
                <div
                  class={`sv-terminal-line ${
                    line.startsWith("PS")
                      ? "sv-line-cmd"
                      : line.startsWith("✓")
                      ? "sv-line-success"
                      : ""
                  }`}
                >
                  {line}
                </div>
              )}
            </For>
            <div class="sv-terminal-prompt-row">
              <span class="sv-terminal-prompt-prefix">PS C:\DEV WORKSPACE&gt;</span>
              <input
                type="text"
                class="sv-terminal-cli-input"
                value={terminalInput()}
                onInput={(e) => setTerminalInput(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleRunCommand();
                }}
                placeholder="type command (e.g. npm test, git status)..."
                autofocus
              />
            </div>
          </div>

          {/* Quick Terminal Actions */}
          <div class="sv-terminal-quick-bar">
            <span class="sv-quick-label">Presets:</span>
            <button
              type="button"
              class="sv-quick-btn"
              onClick={() => handleRunCommand("git status")}
            >
              git status
            </button>
            <button
              type="button"
              class="sv-quick-btn"
              onClick={() => handleRunCommand("npm test")}
            >
              npm test
            </button>
            <button
              type="button"
              class="sv-quick-btn"
              onClick={() => handleRunCommand("dir")}
            >
              dir
            </button>
          </div>
        </div>
      </Show>

      {/* 3. SubView: Review (Git diffs, working tree changes) */}
      <Show when={activeSubView() === "review"}>
        <div class="sv-subview-header">
          <button
            type="button"
            class="sv-subview-back-btn"
            onClick={() => setActiveSubView("overview")}
          >
            <SovereignIcon name="arrow-left" size={13} />
            <span>Overview</span>
          </button>
          <span class="sv-subview-header-title">Review Changes</span>
          <button
            type="button"
            class="sv-icon-btn-ghost"
            onClick={props.onClose}
            title="Close"
          >
            <SovereignIcon name="close" size={13} />
          </button>
        </div>

        <div class="sv-subview-body">
          <div class="sv-review-stats-card">
            <div class="sv-review-stat">
              <span class="sv-stat-num" style={{ color: "#10b981" }}>+3</span>
              <span class="sv-stat-label">Files Modified</span>
            </div>
            <div class="sv-review-stat">
              <span class="sv-stat-num" style={{ color: "#38bdf8" }}>+476</span>
              <span class="sv-stat-label">Insertions</span>
            </div>
            <div class="sv-review-stat">
              <span class="sv-stat-num" style={{ color: "#f87171" }}>-83</span>
              <span class="sv-stat-label">Deletions</span>
            </div>
          </div>

          <div class="sv-review-file-list">
            <div class="sv-review-file-item">
              <div class="sv-review-file-head">
                <SovereignIcon name="edit" size={12} color="#38bdf8" />
                <span class="sv-review-filename">SovereignChatView.tsx</span>
                <span class="sv-diff-badge" style={{ color: "#10b981" }}>+411</span>
                <span class="sv-diff-badge" style={{ color: "#f87171" }}>-71</span>
              </div>
              <div class="sv-review-diff-preview">
                <div class="sv-diff-line-del">- &lt;DetailsInspector /&gt;</div>
                <div class="sv-diff-line-add">+ &lt;SovereignOverviewPanel /&gt;</div>
                <div class="sv-diff-line-add">+ &lt;SovereignContextGauge /&gt;</div>
              </div>
            </div>

            <div class="sv-review-file-item">
              <div class="sv-review-file-head">
                <SovereignIcon name="edit" size={12} color="#38bdf8" />
                <span class="sv-review-filename">SovereignComposer.tsx</span>
                <span class="sv-diff-badge" style={{ color: "#10b981" }}>+65</span>
                <span class="sv-diff-badge" style={{ color: "#f87171" }}>-12</span>
              </div>
              <div class="sv-review-diff-preview">
                <div class="sv-diff-line-add">+ &lt;ClaudeContextMeter percentage={12} /&gt;</div>
              </div>
            </div>
          </div>

          <div class="sv-review-actions">
            <button
              type="button"
              class="sv-review-action-btn primary"
              onClick={() => showToast("Changes ready for commit")}
            >
              Stage All Changes
            </button>
            <button
              type="button"
              class="sv-review-action-btn"
              onClick={() => {
                if (typeof navigator !== "undefined" && navigator.clipboard) {
                  navigator.clipboard.writeText("git diff");
                  showToast("Diff copied to clipboard");
                }
              }}
            >
              Copy Diff
            </button>
          </div>
        </div>
      </Show>

      {/* 4. SubView: Files (Workspace File Explorer) */}
      <Show when={activeSubView() === "files"}>
        <div class="sv-subview-header">
          <button
            type="button"
            class="sv-subview-back-btn"
            onClick={() => setActiveSubView("overview")}
          >
            <SovereignIcon name="arrow-left" size={13} />
            <span>Overview</span>
          </button>
          <span class="sv-subview-header-title">Workspace Files</span>
          <button
            type="button"
            class="sv-icon-btn-ghost"
            onClick={props.onClose}
            title="Close"
          >
            <SovereignIcon name="close" size={13} />
          </button>
        </div>

        <div class="sv-subview-body">
          <div class="sv-file-search-bar">
            <SovereignIcon name="search" size={12} color="#6e7681" />
            <input
              type="text"
              class="sv-file-search-input"
              placeholder="Filter workspace files..."
              value={fileSearch()}
              onInput={(e) => setFileSearch(e.currentTarget.value)}
            />
          </div>

          <div class="sv-file-tree">
            <div class="sv-file-tree-item folder">
              <SovereignIcon name="folder" size={13} color="#8b949e" />
              <span>apps/zavorth-cockpit</span>
            </div>
            <div class="sv-file-tree-item file indented">
              <SovereignIcon name="file" size={12} color="#6e7681" />
              <span>ui/src/sovereign/chat/SovereignChatView.tsx</span>
            </div>
            <div class="sv-file-tree-item file indented">
              <SovereignIcon name="file" size={12} color="#6e7681" />
              <span>ui/src/sovereign/chat/SovereignComposer.tsx</span>
            </div>
            <div class="sv-file-tree-item file indented">
              <SovereignIcon name="file" size={12} color="#6e7681" />
              <span>ui/src/sovereign/theme/sovereign.css</span>
            </div>
            <div class="sv-file-tree-item folder">
              <SovereignIcon name="folder" size={13} color="#8b949e" />
              <span>packages/</span>
            </div>
            <div class="sv-file-tree-item folder">
              <SovereignIcon name="folder" size={13} color="#8b949e" />
              <span>scratch/</span>
            </div>
            <div class="sv-file-tree-item file">
              <SovereignIcon name="file" size={12} color="#6e7681" />
              <span>package.json</span>
            </div>
          </div>
        </div>
      </Show>

      {/* 5. SubView: Extensions (Sovereign Plugins & Capabilities) */}
      <Show when={activeSubView() === "extensions"}>
        <div class="sv-subview-header">
          <button
            type="button"
            class="sv-subview-back-btn"
            onClick={() => setActiveSubView("overview")}
          >
            <SovereignIcon name="arrow-left" size={13} />
            <span>Overview</span>
          </button>
          <span class="sv-subview-header-title">Extensions</span>
          <button
            type="button"
            class="sv-icon-btn-ghost"
            onClick={props.onClose}
            title="Close"
          >
            <SovereignIcon name="close" size={13} />
          </button>
        </div>

        <div class="sv-subview-body">
          <div class="sv-ext-card">
            <div class="sv-ext-head">
              <SovereignIcon name="extension" size={14} color="#38bdf8" />
              <div class="sv-ext-title-wrap">
                <span class="sv-ext-name">Sovereign Core Runtime</span>
                <span class="sv-ext-version">v2.0.0 · Active</span>
              </div>
            </div>
            <p class="sv-ext-desc">
              Clean-room DDD domain boundary manager and local agent runtime.
            </p>
          </div>

          <div class="sv-ext-card">
            <div class="sv-ext-head">
              <SovereignIcon name="dharma" size={14} color="#f59e0b" />
              <div class="sv-ext-title-wrap">
                <span class="sv-ext-name">Dharma Reasoning Spine</span>
                <span class="sv-ext-version">v1.4.2 · Active</span>
              </div>
            </div>
            <p class="sv-ext-desc">
              Continuous 1px timeline spine with collapsible thought and tool traces.
            </p>
          </div>

          <div class="sv-ext-card">
            <div class="sv-ext-head">
              <SovereignIcon name="terminal" size={14} color="#10b981" />
              <div class="sv-ext-title-wrap">
                <span class="sv-ext-name">Reverse Engineer Anything (REA)</span>
                <span class="sv-ext-version">v0.9.1 · Installed</span>
              </div>
            </div>
            <p class="sv-ext-desc">
              Native, managed, web and binary disassembly and inspection tools.
            </p>
          </div>
        </div>
      </Show>

      {/* 6. SubView: Subagents */}
      <Show when={activeSubView() === "subagents"}>
        <div class="sv-subview-header">
          <button
            type="button"
            class="sv-subview-back-btn"
            onClick={() => setActiveSubView("overview")}
          >
            <SovereignIcon name="arrow-left" size={13} />
            <span>Overview</span>
          </button>
          <span class="sv-subview-header-title">Subagents (1 Active)</span>
          <button
            type="button"
            class="sv-icon-btn-ghost"
            onClick={props.onClose}
            title="Close"
          >
            <SovereignIcon name="close" size={13} />
          </button>
        </div>

        <div class="sv-subview-body">
          <div class="sv-subagent-card">
            <div class="sv-subagent-head">
              <div class="sv-agent-avatar">RS</div>
              <div>
                <span class="sv-subagent-name">release-scout</span>
                <span class="sv-subagent-role">Release Scout & Research</span>
              </div>
              <span class="sv-subagent-badge-active">Active</span>
            </div>
            <p class="sv-subagent-desc">
              Compares software releases, changelogs and pull requests within policy boundaries.
            </p>
          </div>
        </div>
      </Show>

      {/* 7. SubView: Background Tasks */}
      <Show when={activeSubView() === "tasks"}>
        <div class="sv-subview-header">
          <button
            type="button"
            class="sv-subview-back-btn"
            onClick={() => setActiveSubView("overview")}
          >
            <SovereignIcon name="arrow-left" size={13} />
            <span>Overview</span>
          </button>
          <span class="sv-subview-header-title">Background Tasks</span>
          <button
            type="button"
            class="sv-icon-btn-ghost"
            onClick={props.onClose}
            title="Close"
          >
            <SovereignIcon name="close" size={13} />
          </button>
        </div>

        <div class="sv-subview-body">
          <div class="sv-task-row">
            <div class="sv-task-icon-status running" />
            <div class="sv-task-main">
              <span class="sv-task-name">Start cockpit preview server</span>
              <span class="sv-task-cmd">node scratch/serve-cockpit.cjs · Port 3333</span>
            </div>
            <button
              type="button"
              class="sv-task-stop-btn"
              title="Task is running"
              onClick={() => showToast("Server is actively serving port 3333")}
            >
              ■
            </button>
          </div>

          <div class="sv-task-row">
            <div class="sv-task-icon-status done" />
            <div class="sv-task-main">
              <span class="sv-task-name">Vite bundle precompression</span>
              <span class="sv-task-cmd">480 assets · 958 sidecars generated</span>
            </div>
            <span class="sv-task-done-badge">Done</span>
          </div>
        </div>
      </Show>

      {/* 8. SubView: Goals */}
      <Show when={activeSubView() === "goals"}>
        <div class="sv-subview-header">
          <button
            type="button"
            class="sv-subview-back-btn"
            onClick={() => setActiveSubView("overview")}
          >
            <SovereignIcon name="arrow-left" size={13} />
            <span>Overview</span>
          </button>
          <span class="sv-subview-header-title">Session Goals (3)</span>
          <button
            type="button"
            class="sv-icon-btn-ghost"
            onClick={props.onClose}
            title="Close"
          >
            <SovereignIcon name="close" size={13} />
          </button>
        </div>

        <div class="sv-subview-body">
          <div class="sv-goal-card done">
            <SovereignIcon name="check" size={14} color="#10b981" />
            <div>
              <span class="sv-goal-title">Clean-room Sovereign Cockpit Architecture</span>
              <span class="sv-goal-sub">100% DDD isolation score · No vendor lock-in</span>
            </div>
          </div>

          <div class="sv-goal-card done">
            <SovereignIcon name="check" size={14} color="#10b981" />
            <div>
              <span class="sv-goal-title">Dharma Continuous Execution Spine</span>
              <span class="sv-goal-sub">Real tool pills: edit, create, read, execute</span>
            </div>
          </div>

          <div class="sv-goal-card active">
            <div class="sv-goal-pulse" />
            <div>
              <span class="sv-goal-title">Claude Context Meter & Sovereign Overview</span>
              <span class="sv-goal-sub">Minimalist right-dock navigation and context ring</span>
            </div>
          </div>
        </div>
      </Show>

      {/* 9. SubView: Artifacts */}
      <Show when={activeSubView() === "artifacts"}>
        <div class="sv-subview-header">
          <button
            type="button"
            class="sv-subview-back-btn"
            onClick={() => setActiveSubView("overview")}
          >
            <SovereignIcon name="arrow-left" size={13} />
            <span>Overview</span>
          </button>
          <span class="sv-subview-header-title">Artifacts Gallery (5)</span>
          <button
            type="button"
            class="sv-icon-btn-ghost"
            onClick={props.onClose}
            title="Close"
          >
            <SovereignIcon name="close" size={13} />
          </button>
        </div>

        <div class="sv-subview-body">
          <div class="sv-artifact-row">
            <SovereignIcon name="file-text" size={14} color="#38bdf8" />
            <div class="sv-artifact-info">
              <span class="sv-artifact-title">Visual Evidence Sovereign Cockpit</span>
              <span class="sv-artifact-sub">Report · Markdown · 14.2 KB</span>
            </div>
          </div>

          <div class="sv-artifact-row">
            <SovereignIcon name="file-text" size={14} color="#38bdf8" />
            <div class="sv-artifact-info">
              <span class="sv-artifact-title">Cleanroom Phase 0 1 Delivery</span>
              <span class="sv-artifact-sub">Spec · Architectural contract</span>
            </div>
          </div>

          <div class="sv-artifact-row">
            <SovereignIcon name="file-text" size={14} color="#38bdf8" />
            <div class="sv-artifact-info">
              <span class="sv-artifact-title">Teamwork Prompt 0fe27db6 7dd7...</span>
              <span class="sv-artifact-sub">Snapshot · JSONL</span>
            </div>
          </div>

          <div class="sv-artifact-row">
            <SovereignIcon name="file-text" size={14} color="#38bdf8" />
            <div class="sv-artifact-info">
              <span class="sv-artifact-title">Final Cockpit Reconstruction Report</span>
              <span class="sv-artifact-sub">Report · Summary verification</span>
            </div>
          </div>
        </div>
      </Show>
    </aside>
  );
}
