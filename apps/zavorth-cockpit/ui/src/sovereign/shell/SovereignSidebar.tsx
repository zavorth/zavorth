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

  const gatewayState = SovereignGatewayAdapter.connectionState;
  const metrics = SovereignGatewayAdapter.metrics;

  return (
    <aside
      class={`h-full flex flex-col justify-between transition-all duration-300 z-20 select-none ${
        isCollapsed() ? "w-20" : "w-64"
      } bg-[rgba(9,14,23,0.85)] backdrop-blur-2xl border-r border-[rgba(255,255,255,0.08)]`}
    >
      {/* Brand Header & Mascot HUD */}
      <div class="p-4 flex flex-col gap-4 border-b border-[rgba(255,255,255,0.06)]">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            {/* Zavorth Emerald Mascot Crest */}
            <div class="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-teal-500/10 border border-emerald-500/40 shadow-[0_0_16px_rgba(16,185,129,0.25)]">
              <SovereignIcon name="sparkles" size={20} class="text-emerald-400 animate-pulse" />
              {/* Micro Status Dot */}
              <div class="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-[#090e17] shadow-[0_0_8px_#10b981]" />
            </div>

            <Show when={!isCollapsed()}>
              <div class="flex flex-col">
                <span class="text-sm font-bold tracking-tight text-white flex items-center gap-1.5">
                  ZAVORTH
                  <span class="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    SOVEREIGN
                  </span>
                </span>
                <span class="text-[11px] text-slate-400 tracking-wide font-mono">Cockpit Core 2.0</span>
              </div>
            </Show>
          </div>

          <Show when={!isCollapsed()}>
            <button
              onClick={toggleCollapse}
              title="Collapse sidebar"
              class="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
            >
              <SovereignIcon name="collapse" size={16} />
            </button>
          </Show>
        </div>
      </div>

      {/* Navigation Cluster */}
      <nav class="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <For each={navItems}>
          {(item) => {
            const active = () => isActive(item);
            return (
              <button
                onClick={() => handleNav(item)}
                title={item.label}
                class={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl font-medium text-sm transition-all duration-200 cursor-pointer ${
                  active()
                    ? "bg-gradient-to-r from-emerald-500/15 to-teal-500/5 text-emerald-400 border border-emerald-500/30 shadow-[0_0_14px_rgba(16,185,129,0.18)]"
                    : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]"
                } ${isCollapsed() ? "justify-center px-0" : ""}`}
              >
                <div class={`flex items-center justify-center ${active() ? "text-emerald-400" : "text-slate-400"}`}>
                  <SovereignIcon name={item.icon} size={18} />
                </div>

                <Show when={!isCollapsed()}>
                  <span class="flex-1 text-left truncate">{item.label}</span>
                  <Show when={item.badge}>
                    <SovereignBadge tone={active() ? "emerald" : "glass"} pulse={item.badge === "LIVE"}>
                      {item.badge}
                    </SovereignBadge>
                  </Show>
                </Show>
              </button>
            );
          }}
        </For>
      </nav>

      {/* Gateway Telemetry & Identity Footer */}
      <div class="p-3 border-t border-[rgba(255,255,255,0.06)] flex flex-col gap-2">
        {/* Gateway Telemetry Pill */}
        <div
          class={`flex items-center gap-2 p-2 rounded-xl bg-[rgba(15,23,36,0.6)] border border-white/5 ${
            isCollapsed() ? "justify-center" : ""
          }`}
        >
          <div class="relative flex h-2.5 w-2.5">
            <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
          </div>

          <Show when={!isCollapsed()}>
            <div class="flex-1 flex items-center justify-between text-xs">
              <span class="text-slate-300 font-medium">Gateway Active</span>
              <span class="font-mono text-emerald-400 text-[11px]">{metrics().pingMs}ms</span>
            </div>
          </Show>
        </div>

        {/* Profile / System Identifier */}
        <Show when={!isCollapsed()}>
          <div class="flex items-center justify-between px-2 pt-1 text-[11px] text-slate-500">
            <span>Zavorth ID · Verified</span>
            <span class="font-mono text-slate-400">v2.0.0</span>
          </div>
        </Show>
      </div>
    </aside>
  );
}
