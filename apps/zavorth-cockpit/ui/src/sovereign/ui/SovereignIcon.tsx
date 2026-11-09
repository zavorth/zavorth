import type { JSX } from "solid-js";

export type IconName =
  | "chat"
  | "workboard"
  | "agent"
  | "channels"
  | "cron"
  | "skills"
  | "settings"
  | "terminal"
  | "search"
  | "sparkles"
  | "send"
  | "plus"
  | "check"
  | "filter"
  | "chevron-down"
  | "chevron-right"
  | "chevron-up"
  | "expand"
  | "collapse"
  | "home"
  | "clock"
  | "paperclip"
  | "shield"
  | "pulse"
  | "mic"
  | "zap"
  | "dharma"
  | "cpu"
  | "check-circle"
  | "copy"
  | "folder"
  | "drag-handle"
  | "arrow-left"
  | "arrow-right"
  | "sidebar"
  | "box"
  | "folder-plus";

export interface SovereignIconProps {
  name: IconName;
  size?: number;
  class?: string;
  color?: string;
}

export function SovereignIcon(props: SovereignIconProps): JSX.Element {
  const size = () => props.size ?? 16;
  const color = () => props.color ?? "currentColor";

  switch (props.name) {
    case "dharma":
      return (
        <svg
          class={`dharma-icon ${props.class ?? ""}`}
          width={size()}
          height={size()}
          viewBox="0 0 100 100"
          aria-label="Thinking Dharma Wheel"
        >
          {/* 8 Chamfered Spokes in Matte Graphite */}
          <g stroke="#09090b" stroke-width="2.2" stroke-linejoin="round">
            <path d="M47.2,15 L52.8,15 L51.8,85 L48.2,85 Z" fill="#71717a" />
            <path d="M85,47.2 L85,52.8 L15,51.8 L15,48.2 Z" fill="#71717a" />
            <path d="M47.2,15 L52.8,15 L51.8,85 L48.2,85 Z" fill="#71717a" transform="rotate(45 50 50)" />
            <path d="M47.2,15 L52.8,15 L51.8,85 L48.2,85 Z" fill="#71717a" transform="rotate(135 50 50)" />
          </g>
          {/* Structural Ring */}
          <circle cx="50" cy="50" r="24" fill="none" stroke="#09090b" stroke-width="7.4" />
          <circle cx="50" cy="50" r="24" fill="none" stroke="#a1a1aa" stroke-width="4.6" />
          <circle cx="50" cy="50" r="25.5" fill="none" stroke="#d4d4d8" stroke-width="0.7" opacity="0.35" />
          {/* Center Axle */}
          <circle cx="50" cy="50" r="8.6" fill="#a1a1aa" stroke="#09090b" stroke-width="2" />
          {/* 8 Outer Spheres */}
          <g fill="#a1a1aa" stroke="#09090b" stroke-width="1.8">
            <circle cx="50" cy="9.5" r="7.2" />
            <circle cx="78.6" cy="21.4" r="7.2" />
            <circle cx="90.5" cy="50" r="7.2" />
            <circle cx="78.6" cy="78.6" r="7.2" />
            <circle cx="50" cy="90.5" r="7.2" />
            <circle cx="21.4" cy="78.6" r="7.2" />
            <circle cx="9.5" cy="50" r="7.2" />
            <circle cx="21.4" cy="21.4" r="7.2" />
          </g>
        </svg>
      );

    case "chat":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      );

    case "workboard":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <line x1="9" y1="3" x2="9" y2="21" />
          <line x1="15" y1="3" x2="15" y2="21" />
        </svg>
      );

    case "agent":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );

    case "channels":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M4.93 19.07A10 10 0 0 1 19.07 4.93M7.76 16.24a6 6 0 0 1 8.48-8.48" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      );

    case "cron":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="12" cy="12" r="9" />
          <polyline points="12 7 12 12 15 15" />
        </svg>
      );

    case "skills":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      );

    case "terminal":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="4 17 10 11 4 5" />
          <line x1="12" y1="19" x2="20" y2="19" />
        </svg>
      );

    case "settings":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );

    case "search":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="11" cy="11" r="7" />
          <line x1="21" y1="21" x2="16.2" y2="16.2" />
        </svg>
      );

    case "sparkles":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M12 3c0 4.5-3.5 8-8 8 4.5 0 8 3.5 8 8 0-4.5 3.5-8 8-8-4.5 0-8-3.5-8-8z" />
        </svg>
      );

    case "send":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <line x1="12" y1="19" x2="12" y2="5" />
          <polyline points="6 11 12 5 18 11" />
        </svg>
      );

    case "plus":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      );

    case "check":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="20 6 9 17 4 12" />
        </svg>
      );

    case "check-circle":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
          <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
      );

    case "filter":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
        </svg>
      );

    case "chevron-down":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      );

    case "chevron-up":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="18 15 12 9 6 15" />
        </svg>
      );

    case "chevron-right":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="9 18 15 12 9 6" />
        </svg>
      );

    case "home":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <polyline points="9 22 9 12 15 12 15 22" />
        </svg>
      );

    case "clock":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="12" cy="12" r="9" />
          <polyline points="12 7 12 12 15 15" />
        </svg>
      );

    case "paperclip":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l7.93-7.93" />
        </svg>
      );

    case "shield":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      );

    case "pulse":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
      );

    case "mic":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="22" />
        </svg>
      );

    case "zap":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </svg>
      );

    case "cpu":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <rect x="9" y="9" width="6" height="6" />
          <line x1="9" y1="1" x2="9" y2="4" />
          <line x1="15" y1="1" x2="15" y2="4" />
          <line x1="9" y1="20" x2="9" y2="23" />
          <line x1="15" y1="20" x2="15" y2="23" />
          <line x1="20" y1="9" x2="23" y2="9" />
          <line x1="20" y1="14" x2="23" y2="14" />
          <line x1="1" y1="9" x2="4" y2="9" />
          <line x1="1" y1="14" x2="4" y2="14" />
        </svg>
      );

    case "copy":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <rect x="9" y="9" width="13" height="13" rx="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      );

    case "folder":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
        </svg>
      );

    case "folder-plus":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
          <line x1="12" y1="11" x2="12" y2="17" />
          <line x1="9" y1="14" x2="15" y2="14" />
        </svg>
      );

    case "drag-handle":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="9" cy="7" r="1" fill={color()} />
          <circle cx="9" cy="12" r="1" fill={color()} />
          <circle cx="9" cy="17" r="1" fill={color()} />
          <circle cx="15" cy="7" r="1" fill={color()} />
          <circle cx="15" cy="12" r="1" fill={color()} />
          <circle cx="15" cy="17" r="1" fill={color()} />
        </svg>
      );

    case "arrow-left":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <line x1="19" y1="12" x2="5" y2="12" />
          <polyline points="12 19 5 12 12 5" />
        </svg>
      );

    case "arrow-right":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <line x1="5" y1="12" x2="19" y2="12" />
          <polyline points="12 5 19 12 12 19" />
        </svg>
      );

    case "sidebar":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <line x1="9" y1="3" x2="9" y2="21" />
        </svg>
      );

    case "box":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
          <line x1="12" y1="22.08" x2="12" y2="12" />
        </svg>
      );

    default:
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
      );
  }
}
