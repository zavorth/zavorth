import type { JSX } from "solid-js";
import { Show } from "solid-js";
import { SovereignIcon, type IconName } from "./SovereignIcon.tsx";

export type ButtonVariant = "emerald" | "glass" | "ghost" | "danger" | "teal";
export type ButtonSize = "sm" | "md" | "lg";

export interface SovereignButtonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconPosition?: "left" | "right";
  disabled?: boolean;
  loading?: boolean;
  class?: string;
  onClick?: (event: MouseEvent) => void;
  title?: string;
  type?: "button" | "submit" | "reset";
  children?: JSX.Element;
}

export function SovereignButton(props: SovereignButtonProps): JSX.Element {
  const variant = () => props.variant ?? "glass";
  const size = () => props.size ?? "md";

  const sizeClasses = {
    sm: "px-2.5 py-1 text-xs gap-1.5 h-7",
    md: "px-4 py-2 text-sm gap-2 h-9",
    lg: "px-5 py-2.5 text-base gap-2.5 h-11",
  };

  const variantStyles = {
    emerald: {
      background: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
      color: "#ffffff",
      boxShadow: "0 0 16px rgba(16, 185, 129, 0.35)",
      border: "1px solid rgba(255, 255, 255, 0.2)",
    },
    teal: {
      background: "linear-gradient(135deg, #14b8a6 0%, #0d9488 100%)",
      color: "#ffffff",
      boxShadow: "0 0 16px rgba(20, 184, 166, 0.35)",
      border: "1px solid rgba(255, 255, 255, 0.2)",
    },
    glass: {
      background: "rgba(22, 33, 51, 0.7)",
      color: "#f8fafc",
      backdropFilter: "blur(12px)",
      border: "1px solid rgba(255, 255, 255, 0.08)",
      boxShadow: "0 4px 12px rgba(0, 0, 0, 0.25)",
    },
    ghost: {
      background: "transparent",
      color: "#94a3b8",
      border: "1px solid transparent",
    },
    danger: {
      background: "rgba(244, 63, 94, 0.15)",
      color: "#fb7185",
      border: "1px solid rgba(244, 63, 94, 0.3)",
    },
  };

  return (
    <button
      type={props.type ?? "button"}
      disabled={props.disabled || props.loading}
      onClick={props.onClick}
      title={props.title}
      class={`inline-flex items-center justify-center font-medium rounded-xl transition-all duration-200 select-none cursor-pointer active:scale-95 disabled:opacity-50 disabled:pointer-events-none hover:brightness-110 ${sizeClasses[size()]} ${props.class ?? ""}`}
      style={variantStyles[variant()]}
    >
      <Show when={props.loading}>
        <div class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-current border-t-transparent mr-1" />
      </Show>
      <Show when={props.icon && props.iconPosition !== "right" && !props.loading}>
        <SovereignIcon name={props.icon!} size={size() === "sm" ? 14 : size() === "lg" ? 20 : 16} />
      </Show>
      <Show when={props.children}>
        <span>{props.children}</span>
      </Show>
      <Show when={props.icon && props.iconPosition === "right" && !props.loading}>
        <SovereignIcon name={props.icon!} size={size() === "sm" ? 14 : size() === "lg" ? 20 : 16} />
      </Show>
    </button>
  );
}
