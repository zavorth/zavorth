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
  const [hoveredSessionId, setHoveredSessionId] = createSignal<string | null>(null);
  const [contextMenuSessionId, setContextMenuSessionId] = createSignal<string | null>(null);

  if (typeof window !== "undefined") {
    window.addEventListener("click", () => setContextMenuSessionId(null));
  }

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

  const renderContextMenu = (item: SovereignSessionItem) => (
    <div class="sv-session-context-menu" onClick={(e) => e.stopPropagation()}>
      <div
        class="sv-context-menu-item"
        onClick={() => {
          const newT = prompt("Rename session:", item.title);
          if (newT) SovereignGatewayAdapter.renameSession(item.id, newT);
          setContextMenuSessionId(null);
        }}
      >
        <SovereignIcon name="edit" size={13} />
        <span>Rename</span>
      </div>
      <div
        class="sv-context-menu-item"
        onClick={() => {
          SovereignGatewayAdapter.togglePinSession(item.id);
          setContextMenuSessionId(null);
        }}
      >
        <SovereignIcon name="pin" size={13} />
        <span style={{ flex: 1 }}>{item.isPinned ? "Unpin" : "Pin"}</span>
        <span class="sv-context-shortcut">Alt+Shift+P</span>
      </div>
      <div
        class="sv-context-menu-item"
        onClick={() => setContextMenuSessionId(null)}
      >
        <SovereignIcon name="flag" size={13} />
        <span>Mark Unread</span>
      </div>
      <div class="sv-context-menu-divider" />
      <div
        class="sv-context-menu-item"
        onClick={() => {
          if (typeof navigator !== "undefined" && navigator.clipboard) {
            navigator.clipboard.writeText(item.title);
          }
          setContextMenuSessionId(null);
        }}
      >
        <SovereignIcon name="copy" size={13} />
        <span style={{ flex: 1 }}>Copy</span>
        <SovereignIcon name="chevron-right" size={11} color="#6e7681" />
      </div>
      <div
        class="sv-context-menu-item"
        onClick={() => setContextMenuSessionId(null)}
      >
        <SovereignIcon name="split" size={13} />
        <span style={{ flex: 1 }}>Split</span>
        <SovereignIcon name="chevron-right" size={11} color="#6e7681" />
      </div>
      <div class="sv-context-menu-divider" />
      <div
        class="sv-context-menu-item"
        onClick={() => {
          SovereignGatewayAdapter.archiveSession(item.id);
          setContextMenuSessionId(null);
        }}
      >
        <SovereignIcon name="archive" size={13} />
        <span style={{ flex: 1 }}>Archive</span>
        <span class="sv-context-shortcut">Ctrl+Alt+A</span>
      </div>
      <div
        class="sv-context-menu-item sv-danger"
        onClick={() => {
          SovereignGatewayAdapter.deleteSession(item.id);
          setContextMenuSessionId(null);
        }}
      >
        <SovereignIcon name="trash" size={13} />
        <span>Delete</span>
      </div>
    </div>
  );

  return (
    <aside class="sv-unified-sidebar">
      {/* 1. Sovereign Workspace Header (Bespoke Identity, Clean & Modern) */}
      <div class="sv-sidebar-header-row">
        <div class="sv-sidebar-workspace-title" onClick={() => handleNav("/")}>
          <div class="sv-sovereign-mark-badge">Z</div>
          <span class="sv-sovereign-ws-label">DEV WORKSPACE</span>
        </div>

        <div class="sv-sidebar-header-actions">
          <button type="button" class="sv-sidebar-nav-icon-btn" title="Search (Ctrl+K)">
            <SovereignIcon name="search" size={15} />
          </button>
          <button type="button" class="sv-sidebar-nav-icon-btn" title="Toggle Sidebar">
            <SovereignIcon name="sidebar" size={15} />
          </button>
        </div>
      </div>

      {/* 2. Primary Action: + New Conversation with Sovereign Command Hint */}
      <div class="sv-sidebar-action-wrap">
        <button
          type="button"
          class="sv-new-convo-btn"
          onClick={handleNewConversation}
        >
          <div class="sv-new-convo-left">
            <SovereignIcon name="plus" size={14} />
            <span>New Conversation</span>
          </div>
          <span class="sv-shortcut-hint">Ctrl+N</span>
        </button>
      </div>

      {/* 3. Core Shortcuts */}
      <div class="sv-sidebar-shortcuts">
        <div
          class="sv-shortcut-item"
          onClick={() => handleNav("/workboard")}
        >
          <SovereignIcon name="pulse" size={14} color="#8b949e" />
          <span>Automations</span>
        </div>
        <div
          class="sv-shortcut-item"
          onClick={() => handleNav("/settings")}
        >
          <SovereignIcon name="box" size={14} color="#8b949e" />
          <span>Customizations</span>
        </div>
      </div>

      {/* Scrollable Middle Body */}
      <div class="sv-sidebar-scroll-area">
        {/* 4. Pinned Conversations */}
        <Show when={pinnedSessions().length > 0}>
          <div class="sv-sidebar-group">
            <div class="sv-group-title">PINNED</div>

            <div class="sv-group-items">
              <For each={pinnedSessions()}>
                {(pin) => {
                  const isActive = () => activeSessionId() === pin.id;
                  const isThinking = () => SovereignGatewayAdapter.isSessionThinking(pin.id);
                  const isHovered = () => hoveredSessionId() === pin.id;
                  const isMenuOpen = () => contextMenuSessionId() === pin.id;

                  return (
                    <div
                      class={`sv-pinned-session-item ${isActive() ? "sv-active" : ""} ${isThinking() ? "sv-thinking" : ""}`}
                      onClick={() => handleSelectSession(pin.id)}
                      onMouseEnter={() => setHoveredSessionId(pin.id)}
                      onMouseLeave={() => {
                        if (!isMenuOpen()) setHoveredSessionId(null);
                      }}
                    >
                      <div class="sv-session-top-line">
                        <div class="sv-session-title-wrap">
                          <Show when={isThinking()}>
                            <span class="sv-thinking-beacon" />
                          </Show>
                          <span class="sv-session-title">{pin.title}</span>
                        </div>

                        <div class="sv-session-tail" onClick={(e) => e.stopPropagation()}>
                          <Show when={!isHovered() && !isMenuOpen()}>
                            <span class="sv-session-time">{pin.timeAgo}</span>
                          </Show>
                          <Show when={isHovered() || isMenuOpen()}>
                            <div class="sv-session-inline-actions">
                              <button
                                type="button"
                                class="sv-session-hover-btn"
                                title="Archive"
                                onClick={() => SovereignGatewayAdapter.archiveSession(pin.id)}
                              >
                                <SovereignIcon name="archive" size={13} />
                              </button>
                              <button
                                type="button"
                                class="sv-session-hover-btn"
                                title="Unpin"
                                onClick={() => SovereignGatewayAdapter.togglePinSession(pin.id)}
                              >
                                <SovereignIcon name="pin" size={13} />
                              </button>
                              <div style={{ position: "relative" }}>
                                <button
                                  type="button"
                                  class={`sv-session-hover-btn ${isMenuOpen() ? "sv-active" : ""}`}
                                  title="More options"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setContextMenuSessionId((p) => (p === pin.id ? null : pin.id));
                                  }}
                                >
                                  <SovereignIcon name="more-vertical" size={13} />
                                </button>
                                <Show when={isMenuOpen()}>
                                  {renderContextMenu(pin)}
                                </Show>
                              </div>
                            </div>
                          </Show>
                        </div>
                      </div>

                      <div class="sv-session-workspace-sub">
                        <SovereignIcon name="folder" size={11} color="#6e7681" />
                        <span>{pin.workspace}</span>
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>
          </div>
        </Show>

        {/* 5. Projects Section (Sovereign Tree Hierarchy) */}
        <div class="sv-sidebar-group" style={{ "margin-top": "14px" }}>
          <div class="sv-group-header-row">
            <span class="sv-group-title" style={{ padding: 0 }}>PROJECTS</span>
            <div class="sv-group-header-actions">
              <button type="button" class="sv-group-action-btn" title="Filter Projects">
                <SovereignIcon name="filter" size={13} />
              </button>
              <button type="button" class="sv-group-action-btn" title="New Folder">
                <SovereignIcon name="folder-plus" size={13} />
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

          {/* Indented Sessions Tree */}
          <Show when={workspaceExpanded()}>
            <div class="sv-vscode-tree-container">
              <For each={projectSessions()}>
                {(item) => {
                  const isActive = () => activeSessionId() === item.id;
                  const isThinking = () => SovereignGatewayAdapter.isSessionThinking(item.id);
                  const isHovered = () => hoveredSessionId() === item.id;
                  const isMenuOpen = () => contextMenuSessionId() === item.id;

                  return (
                    <div
                      class={`sv-project-session-item ${isActive() ? "sv-active" : ""} ${isThinking() ? "sv-thinking" : ""}`}
                      onClick={() => handleSelectSession(item.id)}
                      onMouseEnter={() => setHoveredSessionId(item.id)}
                      onMouseLeave={() => {
                        if (!isMenuOpen()) setHoveredSessionId(null);
                      }}
                    >
                      <div class="sv-session-title-wrap">
                        <Show when={isThinking()}>
                          <span class="sv-thinking-beacon" />
                        </Show>
                        <span class="sv-session-title">{item.title}</span>
                      </div>

                      <div class="sv-session-tail" onClick={(e) => e.stopPropagation()}>
                        <Show when={!isHovered() && !isMenuOpen()}>
                          {item.timeAgo && (
                            <span class="sv-session-time">{item.timeAgo}</span>
                          )}
                          {(item.hasDragHandle || isActive()) && (
                            <span class="sv-drag-handle">
                              <SovereignIcon name="drag-handle" size={12} color="#6e7681" />
                            </span>
                          )}
                        </Show>

                        <Show when={isHovered() || isMenuOpen()}>
                          <div class="sv-session-inline-actions">
                            <button
                              type="button"
                              class="sv-session-hover-btn"
                              title="Archive"
                              onClick={() => SovereignGatewayAdapter.archiveSession(item.id)}
                            >
                              <SovereignIcon name="archive" size={13} />
                            </button>
                            <button
                              type="button"
                              class="sv-session-hover-btn"
                              title="Pin"
                              onClick={() => SovereignGatewayAdapter.togglePinSession(item.id)}
                            >
                              <SovereignIcon name="pin" size={13} />
                            </button>
                            <div style={{ position: "relative" }}>
                              <button
                                type="button"
                                class={`sv-session-hover-btn ${isMenuOpen() ? "sv-active" : ""}`}
                                title="More options"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setContextMenuSessionId((p) => (p === item.id ? null : item.id));
                                }}
                              >
                                <SovereignIcon name="more-vertical" size={13} />
                              </button>
                              <Show when={isMenuOpen()}>
                                {renderContextMenu(item)}
                              </Show>
                            </div>
                          </div>
                        </Show>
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
          <SovereignIcon name="settings" size={15} color="#8b949e" />
          <span>Settings</span>
        </div>
      </div>
    </aside>
  );
}
