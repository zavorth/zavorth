import type { JSX } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignButton } from "../ui/SovereignButton.tsx";
import { SovereignBadge } from "../ui/SovereignBadge.tsx";

export interface SovereignTopBarProps {
  title?: string;
  subtitle?: string;
  activeModel?: string;
  onNewSession?: () => void;
  onOpenCommandPalette?: () => void;
}

export function SovereignTopBar(props: SovereignTopBarProps): JSX.Element {
  return (
    <header class="sv-topbar">
      <div class="sv-topbar-left">
        <div class="sv-breadcrumbs">
          <span>Cockpit</span>
          <SovereignIcon name="chevron-right" size={14} />
          <span class="sv-breadcrumbs-active">
            {props.title ?? "Mission Chat"}
            <span class="sv-status-dot-sm" />
          </span>
        </div>

        {props.subtitle && (
          <span style={{ "font-size": "12px", color: "#64748b", "padding-left": "8px", "border-left": "1px solid rgba(255,255,255,0.08)" }}>
            {props.subtitle}
          </span>
        )}
      </div>

      <div class="sv-search-pill" onClick={props.onOpenCommandPalette}>
        <SovereignIcon name="search" size={14} color="#34d399" />
        <span>Search missions, agents, tasks...</span>
        <span class="sv-kbd">⌘K</span>
      </div>

      <div class="sv-topbar-right">
        <div class="sv-agent-chip">
          <SovereignIcon name="sparkles" size={14} color="#34d399" />
          <span style={{ "font-weight": "500" }}>{props.activeModel ?? "Gemini 2.5 Pro Sovereign"}</span>
          <SovereignBadge tone="emerald">Active</SovereignBadge>
        </div>

        <SovereignButton
          variant="emerald"
          size="sm"
          icon="plus"
          onClick={props.onNewSession}
        >
          New Mission
        </SovereignButton>
      </div>
    </header>
  );
}
