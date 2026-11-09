import type { JSX } from "solid-js";
import { Show } from "solid-js";

export type BadgeTone = "emerald" | "teal" | "amber" | "rose" | "blue" | "glass";

export interface SovereignBadgeProps {
  tone?: BadgeTone;
  pulse?: boolean;
  class?: string;
  children: JSX.Element;
}

export function SovereignBadge(props: SovereignBadgeProps): JSX.Element {
  const tone = () => props.tone ?? "emerald";

  const toneStyles: Record<BadgeTone, { bg: string; text: string; border: string; dot: string }> = {
    emerald: {
      bg: "rgba(16, 185, 129, 0.12)",
      text: "#34d399",
      border: "rgba(16, 185, 129, 0.3)",
      dot: "#10b981",
    },
    teal: {
      bg: "rgba(20, 184, 166, 0.12)",
      text: "#2dd4bf",
      border: "rgba(20, 184, 166, 0.3)",
      dot: "#14b8a6",
    },
    amber: {
      bg: "rgba(245, 158, 11, 0.12)",
      text: "#fbbf24",
      border: "rgba(245, 158, 11, 0.3)",
      dot: "#f59e0b",
    },
    rose: {
      bg: "rgba(244, 63, 94, 0.12)",
      text: "#fb7185",
      border: "rgba(244, 63, 94, 0.3)",
      dot: "#f43f5e",
    },
    blue: {
      bg: "rgba(59, 130, 246, 0.12)",
      text: "#60a5fa",
      border: "rgba(59, 130, 246, 0.3)",
      dot: "#3b82f6",
    },
    glass: {
      bg: "rgba(255, 255, 255, 0.06)",
      text: "#94a3b8",
      border: "rgba(255, 255, 255, 0.1)",
      dot: "#cbd5e1",
    },
  };

  const current = () => toneStyles[tone()];

  return (
    <span
      class={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium tracking-wide uppercase select-none ${props.class ?? ""}`}
      style={{
        "background-color": current().bg,
        color: current().text,
        border: `1px solid ${current().border}`,
      }}
    >
      <Show when={props.pulse}>
        <span class="relative flex h-2 w-2">
          <span
            class="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"
            style={{ "background-color": current().dot }}
          />
          <span
            class="relative inline-flex rounded-full h-2 w-2"
            style={{ "background-color": current().dot }}
          />
        </span>
      </Show>
      {props.children}
    </span>
  );
}
