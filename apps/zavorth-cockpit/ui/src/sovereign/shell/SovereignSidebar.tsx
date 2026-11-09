import type { JSX } from "solid-js";
import { createSignal, For, Show } from "solid-js";
import { SovereignIcon, type IconName } from "../ui/SovereignIcon.tsx";
import { SovereignGatewayAdapter } from "../gateway/SovereignGatewayAdapter.ts";

export interface NavItemSpec {
  id: string;
  label: string;
  path: string;
  icon: IconName;
  badge?: string;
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

  const navItems: NavItemSpec[] = [
    { id: "chat", label: "Mission Chat", path: "/", icon: "chat" },
    { id: "workboard", label: "Prism Workboard", path: "/workboard", icon: "workboard", badge: "8" },
    { id: "agents", label: "Agent Fleet", path: "/agents", icon: "agent" },
    { id: "channels", label: "Channels Gateway", path: "/channels", icon: "channels" },
    { id: "cron", label: "Automations", path: "/cron", icon: "cron" },
    { id: "skills", label: "Skills Hub", path: "/skills", icon: "skills" },
    { id: "terminal", label: "Terminal", path: "/terminal", icon: "terminal" },
    { id: "settings", label: "Settings", path: "/settings", icon: "settings" },
  ];

  const recentSessions: SidebarRecentSession[] = [
    { id: "s-1", title: "Cockpit Clean-Room Architecture", timestamp: "Just now", messageCount: 8 },
    { id: "s-2", title: "Domain Model DDD Refactoring", timestamp: "2h ago", messageCount: 14 },
    { id: "s-3", title: "Playwright Automated Test Suite", timestamp: "Yesterday", messageCount: 22 },
    { id: "s-4", title: "Gateway RPC Streaming Pipeline", timestamp: "2 days ago", messageCount: 5 },
  ];

  const isActive = (item: NavItemSpec) => {
    const current = props.currentPath ?? (typeof window !== "undefined" ? window.location.pathname : "/");
    if (item.path === "/") {
      return current === "/" || current === "/chat" || current.startsWith("/chat/");
    }
    return current.startsWith(item.path);
  };

  const handleNav = (item: NavItemSpec) => {
    if (props.onNavigate) {
      props.onNavigate(item.path);
    } else if (typeof window !== "undefined") {
      if (item.path === "/" || item.path === "/workboard") {
        window.history.pushState({}, "", item.path);
        window.dispatchEvent(new PopStateEvent("popstate"));
      } else {
        window.location.assign(item.path);
      }
    }
  };

  const handleSelectSession = (id: string) => {
    setActiveSession(id);
    props.onSelectSession?.(id);
    if (props.currentPath !== "/" && props.currentPath !== "/chat") {
      handleNav(navItems[0]);
    }
  };

  const metrics = SovereignGatewayAdapter.metrics;

  return (
    <aside class="sv-sidebar">
      {/* Top Header */}
      <div>
        <div class="sv-sidebar-header">
          <div class="sv-brand-row">
            <div class="sv-brand-avatar">
              <SovereignIcon name="sparkles" size={16} />
            </div>
            <div class="sv-brand-info">
              <span class="sv-brand-title">Zavorth</span>
              <span class="sv-brand-version">v2.0</span>
            </div>
          </div>
        </div>

        {/* Quick Search */}
        <button
          type="button"
          class="sv-sidebar-search-btn"
          onClick={() => {}}
          title="Search (⌘K)"
        >
          <SovereignIcon name="search" size={13} />
          <span class="sv-sidebar-search-label">Search missions...</span>
          <span class="sv-kbd">⌘K</span>
        </button>

        {/* Navigation list */}
        <nav class="sv-sidebar-nav">
          <For each={navItems}>
            {(item) => {
              const active = () => isActive(item);
              return (
                <button
                  type="button"
                  onClick={() => handleNav(item)}
                  title={item.label}
                  class={`sv-nav-item ${active() ? "sv-active" : ""}`}
                >
                  <SovereignIcon name={item.icon} size={15} />
                  <span style={{ flex: 1 }}>{item.label}</span>
                  <Show when={item.badge}>
                    <span class={`sv-nav-badge ${active() ? "sv-badge-active" : ""}`}>
                      {item.badge}
                    </span>
                  </Show>
                </button>
              );
            }}
          </For>
        </nav>
      </div>

      {/* Recent Sessions list directly in the sidebar (OpenClaw benchmark) */}
      <div class="sv-sidebar-sessions-section">
        <div class="sv-sidebar-section-header">
          <span>Recent Sessions</span>
        </div>

        <div class="sv-sidebar-sessions-list">
          <For each={recentSessions}>
            {(s) => {
              const selected = () => activeSession() === s.id;
              return (
                <button
                  type="button"
                  onClick={() => handleSelectSession(s.id)}
                  class={`sv-sidebar-session-item ${selected() ? "sv-active" : ""}`}
                >
                  <span class="sv-sidebar-session-title">{s.title}</span>
                  <div class="sv-sidebar-session-meta">
                    <span>{s.timestamp}</span>
                    <span>{s.messageCount} msgs</span>
                  </div>
                </button>
              );
            }}
          </For>
        </div>
      </div>

      {/* Footer */}
      <div class="sv-sidebar-footer">
        <div class="sv-gateway-status-pill">
          <div class="sv-dot-live" />
          <span>Gateway Active</span>
        </div>
        <span class="sv-gateway-ping">{metrics().pingMs}ms</span>
      </div>
    </aside>
  );
}
