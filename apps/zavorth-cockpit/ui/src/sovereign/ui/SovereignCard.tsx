import type { JSX } from "solid-js";
import { Show } from "solid-js";

export interface SovereignCardProps {
  title?: JSX.Element;
  subtitle?: JSX.Element;
  headerAction?: JSX.Element;
  footer?: JSX.Element;
  class?: string;
  glowOnHover?: boolean;
  children: JSX.Element;
}

export function SovereignCard(props: SovereignCardProps): JSX.Element {
  return (
    <div
      class={`sovereign-glass-panel relative flex flex-col p-4 transition-all duration-300 ${
        props.glowOnHover ? "hover:-translate-y-0.5 hover:border-[rgba(16,185,129,0.35)] hover:shadow-[0_12px_36px_rgba(16,185,129,0.12)]" : ""
      } ${props.class ?? ""}`}
    >
      <Show when={props.title || props.headerAction}>
        <div class="flex items-center justify-between pb-3 mb-3 border-b border-[rgba(255,255,255,0.06)]">
          <div>
            <Show when={props.title}>
              <h3 class="text-sm font-semibold text-white tracking-tight">{props.title}</h3>
            </Show>
            <Show when={props.subtitle}>
              <p class="text-xs text-slate-400 mt-0.5">{props.subtitle}</p>
            </Show>
          </div>
          <Show when={props.headerAction}>
            <div class="flex items-center gap-2">{props.headerAction}</div>
          </Show>
        </div>
      </Show>

      <div class="flex-1">{props.children}</div>

      <Show when={props.footer}>
        <div class="pt-3 mt-3 border-t border-[rgba(255,255,255,0.06)] flex items-center justify-between text-xs text-slate-400">
          {props.footer}
        </div>
      </Show>
    </div>
  );
}
