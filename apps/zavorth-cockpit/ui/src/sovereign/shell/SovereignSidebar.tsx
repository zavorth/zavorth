import type { JSX } from "solid-js";
import { createSignal, For } from "solid-js";
import { SovereignIcon, type IconName } from "../ui/SovereignIcon.tsx";

export interface NavItemSpec {
  id: string;
  label: string;
  path: string;
  icon: IconName;
}

export interface SidebarRecentSession {
  id: string;
  title: string;
  timestamp: string;
  messageCount: number;
}

export interface SovereignSidebarProps {
  currentPath?: string;
  onNavigate?: (path: string) => void;
  activeSessionId?: string;
  onSelectSession?: (sessionId: string) => void;
}

export function SovereignSidebar(props: SovereignSidebarProps): JSX.Element {
  const [activeSession, setActiveSession] = createSignal(props.activeSessionId ?? "s-1");

  const railNavItems: NavItemSpec[] = [
    { id: "workboard", label: "Workboard", path: "/workboard", icon: "workboard" },
    { id: "chat", label: "Chat", path: "/", icon: "chat" },
    { id: "fleet", label: "Fleet", path: "/agents", icon: "agent" },
    { id: "search", label: "Search", path: "/search", icon: "search" },
  ];

  const recentSessions: SidebarRecentSession[] = [
    { id: "s-1", title: "release-scout / main", timestamp: "Just now", messageCount: 4 },
    { id: "s-2", title: "Cockpit Clean-Room Architecture", timestamp: "2h ago", messageCount: 12 },
    { id: "s-3", title: "Playwright Verification Suite", timestamp: "Yesterday", messageCount: 18 },
  ];

  const isCurrentActive = (path: string) => {
    const current = props.currentPath ?? (typeof window !== "undefined" ? window.location.pathname : "/");
    if (path === "/") {
      return current === "/" || current === "/chat" || current.startsWith("/chat/");
    }
    return current.startsWith(path);
  };

  const handleNav = (path: string) => {
    if (props.onNavigate) {
      props.onNavigate(path);
    } else if (typeof window !== "undefined") {
      if (path === "/" || path === "/workboard") {
        window.history.pushState({}, "", path);
        window.dispatchEvent(new PopStateEvent("popstate"));
      } else {
        window.location.assign(path);
      }
    }
  };

  const handleSelectSession = (id: string) => {
    setActiveSession(id);
    props.onSelectSession?.(id);
    if (!isCurrentActive("/")) {
      handleNav("/");
    }
  };

  return (
    <div class="sv-sidebar-dual">
      {/* 1. Icon Rail (52px) */}
      <aside class="sv-sidebar-rail">
        <div class="sv-rail-top">
          <div class="sv-rail-brand-avatar" title="Zavorth Sovereign" onClick={() => handleNav("/")}>
            <SovereignIcon name="sparkles" size={16} />
          </div>

          <button
            type="button"
            class="sv-rail-new-btn"
            title="New Session"
            onClick={() => handleSelectSession("s-1")}
          >
            <SovereignIcon name="plus" size={15} />
          </button>

          <nav class="sv-rail-nav">
            <For each={railNavItems}>
              {(item) => {
                const active = () => isCurrentActive(item.path);
                return (
                  <button
                    type="button"
                    class={`sv-rail-item-btn ${active() ? "sv-active" : ""}`}
                    title={item.label}
                    onClick={() => handleNav(item.path)}
                  >
                    <SovereignIcon name={item.icon} size={17} />
                  </button>
                );
              }}
            </For>
          </nav>
        </div>

        <div class="sv-rail-bottom">
          <button
            type="button"
            class="sv-rail-item-btn"
            title="Home"
            onClick={() => handleNav("/")}
          >
            <SovereignIcon name="home" size={17} />
          </button>

          <button
            type="button"
            class={`sv-rail-item-btn ${isCurrentActive("/settings") ? "sv-active" : ""}`}
            title="Settings"
            onClick={() => handleNav("/settings")}
          >
            <SovereignIcon name="settings" size={17} />
          </button>
        </div>
      </aside>

      {/* 2. Sessions Drawer (230px) */}
      <aside class="sv-sidebar-panel">
        <div>
          <div class="sv-panel-header">
            <span class="sv-panel-sessions-title">Sessions</span>
            <div class="sv-panel-header-icons">
              <button
                type="button"
                class="sv-panel-icon-btn"
                title="Filter Sessions"
              >
                <SovereignIcon name="filter" size={13} />
              </button>
              <button
                type="button"
                class="sv-panel-icon-btn"
                title="Collapse Drawer"
              >
                <SovereignIcon name="collapse" size={13} />
              </button>
            </div>
          </div>

          <div class="sv-panel-sessions-list">
            <For each={recentSessions}>
              {(s) => {
                const selected = () => activeSession() === s.id;
                return (
                  <button
                    type="button"
                    class={`sv-session-card ${selected() ? "sv-active" : ""}`}
                    onClick={() => handleSelectSession(s.id)}
                  >
                    <span class="sv-session-card-title">{s.title}</span>
                    <div class="sv-session-card-meta">
                      <span>{s.timestamp}</span>
                      <span>{s.messageCount} msgs</span>
                    </div>
                  </button>
                );
              }}
            </For>
          </div>
        </div>

        <div class="sv-panel-bottom">
          <div class="sv-panel-brand-footer">
            <span>Zavorth Sovereign</span>
            <span style={{ "font-family": "ui-monospace, monospace" }}>v2.0</span>
          </div>
        </div>
      </aside>
    </div>
  );
}
