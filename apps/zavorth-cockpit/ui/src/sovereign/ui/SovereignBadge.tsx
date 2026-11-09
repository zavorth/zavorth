import type { JSX } from "solid-js";
import { Show } from "solid-js";

export type BadgeTone = "emerald" | "teal" | "amber" | "rose" | "glass";

export interface SovereignBadgeProps {
  tone?: BadgeTone;
  pulse?: boolean;
  class?: string;
  children: JSX.Element;
}

export function SovereignBadge(props: SovereignBadgeProps): JSX.Element {
  const tone = () => props.tone ?? "emerald";

  const badgeClass = () => {
    switch (tone()) {
      case "emerald":
        return "sv-badge sv-badge-emerald";
      case "teal":
        return "sv-badge sv-badge-teal";
      case "amber":
        return "sv-badge sv-badge-amber";
      case "rose":
        return "sv-badge sv-badge-rose";
      default:
        return "sv-badge sv-badge-glass";
    }
  };

  return (
    <span class={`${badgeClass()} ${props.class ?? ""}`}>
      <Show when={props.pulse}>
        <span style={{ width: "6px", height: "6px", "border-radius": "50%", background: "currentColor" }} />
      </Show>
      {props.children}
    </span>
  );
}
