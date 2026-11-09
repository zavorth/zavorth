import type { JSX } from "solid-js";
import { Show } from "solid-js";
import { SovereignIcon, type IconName } from "./SovereignIcon.tsx";

export interface SovereignInputProps {
  value: string;
  onInput?: (value: string) => void;
  placeholder?: string;
  icon?: IconName;
  type?: string;
  disabled?: boolean;
  class?: string;
  clearable?: boolean;
}

export function SovereignInput(props: SovereignInputProps): JSX.Element {
  return (
    <div class={`relative flex items-center ${props.class ?? ""}`}>
      <Show when={props.icon}>
        <div class="absolute left-3 text-slate-400 pointer-events-none flex items-center">
          <SovereignIcon name={props.icon!} size={16} />
        </div>
      </Show>

      <input
        type={props.type ?? "text"}
        value={props.value}
        disabled={props.disabled}
        placeholder={props.placeholder}
        onInput={(e) => props.onInput?.(e.currentTarget.value)}
        class={`w-full bg-[rgba(15,23,36,0.7)] backdrop-blur-md text-sm text-slate-100 placeholder:text-slate-500 rounded-xl border border-[rgba(255,255,255,0.08)] py-2 transition-all duration-200 outline-none focus:border-[rgba(16,185,129,0.45)] focus:ring-2 focus:ring-[rgba(16,185,129,0.18)] ${
          props.icon ? "pl-9" : "pl-3.5"
        } ${props.clearable && props.value ? "pr-8" : "pr-3.5"}`}
      />

      <Show when={props.clearable && props.value}>
        <button
          type="button"
          onClick={() => props.onInput?.("")}
          class="absolute right-2.5 text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          <SovereignIcon name="trash" size={14} />
        </button>
      </Show>
    </div>
  );
}
