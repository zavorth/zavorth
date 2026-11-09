import type { JSX } from "solid-js";
import { createSignal, For } from "solid-js";
import { SovereignIcon, type IconName } from "../ui/SovereignIcon.tsx";

export interface NavItemSpec {
  id: string;
  label: string;
  path: string;
  icon: IconName;
  badge?: boolean;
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
    { id: "apps", label: "Overview", path: "/overview", icon: "workboard" },
    { id: "chat", label: "Chat", path: "/", icon: "chat" },
    { id: "fleet", label: "Fleet", path: "/agents", icon: "agent" },
    { id: "search", label: "Search", path: "/search", icon: "search" },
  ];

  const recentSessions: SidebarRecentSession[] = [
    { id: "s-1", title: "release-scout / main", timestamp: "Just now", messageCount: 8 },
    { id: "s-2", title: "Cockpit Clean-Room DDD", timestamp: "2h ago", messageCount: 14 },
    { id: "s-3", title: "Playwright Automated Test Suite", timestamp: "Yesterday", messageCount: 22 },
    { id: "s-4", title: "Gateway Streaming Pipeline", timestamp: "2 days ago", messageCount: 5 },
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
      {/* 1. OpenClaw Signature Icon Rail (52px) */}
      <aside class="sv-sidebar-rail">
        <div class="sv-rail-top">
          <div class="sv-rail-avatar" title="Zavorth Sovereign" onClick={() => handleNav("/")}>
            <SovereignIcon name="sparkles" size={17} />
          </div>

          <button
            type="button"
            class="sv-rail-new-btn"
            title="New Session"
            onClick={() => handleSelectSession("s-1")}
          >
            <SovereignIcon name="plus" size={16} />
          </button>

          <nav class="sv-rail-nav">
            <For each={railNavItems}>
              {(item) => {
                const active = () => (item.path === "/overview" ? isCurrentActive("/workboard") : isCurrentActive(item.path));
                return (
                  <button
                    type="button"
                    class={`sv-rail-item-btn ${active() ? "sv-active" : ""}`}
                    title={item.label}
                    onClick={() => (item.path === "/overview" ? handleNav("/workboard") : handleNav(item.path))}
                  >
                    <SovereignIcon name={item.icon} size={18} />
                    {item.badge && <span class="sv-rail-dot" />}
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

          <div class="sv-rail-gateway-pill" title="Gateway Connected">
            <div class="sv-rail-gateway-dot" />
          </div>
        </div>
      </aside>

      {/* 2. OpenClaw Signature Sessions Drawer (230px) */}
      <aside class="sv-sidebar-panel">
        <div>
          <div class="sv-panel-header">
            <span class="sv-panel-sessions-title">Sessions</span>
            <div class="sv-panel-header-icons">
              <button type="button" class="sv-ghost-btn" title="Filter sessions">
                <SovereignIcon name="filter" size={13} />
              </button>
              <button type="button" class="sv-ghost-btn" title="Collapse drawer">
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

        {/* Bottom Pinned Session / Community */}
        <div class="sv-panel-bottom">
          <div class="sv-community-row" onClick={() => handleNav("/agents")}>
            <div style={{ display: "flex", "align-items": "center", gap: "6px" }}>
              <SovereignIcon name="agent" size={14} />
              <span>Community</span>
            </div>
            <SovereignIcon name="chevron-right" size={12} />
          </div>

          <div class="sv-pinned-chip" title="Active Branch Integration">
            <SovereignIcon name="channels" size={12} />
            <span>zavorth-cleanroom-refactor</span>
          </div>
        </div>
      </aside>
    </div>
  );
}
