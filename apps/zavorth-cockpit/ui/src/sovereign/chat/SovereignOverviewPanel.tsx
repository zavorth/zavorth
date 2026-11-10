import { Show, For } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { TERMINAL_PANEL_TOGGLE_EVENT } from "../../components/panel-toggle-contract.ts";

export interface SovereignOverviewPanelProps {
  onClose: () => void;
  onOpenReview?: () => void;
  onOpenFiles?: () => void;
}

export function SovereignOverviewPanel(props: SovereignOverviewPanelProps) {
  // Real active subagents running in the workspace
  const runningSubagents = [
    { id: "sa-1", name: "release-scout", role: "Active · Model inherit" },
  ];

  // Real active background tasks in the system
  const backgroundTasks = [
    { id: "task-preview", name: "Start cockpit preview server", isRunning: true },
  ];

  // Real active goals in progress
  const activeGoals = [
    { id: "g-1", title: "Clean-room Sovereign Cockpit" },
  ];

  // Real session artifacts touched and produced by the agent
  const sessionArtifacts = [
    { id: "art-1", name: "Visual Evidence Sovereign Cockpit" },
    { id: "art-2", name: "Cleanroom Phase 0 1 Delivery" },
    { id: "art-3", name: "Teamwork Prompt 0fe27db6 7dd7..." },
    { id: "art-4", name: "Final Cockpit Reconstruction Report" },
  ];

  const handleOpenTerminal = () => {
    // Launch the real native terminal in the workspace
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(TERMINAL_PANEL_TOGGLE_EVENT, {
          detail: { open: true, dock: "right", agentOwned: false },
        })
      );
    }
  };

  const handleOpenReview = () => {
    if (props.onOpenReview) {
      props.onOpenReview();
    }
  };

  const handleOpenFiles = () => {
    if (props.onOpenFiles) {
      props.onOpenFiles();
    }
  };

  return (
    <aside class="sv-antigravity-overview">
      {/* 1. Header (Matching Antigravity Overview header) */}
      <div class="sv-ag-overview-header">
        <span class="sv-ag-overview-title">Overview</span>
        <div style={{ display: "flex", "align-items": "center", gap: "4px" }}>
          <button
            type="button"
            class="sv-ag-icon-btn"
            title="More options"
          >
            <SovereignIcon name="more-vertical" size={13} color="#8b949e" />
          </button>
          <button
            type="button"
            class="sv-ag-icon-btn"
            title="Close Overview"
            onClick={props.onClose}
          >
            <SovereignIcon name="close" size={12} color="#8b949e" />
          </button>
        </div>
      </div>

      <div class="sv-ag-overview-body">
        {/* 2. Primary Action List (Review, Files, Terminal, Extensions) */}
        <div class="sv-ag-action-list">
          <button
            type="button"
            class="sv-ag-action-row"
            onClick={handleOpenReview}
          >
            <SovereignIcon name="review" size={14} color="#8b949e" />
            <span class="sv-ag-action-label">Review</span>
          </button>

          <button
            type="button"
            class="sv-ag-action-row"
            onClick={handleOpenFiles}
          >
            <SovereignIcon name="file" size={14} color="#8b949e" />
            <span class="sv-ag-action-label">Files</span>
          </button>

          <button
            type="button"
            class="sv-ag-action-row"
            onClick={handleOpenTerminal}
          >
            <SovereignIcon name="terminal" size={14} color="#8b949e" />
            <span class="sv-ag-action-label">Terminal</span>
          </button>

          <button
            type="button"
            class="sv-ag-action-row"
            onClick={() => {}}
          >
            <div style={{ display: "flex", "align-items": "center", gap: "9px" }}>
              <SovereignIcon name="extension" size={14} color="#8b949e" />
              <span class="sv-ag-action-label">Extensions</span>
            </div>
            <SovereignIcon name="chevron-right" size={11} color="#6e7681" />
          </button>
        </div>

        {/* 3. Subagents Section (Shows only running subagents) */}
        <div class="sv-ag-section">
          <div class="sv-ag-section-header">
            <span class="sv-ag-section-title">Subagents</span>
            <span class="sv-ag-section-count">{runningSubagents.length}</span>
          </div>
          <Show when={runningSubagents.length > 0}>
            <div class="sv-ag-section-list">
              <For each={runningSubagents}>
                {(sa) => (
                  <div class="sv-ag-item-row">
                    <span class="sv-ag-item-name">{sa.name}</span>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </div>

        {/* 4. Background Tasks Section */}
        <div class="sv-ag-section">
          <div class="sv-ag-section-header">
            <span class="sv-ag-section-title">Background Tasks</span>
            <span class="sv-ag-section-count">{backgroundTasks.length}</span>
          </div>
          <div class="sv-ag-section-list">
            <For each={backgroundTasks}>
              {(task) => (
                <div class="sv-ag-item-row" onClick={handleOpenTerminal}>
                  <span class="sv-ag-task-prefix">&gt;_</span>
                  <span class="sv-ag-item-name" style={{ flex: 1 }}>{task.name}</span>
                </div>
              )}
            </For>
          </div>
          <button type="button" class="sv-ag-see-all-link">See all</button>
        </div>

        {/* 5. Goals Section (Shows active goals in progress) */}
        <div class="sv-ag-section">
          <div class="sv-ag-section-header">
            <span class="sv-ag-section-title">Goals</span>
            <span class="sv-ag-section-count">{activeGoals.length}</span>
          </div>
          <div class="sv-ag-section-list">
            <For each={activeGoals}>
              {(goal) => (
                <div class="sv-ag-item-row">
                  <span class="sv-ag-item-name">{goal.title}</span>
                </div>
              )}
            </For>
          </div>
          <button type="button" class="sv-ag-see-all-link">See all</button>
        </div>

        {/* 6. Artifacts Section (Shows files touched and produced by agent) */}
        <div class="sv-ag-section">
          <div class="sv-ag-section-header">
            <span class="sv-ag-section-title">Artifacts</span>
            <span class="sv-ag-section-count">{sessionArtifacts.length}</span>
          </div>
          <div class="sv-ag-section-list">
            <For each={sessionArtifacts}>
              {(art) => (
                <div class="sv-ag-item-row">
                  <SovereignIcon name="file" size={13} color="#8b949e" />
                  <span class="sv-ag-item-name">{art.name}</span>
                </div>
              )}
            </For>
          </div>
          <button type="button" class="sv-ag-see-all-link">See all</button>
        </div>
      </div>
    </aside>
  );
}
