import type { JSX } from "solid-js";
import { Show } from "solid-js";
import { SovereignIcon, type IconName } from "./SovereignIcon.tsx";

export type ButtonVariant = "emerald" | "glass" | "ghost" | "danger";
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

  const btnClass = () => {
    const v = variant() === "emerald" ? "sv-btn-emerald" : "sv-btn-glass";
    const s = size() === "sm" ? "sv-btn-sm" : "";
    return `sv-btn ${v} ${s} ${props.class ?? ""}`;
  };

  return (
    <button
      type={props.type ?? "button"}
      disabled={props.disabled || props.loading}
      onClick={props.onClick}
      title={props.title}
      class={btnClass()}
    >
      <Show when={props.icon && props.iconPosition !== "right" && !props.loading}>
        <SovereignIcon name={props.icon!} size={size() === "sm" ? 14 : 16} />
      </Show>
      <Show when={props.children}>
        <span>{props.children}</span>
      </Show>
      <Show when={props.icon && props.iconPosition === "right" && !props.loading}>
        <SovereignIcon name={props.icon!} size={size() === "sm" ? 14 : 16} />
      </Show>
    </button>
  );
}
