import type { JSX } from "solid-js";
import { createSignal, createMemo, For, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignGatewayAdapter, type SovereignSessionItem } from "../gateway/SovereignGatewayAdapter.ts";

export interface SovereignSidebarProps {
  currentPath?: string;
  onNavigate?: (path: string) => void;
  activeSessionId?: string;
  onSelectSession?: (sessionId: string) => void;
}

export function SovereignSidebar(props: SovereignSidebarProps): JSX.Element {
  const sessions = SovereignGatewayAdapter.useSessions();
  const activeSessionId = SovereignGatewayAdapter.useActiveSessionId();
  const [workspaceExpanded, setWorkspaceExpanded] = createSignal(true);

  // Filter pinned sessions vs project tree sessions dynamically
  const pinnedSessions = createMemo(() => sessions().filter((s) => s.isPinned));
  const projectSessions = createMemo(() => sessions().filter((s) => !s.isPinned));

  const handleNav = (path: string) => {
    if (props.onNavigate) {
      props.onNavigate(path);
    } else if (typeof window !== "undefined") {
      if (path === "/" || path === "/workboard" || path === "/settings") {
        window.history.pushState({}, "", path);
        window.dispatchEvent(new PopStateEvent("popstate"));
      } else {
        window.location.assign(path);
      }
    }
  };

  const handleSelectSession = (id: string) => {
    SovereignGatewayAdapter.setActiveSession(id);
    props.onSelectSession?.(id);
  };

  const handleNewConversation = () => {
    const newId = SovereignGatewayAdapter.createConversation();
    props.onSelectSession?.(newId);
  };

  return (
    <aside class="sv-unified-sidebar">
      {/* 0. Top Window Menu Bar (Native Luxury Style) */}
      <div class="sv-sidebar-menu-row">
        <span class="sv-sidebar-menu-item">Zavorth</span>
        <span class="sv-sidebar-menu-item">Workspace</span>
        <span class="sv-sidebar-menu-item">View</span>
      </div>

      {/* 1. Top Utility Header */}
      <div class="sv-sidebar-header-row">
        <div class="sv-sidebar-logo-group">
          {/* Antigravity / Zavorth Crest Logo */}
          <div class="sv-sidebar-app-logo" title="Zavorth Sovereign" onClick={() => handleNav("/")}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#f1f3f7" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 2L2 22h20L12 2z" />
              <path d="M8 15h8" />
            </svg>
          </div>
          <button type="button" class="sv-sidebar-nav-icon-btn" title="Toggle Sidebar">
            <SovereignIcon name="sidebar" size={16} />
          </button>
          <button type="button" class="sv-sidebar-nav-icon-btn" title="Back">
            <SovereignIcon name="arrow-left" size={15} />
          </button>
          <button type="button" class="sv-sidebar-nav-icon-btn" title="Forward">
            <SovereignIcon name="arrow-right" size={15} />
          </button>
        </div>

        <button type="button" class="sv-sidebar-nav-icon-btn" title="Search">
          <SovereignIcon name="search" size={16} />
        </button>
      </div>

      {/* 2. Primary Action: + New Conversation */}
      <div class="sv-sidebar-action-wrap">
        <button
          type="button"
          class="sv-new-convo-btn"
          onClick={handleNewConversation}
        >
          <SovereignIcon name="plus" size={15} />
          <span>New Conversation</span>
        </button>
      </div>

      {/* 3. Core Shortcuts */}
      <div class="sv-sidebar-shortcuts">
        <div
          class="sv-shortcut-item"
          onClick={() => handleNav("/workboard")}
        >
          <SovereignIcon name="clock" size={15} color="#8b949e" />
          <span>Automations</span>
        </div>
        <div
          class="sv-shortcut-item"
          onClick={() => handleNav("/settings")}
        >
          <SovereignIcon name="box" size={15} color="#8b949e" />
          <span>Customizations</span>
        </div>
      </div>

      {/* Scrollable Middle Body */}
      <div class="sv-sidebar-scroll-area">
        {/* 4. Pinned Conversations */}
        <div class="sv-sidebar-group">
          <div class="sv-group-title">Pinned Conversations</div>

          <div class="sv-group-items">
            <For each={pinnedSessions()}>
              {(pin) => (
                <div
                  class={`sv-pinned-session-item ${activeSessionId() === pin.id ? "sv-active" : ""}`}
                  onClick={() => handleSelectSession(pin.id)}
                >
                  <div class="sv-session-top-line">
                    <span class="sv-session-title">{pin.title}</span>
                    <span class="sv-session-time">{pin.timeAgo}</span>
                  </div>
                  <div class="sv-session-workspace-sub">
                    <SovereignIcon name="folder" size={12} color="#6e7681" />
                    <span>{pin.workspace}</span>
                  </div>
                </div>
              )}
            </For>
          </div>
        </div>

        {/* 5. Projects Section (VS Code Tree Hierarchy) */}
        <div class="sv-sidebar-group" style={{ "margin-top": "14px" }}>
          <div class="sv-group-header-row">
            <span class="sv-group-title" style={{ padding: 0 }}>Projects</span>
            <div class="sv-group-header-actions">
              <button type="button" class="sv-group-action-btn" title="Filter Projects">
                <SovereignIcon name="filter" size={14} />
              </button>
              <button type="button" class="sv-group-action-btn" title="New Folder">
                <SovereignIcon name="folder-plus" size={14} />
              </button>
            </div>
          </div>

          {/* Workspace Folder Header Row */}
          <div
            class="sv-workspace-folder-row"
            onClick={() => setWorkspaceExpanded((prev) => !prev)}
          >
            <SovereignIcon
              name={workspaceExpanded() ? "chevron-down" : "chevron-right"}
              size={11}
              color="#6e7681"
            />
            <SovereignIcon name="folder" size={14} color="#8b949e" />
            <span class="sv-workspace-folder-name">DEV WORKSPACE</span>
          </div>

          {/* Indented Sessions Tree (VS Code File Hierarchy) */}
          <Show when={workspaceExpanded()}>
            <div class="sv-vscode-tree-container">
              <For each={projectSessions()}>
                {(item) => {
                  const isActive = () => activeSessionId() === item.id;
                  return (
                    <div
                      class={`sv-project-session-item ${isActive() ? "sv-active" : ""}`}
                      onClick={() => handleSelectSession(item.id)}
                    >
                      <span class="sv-session-title">{item.title}</span>

                      <div class="sv-session-tail">
                        {item.timeAgo && (
                          <span class="sv-session-time">{item.timeAgo}</span>
                        )}
                        {(item.hasDragHandle || isActive()) && (
                          <span class="sv-drag-handle">
                            <SovereignIcon name="drag-handle" size={13} color="#6e7681" />
                          </span>
                        )}
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>
          </Show>
        </div>
      </div>

      {/* 6. Pinned Bottom Footer */}
      <div class="sv-sidebar-footer">
        <div
          class="sv-footer-settings-btn"
          onClick={() => handleNav("/settings")}
        >
          <SovereignIcon name="settings" size={16} color="#8b949e" />
          <span>Settings</span>
        </div>
      </div>
    </aside>
  );
}
