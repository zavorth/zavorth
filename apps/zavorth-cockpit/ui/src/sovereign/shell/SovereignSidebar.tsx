import type { JSX } from "solid-js";
import { createSignal, For, Show } from "solid-js";
import { SovereignIcon, type IconName } from "../ui/SovereignIcon.tsx";
import { SovereignBadge } from "../ui/SovereignBadge.tsx";
import { SovereignGatewayAdapter } from "../gateway/SovereignGatewayAdapter.ts";

export interface NavItemSpec {
  id: string;
  label: string;
  path: string;
  icon: IconName;
  badge?: string;
}

export interface SovereignSidebarProps {
  currentPath?: string;
  onNavigate?: (path: string) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export function SovereignSidebar(props: SovereignSidebarProps): JSX.Element {
  const [internalCollapsed, setInternalCollapsed] = createSignal(false);
  const isCollapsed = () => props.collapsed ?? internalCollapsed();
  const toggleCollapse = () => {
    if (props.onToggleCollapse) {
      props.onToggleCollapse();
    } else {
      setInternalCollapsed((prev) => !prev);
    }
  };

  const navItems: NavItemSpec[] = [
    { id: "chat", label: "Mission Chat", path: "/", icon: "chat", badge: "LIVE" },
    { id: "workboard", label: "Prism Workboard", path: "/workboard", icon: "workboard", badge: "12" },
    { id: "agents", label: "Agent Fleet", path: "/agents", icon: "agent" },
    { id: "channels", label: "Channels Gateway", path: "/channels", icon: "channels" },
    { id: "cron", label: "Automations", path: "/cron", icon: "cron" },
    { id: "skills", label: "Skills Hub", path: "/skills", icon: "skills" },
    { id: "terminal", label: "Terminal", path: "/terminal", icon: "terminal" },
    { id: "settings", label: "Settings", path: "/settings", icon: "settings" },
  ];

  const isActive = (item: NavItemSpec) => {
    const current = props.currentPath ?? window.location.pathname;
    if (item.path === "/") {
      return current === "/" || current === "/chat" || current.startsWith("/chat/");
    }
    return current.startsWith(item.path);
  };

  const handleNav = (item: NavItemSpec) => {
    if (props.onNavigate) {
      props.onNavigate(item.path);
    } else if (item.path === "/" || item.path === "/workboard") {
      window.history.pushState({}, "", item.path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    } else {
      window.location.assign(item.path);
    }
  };

  const metrics = SovereignGatewayAdapter.metrics;

  return (
    <aside class={`sv-sidebar ${isCollapsed() ? "sv-collapsed" : ""}`}>
      {/* Brand Header */}
      <div class="sv-sidebar-header">
        <div class="sv-brand-row">
          <div class="sv-mascot-crest">
            <SovereignIcon name="sparkles" size={20} />
            <div class="sv-mascot-pulse-dot" />
          </div>

          <Show when={!isCollapsed()}>
            <div class="sv-brand-info">
              <span class="sv-brand-title">
                ZAVORTH
                <span class="sv-brand-badge">SOVEREIGN</span>
              </span>
              <span class="sv-brand-sub">Cockpit Core 2.0</span>
            </div>
          </Show>
        </div>

        <Show when={!isCollapsed()}>
          <button
            type="button"
            onClick={toggleCollapse}
            title="Toggle sidebar"
            style={{
              background: "transparent",
              border: "none",
              color: "#94a3b8",
              cursor: "pointer",
              padding: "4px",
              display: "flex",
            }}
          >
            <SovereignIcon name="collapse" size={16} />
          </button>
        </Show>
      </div>

      {/* Nav items */}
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
                <SovereignIcon name={item.icon} size={18} />
                <Show when={!isCollapsed()}>
                  <span style={{ flex: 1 }}>{item.label}</span>
                  <Show when={item.badge}>
                    <SovereignBadge tone={active() ? "emerald" : "glass"}>
                      {item.badge}
                    </SovereignBadge>
                  </Show>
                </Show>
              </button>
            );
          }}
        </For>
      </nav>

      {/* Footer */}
      <div class="sv-sidebar-footer">
        <div class="sv-gateway-status-pill">
          <div class="sv-dot-live" />
          <Show when={!isCollapsed()}>
            <div style={{ flex: 1, display: "flex", "justify-content": "space-between" }}>
              <span style={{ color: "#e2e8f0", "font-weight": "500" }}>Gateway Active</span>
              <span style={{ color: "#34d399", "font-family": "monospace" }}>{metrics().pingMs}ms</span>
            </div>
          </Show>
        </div>

        <Show when={!isCollapsed()}>
          <div style={{ display: "flex", "justify-content": "space-between", "font-size": "11px", color: "#64748b" }}>
            <span>Zavorth ID · Verified</span>
            <span style={{ "font-family": "monospace" }}>v2.0.0</span>
          </div>
        </Show>
      </div>
    </aside>
  );
}
