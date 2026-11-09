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
  | "expand"
  | "collapse"
  | "play"
  | "clock"
  | "paperclip"
  | "shield"
  | "alert-circle"
  | "check-circle"
  | "server"
  | "pulse"
  | "cpu"
  | "trash"
  | "refresh"
  | "info"
  | "more"
  | "zap";

export interface SovereignIconProps {
  name: IconName;
  size?: number;
  class?: string;
  color?: string;
}

export function SovereignIcon(props: SovereignIconProps): JSX.Element {
  const size = () => props.size ?? 18;
  const color = () => props.color ?? "currentColor";

  switch (props.name) {
    case "chat":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <path d="M8 10h.01" />
          <path d="M12 10h.01" />
          <path d="M16 10h.01" />
        </svg>
      );
    case "workboard":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M9 3v18" />
          <path d="M15 3v18" />
          <path d="M3 9h18" />
        </svg>
      );
    case "agent":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M12 2a4 4 0 0 0-4 4v1a4 4 0 0 0 8 0V6a4 4 0 0 0-4-4z" />
          <path d="M6 21v-2a6 6 0 0 1 12 0v2" />
          <circle cx="9" cy="6" r="1" fill={color()} />
          <circle cx="15" cy="6" r="1" fill={color()} />
        </svg>
      );
    case "channels":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M4 11a9 9 0 0 1 9 9" />
          <path d="M4 4a16 16 0 0 1 16 16" />
          <circle cx="5" cy="19" r="1" fill={color()} />
        </svg>
      );
    case "cron":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      );
    case "skills":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      );
    case "terminal":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="4 17 10 11 4 5" />
          <line x1="12" y1="19" x2="20" y2="19" />
        </svg>
      );
    case "settings":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
    case "search":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      );
    case "sparkles":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
        </svg>
      );
    case "send":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <line x1="22" y1="2" x2="11" y2="13" />
          <polygon points="22 2 15 22 11 13 2 9 22 2" />
        </svg>
      );
    case "plus":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      );
    case "check":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="20 6 9 17 4 12" />
        </svg>
      );
    case "filter":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
        </svg>
      );
    case "chevron-down":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      );
    case "chevron-right":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="9 18 15 12 9 6" />
        </svg>
      );
    case "paperclip":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l7.93-7.93" />
        </svg>
      );
    case "shield":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      );
    case "server":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <rect x="2" y="2" width="20" height="8" rx="2" ry="2" />
          <rect x="2" y="14" width="20" height="8" rx="2" ry="2" />
          <line x1="6" y1="6" x2="6.01" y2="6" />
          <line x1="6" y1="18" x2="6.01" y2="18" />
        </svg>
      );
    case "pulse":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
      );
    case "zap":
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
        </svg>
      );
    default:
      return (
        <svg width={size()} height={size()} viewBox="0 0 24 24" fill="none" stroke={color()} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={props.class}>
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
      );
  }
}
