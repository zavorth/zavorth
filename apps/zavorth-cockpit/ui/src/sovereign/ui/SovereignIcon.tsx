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
  | "folder-plus"
  | "sliders"
  | "pin"
  | "archive"
  | "more-vertical"
  | "trash"
  | "edit"
  | "flag"
  | "split"
  | "rollback"
  | "file-text"
  | "file-plus"
  | "terminal"
  | "globe"
  | "arrow-up"
  | "review"
  | "extension"
  | "file"
  | "goal"
  | "overview"
  | "star"
  | "link"
  | "image"
  | "clipboard"
  | "refresh"
  | "database"
  | "message-square";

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
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      );

    case "workboard":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <line x1="9" y1="3" x2="9" y2="21" />
          <line x1="15" y1="3" x2="15" y2="21" />
        </svg>
      );

    case "agent":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="12" cy="8" r="4" />
          <path d="M6 20v-2a6 6 0 0 1 12 0v2" />
        </svg>
      );

    case "channels":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <line x1="4" y1="9" x2="20" y2="9" />
          <line x1="4" y1="15" x2="20" y2="15" />
          <line x1="10" y1="3" x2="8" y2="21" />
          <line x1="16" y1="3" x2="14" y2="21" />
        </svg>
      );

    case "cron":
    case "clock":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      );

    case "skills":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
        </svg>
      );

    case "settings":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );

    case "terminal":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="4 17 10 11 4 5" />
          <line x1="12" y1="19" x2="20" y2="19" />
        </svg>
      );

    case "search":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      );

    case "sparkles":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6l2.1 2.1M5.6 18.4l2.1-2.1m8.6-8.6l2.1-2.1" />
        </svg>
      );

    case "send":
    case "arrow-up":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <line x1="12" y1="19" x2="12" y2="5" />
          <polyline points="5 12 12 5 19 12" />
        </svg>
      );

    case "plus":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      );

    case "check":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="20 6 9 17 4 12" />
        </svg>
      );

    case "check-circle":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
          <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
      );

    case "filter":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
        </svg>
      );

    case "chevron-down":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      );

    case "chevron-right":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="9 18 15 12 9 6" />
        </svg>
      );

    case "chevron-up":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="18 15 12 9 6 15" />
        </svg>
      );

    case "home":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          <polyline points="9 22 9 12 15 12 15 22" />
        </svg>
      );

    case "paperclip":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
        </svg>
      );

    case "mic":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="23" />
          <line x1="8" y1="23" x2="16" y2="23" />
        </svg>
      );

    case "zap":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </svg>
      );

    case "copy":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <rect x="9" y="9" width="13" height="13" rx="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      );

    case "folder":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
        </svg>
      );

    case "folder-plus":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
          <line x1="12" y1="11" x2="12" y2="17" />
          <line x1="9" y1="14" x2="15" y2="14" />
        </svg>
      );

    case "drag-handle":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="8" cy="6" r="1.2" fill={color()} />
          <circle cx="8" cy="12" r="1.2" fill={color()} />
          <circle cx="8" cy="18" r="1.2" fill={color()} />
          <circle cx="16" cy="6" r="1.2" fill={color()} />
          <circle cx="16" cy="12" r="1.2" fill={color()} />
          <circle cx="16" cy="18" r="1.2" fill={color()} />
        </svg>
      );

    case "arrow-left":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <line x1="19" y1="12" x2="5" y2="12" />
          <polyline points="12 19 5 12 12 5" />
        </svg>
      );

    case "arrow-right":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <line x1="5" y1="12" x2="19" y2="12" />
          <polyline points="12 5 19 12 12 19" />
        </svg>
      );

    case "sidebar":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <line x1="9" y1="3" x2="9" y2="21" />
        </svg>
      );

    case "box":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
          <line x1="12" y1="22.08" x2="12" y2="12" />
        </svg>
      );

    case "sliders":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <line x1="4" y1="21" x2="4" y2="14" />
          <line x1="4" y1="10" x2="4" y2="3" />
          <line x1="12" y1="21" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12" y2="3" />
          <line x1="20" y1="21" x2="20" y2="16" />
          <line x1="20" y1="12" x2="20" y2="3" />
          <line x1="1" y1="14" x2="7" y2="14" />
          <line x1="9" y1="8" x2="15" y2="8" />
          <line x1="17" y1="16" x2="23" y2="16" />
        </svg>
      );

    case "pin":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <line x1="12" y1="17" x2="12" y2="22" />
          <path d="M5 17h14v-2l-2-3V5h1V3H6v2h1v7l-2 3v2z" />
        </svg>
      );

    case "archive":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="21 8 21 21 3 21 3 8" />
          <rect x="1" y="3" width="22" height="5" />
          <line x1="10" y1="12" x2="14" y2="12" />
          <polyline points="9 15 12 18 15 15" />
          <line x1="12" y1="12" x2="12" y2="18" />
        </svg>
      );

    case "more-vertical":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="12" cy="5" r="1.3" fill={color()} />
          <circle cx="12" cy="12" r="1.3" fill={color()} />
          <circle cx="12" cy="19" r="1.3" fill={color()} />
        </svg>
      );

    case "trash":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        </svg>
      );

    case "edit":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
        </svg>
      );

    case "flag":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
          <line x1="4" y1="22" x2="4" y2="15" />
        </svg>
      );

    case "split":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <line x1="12" y1="3" x2="12" y2="21" />
        </svg>
      );

    case "rollback":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M3 7v6h6" />
          <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
        </svg>
      );

    case "file-text":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="8" y1="13" x2="16" y2="13" />
          <line x1="8" y1="17" x2="13" y2="17" />
        </svg>
      );

    case "file-plus":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="12" y1="12" x2="12" y2="18" />
          <line x1="9" y1="15" x2="15" y2="15" />
        </svg>
      );

    case "terminal":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <rect x="2.5" y="4" width="19" height="16" rx="3" />
          <polyline points="7 9 10.5 12 7 15" />
          <line x1="12.5" y1="15" x2="16" y2="15" />
        </svg>
      );

    case "globe":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="12" cy="12" r="9" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <path d="M12 3a15 15 0 0 1 4 9 15 15 0 0 1-4 9 15 15 0 0 1-4-9 15 15 0 0 1 4-9z" />
        </svg>
      );

    case "review":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="18" cy="18" r="3" />
          <circle cx="6" cy="6" r="3" />
          <path d="M13 6h3a2 2 0 0 1 2 2v7" />
          <line x1="6" y1="9" x2="6" y2="21" />
        </svg>
      );

    case "extension":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M19.439 7.85c0-1.571-1.286-2.85-2.85-2.85a2.85 2.85 0 0 0-2.85 2.85v.714h-3.478a2.85 2.85 0 0 0-2.85-2.85 2.85 2.85 0 0 0-2.85 2.85v3.478H4a2.85 2.85 0 0 0-2.85 2.85 2.85 2.85 0 0 0 2.85 2.85h.714v3.478a2.85 2.85 0 0 0 2.85 2.85 2.85 2.85 0 0 0 2.85-2.85v-.714h3.478a2.85 2.85 0 0 0 2.85 2.85 2.85 2.85 0 0 0 2.85-2.85v-3.478h.714a2.85 2.85 0 0 0 2.85-2.85 2.85 2.85 0 0 0-2.85-2.85h-.714V7.85z" />
        </svg>
      );

    case "file":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
        </svg>
      );

    case "goal":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="12" cy="12" r="10" />
          <circle cx="12" cy="12" r="6" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      );

    case "overview":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M9 3v18" />
          <path d="M14 9h7" />
          <path d="M14 15h7" />
        </svg>
      );

    case "star":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      );

    case "link":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      );

    case "image":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <polyline points="21 15 16 10 5 21" />
        </svg>
      );

    case "clipboard":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
        </svg>
      );

    case "refresh":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="23 4 23 10 17 10" />
          <polyline points="1 20 1 14 7 14" />
          <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
        </svg>
      );

    case "database":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <ellipse cx="12" cy="5" rx="9" ry="3" />
          <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
          <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
        </svg>
      );

    case "message-square":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      );

    default:
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
      );
  }
}
