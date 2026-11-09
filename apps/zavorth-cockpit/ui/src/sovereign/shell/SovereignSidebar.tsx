import type { JSX } from "solid-js";
import { createSignal, For } from "solid-js";
import { SovereignIcon, type IconName } from "../ui/SovereignIcon.tsx";
import { SovereignGatewayAdapter } from "../gateway/SovereignGatewayAdapter.ts";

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
    { id: "chat", label: "Mission Chat", path: "/", icon: "chat" },
    { id: "workboard", label: "Prism Workboard", path: "/workboard", icon: "workboard", badge: true },
    { id: "agents", label: "Agent Fleet", path: "/agents", icon: "agent" },
    { id: "channels", label: "Channels Gateway", path: "/channels", icon: "channels" },
    { id: "cron", label: "Automations", path: "/cron", icon: "cron" },
    { id: "skills", label: "Skills Hub", path: "/skills", icon: "skills" },
  ];

  const recentSessions: SidebarRecentSession[] = [
    { id: "s-1", title: "Cockpit Clean-Room Architecture", timestamp: "Just now", messageCount: 8 },
    { id: "s-2", title: "Domain Model DDD Refactoring", timestamp: "2h ago", messageCount: 14 },
    { id: "s-3", title: "Playwright Automated Test Suite", timestamp: "Yesterday", messageCount: 22 },
    { id: "s-4", title: "Gateway RPC Streaming Pipeline", timestamp: "2 days ago", messageCount: 5 },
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

  const metrics = SovereignGatewayAdapter.metrics;

  return (
    <div class="sv-sidebar-dual">
      {/* 1. Far-left Icon Rail (OpenClaw benchmark: 54px) */}
      <aside class="sv-sidebar-rail">
        <div class="sv-rail-top">
          <div class="sv-rail-brand-avatar" title="Zavorth Sovereign" onClick={() => handleNav("/")}>
            <SovereignIcon name="sparkles" size={17} />
          </div>

          <button
            type="button"
            class="sv-rail-action-btn"
            title="New Chat Session"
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
                    class={`sv-rail-icon-btn ${active() ? "sv-active" : ""}`}
                    title={item.label}
                    onClick={() => handleNav(item.path)}
                  >
                    <SovereignIcon name={item.icon} size={17} />
                    {item.badge && <span class="sv-rail-badge-dot" />}
                  </button>
                );
              }}
            </For>
          </nav>
        </div>

        <div class="sv-rail-bottom">
          <button
            type="button"
            class={`sv-rail-icon-btn ${isCurrentActive("/settings") ? "sv-active" : ""}`}
            title="Settings"
            onClick={() => handleNav("/settings")}
          >
            <SovereignIcon name="settings" size={16} />
          </button>

          <div class="sv-rail-gateway-dot" title="Gateway Active" />
        </div>
      </aside>

      {/* 2. Sessions Drawer (OpenClaw benchmark: 240px) */}
      <aside class="sv-sidebar-panel">
        <div>
          <div class="sv-panel-header">
            <div class="sv-panel-brand-title">
              <span>Zavorth</span>
              <span class="sv-panel-version-chip">v2.0</span>
            </div>
          </div>

          <button
            type="button"
            class="sv-panel-search-box"
            title="Search missions (⌘K)"
          >
            <SovereignIcon name="search" size={13} />
            <span>Search missions...</span>
            <span class="sv-panel-kbd">⌘K</span>
          </button>
        </div>

        <div class="sv-panel-sessions">
          <div class="sv-panel-section-label">Recent Sessions</div>

          <div class="sv-panel-sessions-scroll">
            <For each={recentSessions}>
              {(s) => {
                const selected = () => activeSession() === s.id;
                return (
                  <button
                    type="button"
                    class={`sv-session-row ${selected() ? "sv-active" : ""}`}
                    onClick={() => handleSelectSession(s.id)}
                  >
                    <span class="sv-session-row-title">{s.title}</span>
                    <div class="sv-session-row-meta">
                      <span>{s.timestamp}</span>
                      <span>{s.messageCount} msgs</span>
                    </div>
                  </button>
                );
              }}
            </For>
          </div>
        </div>

        <div class="sv-panel-footer">
          <div class="sv-panel-footer-status">
            <div class="sv-rail-gateway-dot" />
            <span>Gateway Active</span>
          </div>
          <span style={{ "font-family": "ui-monospace, monospace" }}>{metrics().pingMs}ms</span>
        </div>
      </aside>
    </div>
  );
}
