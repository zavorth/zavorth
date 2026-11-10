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
  const archivedSessions = SovereignGatewayAdapter.useArchivedSessions();
  const activeSessionId = SovereignGatewayAdapter.useActiveSessionId();

  const [workspaceExpanded, setWorkspaceExpanded] = createSignal(true);
  const [hoveredSessionId, setHoveredSessionId] = createSignal<string | null>(null);

  // Floating Context Menu target
  const [contextMenuTarget, setContextMenuTarget] = createSignal<{
    session: SovereignSessionItem;
    x: number;
    y: number;
  } | null>(null);

  // Modals state
  const [sessionToDelete, setSessionToDelete] = createSignal<SovereignSessionItem | null>(null);
  const [sessionToRename, setSessionToRename] = createSignal<SovereignSessionItem | null>(null);
  const [renameInputValue, setRenameInputValue] = createSignal("");
  const [showArchivedModal, setShowArchivedModal] = createSignal(false);
  const [toastMessage, setToastMessage] = createSignal<string | null>(null);

  if (typeof window !== "undefined") {
    window.addEventListener("click", () => setContextMenuTarget(null));
  }

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  // Filter pinned sessions vs project tree sessions dynamically
  const pinnedSessions = createMemo(() => sessions().filter((s) => s.isPinned));
  const projectSessions = createMemo(() => sessions().filter((s) => !s.isPinned));

  const handleNav = (path: string) => {
    if (props.onNavigate) {
      props.onNavigate(path);
    } else if (typeof window !== "undefined") {
      if (path === "/" || path === "/workboard" || path === "/automations" || path === "/cron" || path === "/customizations" || path === "/marketplace" || path === "/settings") {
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

  const onOpenContextMenu = (e: MouseEvent, item: SovereignSessionItem) => {
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const menuW = 195;
    const menuH = 240;
    // Position to the right side of the item
    let x = rect.right + 10;
    if (typeof window !== "undefined" && x + menuW > window.innerWidth - 10) {
      x = rect.left - menuW - 10;
    }
    let y = rect.top - 6;
    if (typeof window !== "undefined" && y + menuH > window.innerHeight - 10) {
      y = window.innerHeight - menuH - 10;
    }
    setContextMenuTarget({ session: item, x, y });
  };

  return (
    <aside class="sv-unified-sidebar">
      {/* 1. Sovereign Application Header (Clean & Modern App Identity) */}
      <div class="sv-sidebar-header-row">
        <div class="sv-sidebar-workspace-title" onClick={() => handleNav("/")} title="Zavorth Cockpit">
          <span class="sv-sovereign-app-title">Zavorth</span>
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
          onClick={() => handleNav("/automations")}
        >
          <SovereignIcon name="pulse" size={14} color="#8b949e" />
          <span>Automations</span>
        </div>
        <div
          class="sv-shortcut-item"
          onClick={() => handleNav("/customizations")}
        >
          <SovereignIcon name="box" size={14} color="#8b949e" />
          <span>Customizations</span>
        </div>
        <Show when={archivedSessions().length > 0}>
          <div
            class="sv-shortcut-item"
            onClick={() => setShowArchivedModal(true)}
          >
            <SovereignIcon name="archive" size={14} color="#8b949e" />
            <span>Archived ({archivedSessions().length})</span>
          </div>
        </Show>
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
                  const isMenuOpen = () => contextMenuTarget()?.session.id === pin.id;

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
                          <Show when={pin.isUnread}>
                            <span class="sv-unread-dot" title="Unread" />
                          </Show>
                          <span class="sv-session-title">{pin.title}</span>
                          <Show when={isThinking()}>
                            <span class="sv-thinking-dots-anim" title="Agent thinking...">
                              <span class="sv-pulse-dot" />
                              <span class="sv-pulse-dot" />
                              <span class="sv-pulse-dot" />
                              <span class="sv-pulse-dot" />
                            </span>
                          </Show>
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
                                onClick={(e) => {
                                  e.stopPropagation();
                                  SovereignGatewayAdapter.archiveSession(pin.id);
                                  showToast("Session archived");
                                }}
                              >
                                <SovereignIcon name="archive" size={13} />
                              </button>
                              <button
                                type="button"
                                class="sv-session-hover-btn"
                                title="Unpin"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  SovereignGatewayAdapter.togglePinSession(pin.id);
                                  showToast("Unpinned session");
                                }}
                              >
                                <SovereignIcon name="pin" size={13} />
                              </button>
                              <button
                                type="button"
                                class={`sv-session-hover-btn ${isMenuOpen() ? "sv-active" : ""}`}
                                title="More options"
                                onClick={(e) => onOpenContextMenu(e, pin)}
                              >
                                <SovereignIcon name="more-vertical" size={13} />
                              </button>
                            </div>
                          </Show>
                        </div>
                      </div>

                      {/* Subtitle with Project/Workspace underneath */}
                      <div class="sv-session-workspace-sub">
                        <SovereignIcon name="folder" size={11} color="#6e7681" />
                        <span>{pin.workspace || "DEV WORKSPACE"}</span>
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

          {/* Workspace Folder Header Row - fully collapsible */}
          <div
            class="sv-workspace-folder-row"
            onClick={() => setWorkspaceExpanded((prev) => !prev)}
            title="Click to toggle workspace folder"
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
                  const isMenuOpen = () => contextMenuTarget()?.session.id === item.id;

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
                        <Show when={item.isUnread}>
                          <span class="sv-unread-dot" title="Unread" />
                        </Show>
                        <span class="sv-session-title">{item.title}</span>
                        {/* Animated thinking dots wave ONLY when agent is running/thinking */}
                        <Show when={isThinking()}>
                          <span class="sv-thinking-dots-anim" title="Agent thinking...">
                            <span class="sv-pulse-dot" />
                            <span class="sv-pulse-dot" />
                            <span class="sv-pulse-dot" />
                            <span class="sv-pulse-dot" />
                          </span>
                        </Show>
                      </div>

                      <div class="sv-session-tail" onClick={(e) => e.stopPropagation()}>
                        <Show when={!isHovered() && !isMenuOpen()}>
                          {item.timeAgo && (
                            <span class="sv-session-time">{item.timeAgo}</span>
                          )}
                        </Show>

                        <Show when={isHovered() || isMenuOpen()}>
                          <div class="sv-session-inline-actions">
                            <button
                              type="button"
                              class="sv-session-hover-btn"
                              title="Archive"
                              onClick={(e) => {
                                e.stopPropagation();
                                SovereignGatewayAdapter.archiveSession(item.id);
                                showToast("Session archived");
                              }}
                            >
                              <SovereignIcon name="archive" size={13} />
                            </button>
                            <button
                              type="button"
                              class="sv-session-hover-btn"
                              title="Pin"
                              onClick={(e) => {
                                e.stopPropagation();
                                SovereignGatewayAdapter.togglePinSession(item.id);
                                showToast("Pinned session");
                              }}
                            >
                              <SovereignIcon name="pin" size={13} />
                            </button>
                            <button
                              type="button"
                              class={`sv-session-hover-btn ${isMenuOpen() ? "sv-active" : ""}`}
                              title="More options"
                              onClick={(e) => onOpenContextMenu(e, item)}
                            >
                              <SovereignIcon name="more-vertical" size={13} />
                            </button>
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

      {/* Floating Context Menu - Positioned to the right of the row into open canvas */}
      <Show when={contextMenuTarget()}>
        {(target) => (
          <div
            class="sv-session-context-menu"
            style={{
              position: "fixed",
              top: `${target().y}px`,
              left: `${target().x}px`,
              "z-index": "9999",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              class="sv-context-menu-item"
              onClick={() => {
                setSessionToRename(target().session);
                setRenameInputValue(target().session.title);
                setContextMenuTarget(null);
              }}
            >
              <SovereignIcon name="edit" size={13} />
              <span>Rename</span>
            </div>
            <div
              class="sv-context-menu-item"
              onClick={() => {
                SovereignGatewayAdapter.togglePinSession(target().session.id);
                showToast(target().session.isPinned ? "Unpinned session" : "Pinned session");
                setContextMenuTarget(null);
              }}
            >
              <SovereignIcon name="pin" size={13} />
              <span style={{ flex: 1 }}>{target().session.isPinned ? "Unpin" : "Pin"}</span>
              <span class="sv-context-shortcut">Alt+Shift+P</span>
            </div>
            <div
              class="sv-context-menu-item"
              onClick={() => {
                SovereignGatewayAdapter.toggleUnreadSession(target().session.id);
                showToast(target().session.isUnread ? "Marked as read" : "Marked as unread");
                setContextMenuTarget(null);
              }}
            >
              <SovereignIcon name="flag" size={13} />
              <span>{target().session.isUnread ? "Mark Read" : "Mark Unread"}</span>
            </div>
            <div class="sv-context-menu-divider" />
            <div
              class="sv-context-menu-item"
              onClick={() => {
                if (typeof navigator !== "undefined" && navigator.clipboard) {
                  navigator.clipboard.writeText(target().session.title);
                }
                showToast("Conversation title copied to clipboard");
                setContextMenuTarget(null);
              }}
            >
              <SovereignIcon name="copy" size={13} />
              <span style={{ flex: 1 }}>Copy</span>
              <SovereignIcon name="chevron-right" size={11} color="#6e7681" />
            </div>
            <div
              class="sv-context-menu-item"
              onClick={() => {
                showToast("Split pane view activated");
                setContextMenuTarget(null);
              }}
            >
              <SovereignIcon name="split" size={13} />
              <span style={{ flex: 1 }}>Split</span>
              <SovereignIcon name="chevron-right" size={11} color="#6e7681" />
            </div>
            <div class="sv-context-menu-divider" />
            <div
              class="sv-context-menu-item"
              onClick={() => {
                SovereignGatewayAdapter.archiveSession(target().session.id);
                showToast("Session moved to archived conversations");
                setContextMenuTarget(null);
              }}
            >
              <SovereignIcon name="archive" size={13} />
              <span style={{ flex: 1 }}>Archive</span>
              <span class="sv-context-shortcut">Ctrl+Alt+A</span>
            </div>
            <div
              class="sv-context-menu-item sv-danger"
              onClick={() => {
                setSessionToDelete(target().session);
                setContextMenuTarget(null);
              }}
            >
              <SovereignIcon name="trash" size={13} />
              <span>Delete</span>
            </div>
          </div>
        )}
      </Show>

      {/* Delete Confirmation Modal */}
      <Show when={sessionToDelete()}>
        {(item) => (
          <div class="sv-modal-backdrop" onClick={() => setSessionToDelete(null)}>
            <div class="sv-modal-dialog" onClick={(e) => e.stopPropagation()}>
              <div class="sv-modal-header">
                <span class="sv-modal-title">Delete Conversation</span>
                <button
                  type="button"
                  class="sv-modal-close-btn"
                  onClick={() => setSessionToDelete(null)}
                >
                  <SovereignIcon name="close" size={14} />
                </button>
              </div>
              <div class="sv-modal-body">
                Are you sure you want to permanently delete <strong>"{item().title}"</strong>? This action cannot be undone.
              </div>
              <div class="sv-modal-footer">
                <button
                  type="button"
                  class="sv-modal-btn sv-modal-cancel"
                  onClick={() => setSessionToDelete(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  class="sv-modal-btn sv-modal-danger"
                  onClick={() => {
                    SovereignGatewayAdapter.deleteSession(item().id);
                    setSessionToDelete(null);
                    showToast("Conversation deleted");
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </Show>

      {/* Rename Conversation Modal */}
      <Show when={sessionToRename()}>
        {(item) => (
          <div class="sv-modal-backdrop" onClick={() => setSessionToRename(null)}>
            <div class="sv-modal-dialog" onClick={(e) => e.stopPropagation()}>
              <div class="sv-modal-header">
                <span class="sv-modal-title">Rename Conversation</span>
                <button
                  type="button"
                  class="sv-modal-close-btn"
                  onClick={() => setSessionToRename(null)}
                >
                  <SovereignIcon name="close" size={14} />
                </button>
              </div>
              <div class="sv-modal-body">
                <input
                  type="text"
                  class="sv-modal-input"
                  value={renameInputValue()}
                  onInput={(e) => setRenameInputValue(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      SovereignGatewayAdapter.renameSession(item().id, renameInputValue());
                      setSessionToRename(null);
                      showToast("Conversation renamed");
                    } else if (e.key === "Escape") {
                      setSessionToRename(null);
                    }
                  }}
                  autofocus
                />
              </div>
              <div class="sv-modal-footer">
                <button
                  type="button"
                  class="sv-modal-btn sv-modal-cancel"
                  onClick={() => setSessionToRename(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  class="sv-modal-btn sv-modal-primary"
                  onClick={() => {
                    SovereignGatewayAdapter.renameSession(item().id, renameInputValue());
                    setSessionToRename(null);
                    showToast("Conversation renamed");
                  }}
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        )}
      </Show>

      {/* Archived Conversations Modal */}
      <Show when={showArchivedModal()}>
        <div class="sv-modal-backdrop" onClick={() => setShowArchivedModal(false)}>
          <div class="sv-modal-dialog" style={{ width: "460px" }} onClick={(e) => e.stopPropagation()}>
            <div class="sv-modal-header">
              <span class="sv-modal-title">Archived Conversations</span>
              <button
                type="button"
                class="sv-modal-close-btn"
                onClick={() => setShowArchivedModal(false)}
              >
                <SovereignIcon name="close" size={14} />
              </button>
            </div>
            <div class="sv-modal-body" style={{ "max-height": "320px", "overflow-y": "auto", display: "flex", "flex-direction": "column", gap: "8px" }}>
              <For
                each={archivedSessions()}
                fallback={<div style={{ color: "#6e7681", "font-size": "12px", "text-align": "center", padding: "16px 0" }}>No archived conversations</div>}
              >
                {(arch) => (
                  <div
                    style={{
                      display: "flex",
                      "align-items": "center",
                      "justify-content": "space-between",
                      padding: "8px 10px",
                      background: "rgba(255, 255, 255, 0.04)",
                      "border-radius": "6px",
                      border: "1px solid rgba(255, 255, 255, 0.06)",
                    }}
                  >
                    <div style={{ display: "flex", "flex-direction": "column", overflow: "hidden", "margin-right": "10px" }}>
                      <span style={{ color: "#f1f3f7", "font-size": "12.5px", "white-space": "nowrap", overflow: "hidden", "text-overflow": "ellipsis" }}>
                        {arch.title}
                      </span>
                      <span style={{ color: "#6e7681", "font-size": "11px" }}>
                        {arch.workspace}
                      </span>
                    </div>
                    <button
                      type="button"
                      class="sv-modal-btn sv-modal-cancel"
                      style={{ height: "26px", padding: "0 10px", "font-size": "11.5px" }}
                      onClick={() => {
                        SovereignGatewayAdapter.unarchiveSession(arch.id);
                        showToast("Conversation unarchived");
                      }}
                    >
                      Unarchive
                    </button>
                  </div>
                )}
              </For>
            </div>
            <div class="sv-modal-footer">
              <button
                type="button"
                class="sv-modal-btn sv-modal-cancel"
                onClick={() => setShowArchivedModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </Show>

      {/* Ephemeral Toast Notification */}
      <Show when={toastMessage()}>
        <div class="sv-toast-pill">
          <SovereignIcon name="check" size={13} color="#58a6ff" />
          <span>{toastMessage()}</span>
        </div>
      </Show>
    </aside>
  );
}
