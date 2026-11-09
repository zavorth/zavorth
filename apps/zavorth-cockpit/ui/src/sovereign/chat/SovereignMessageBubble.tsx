import type { JSX } from "solid-js";
import { For, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignBadge } from "../ui/SovereignBadge.tsx";
import { SovereignToolPill, type ToolCallExecution } from "./SovereignToolPill.tsx";

export interface ChatMessageData {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
  model?: string;
  tools?: ToolCallExecution[];
  tokens?: number;
  durationMs?: number;
}

export interface SovereignMessageBubbleProps {
  message: ChatMessageData;
}

export function SovereignMessageBubble(props: SovereignMessageBubbleProps): JSX.Element {
  const isUser = () => props.message.role === "user";

  if (isUser()) {
    return (
      <div class="flex justify-end mb-6 w-full sovereign-animate-fade-in">
        <div class="max-w-[80%] md:max-w-[70%] flex flex-col items-end">
          {/* User Message Glass Bubble */}
          <div class="relative p-4 rounded-2xl rounded-tr-sm bg-gradient-to-br from-emerald-500/20 via-teal-500/10 to-slate-900/80 backdrop-blur-xl border border-emerald-500/30 text-white text-sm shadow-[0_8px_24px_rgba(0,0,0,0.3)]">
            <p class="whitespace-pre-wrap leading-relaxed">{props.message.content}</p>
          </div>

          {/* Timestamp */}
          <span class="text-[11px] text-slate-500 mt-1 font-mono pr-1">
            {props.message.timestamp}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div class="flex items-start gap-3.5 mb-6 w-full sovereign-animate-fade-in">
      {/* Assistant Avatar with Emerald Breathing Glow */}
      <div class="relative flex-shrink-0 flex items-center justify-center w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500/25 to-teal-500/10 border border-emerald-500/40 shadow-[0_0_14px_rgba(16,185,129,0.3)]">
        <SovereignIcon name="sparkles" size={18} class="text-emerald-400" />
      </div>

      {/* Assistant Content Container */}
      <div class="flex-1 max-w-[88%] md:max-w-[80%] flex flex-col">
        {/* Header Metadata */}
        <div class="flex items-center gap-2 mb-1.5 select-none">
          <span class="text-xs font-semibold text-white tracking-tight">
            Zavorth Sovereign
          </span>
          <Show when={props.message.model}>
            <span class="text-[11px] text-slate-400 font-mono">
              · {props.message.model}
            </span>
          </Show>
          <SovereignBadge tone="emerald">Verified</SovereignBadge>
          <span class="text-[11px] text-slate-500 font-mono ml-auto">
            {props.message.timestamp}
          </span>
        </div>

        {/* Bubble Surface */}
        <div class="sovereign-glass-panel p-4.5 rounded-2xl rounded-tl-sm text-slate-100 text-sm leading-relaxed border border-[rgba(255,255,255,0.08)] bg-[rgba(15,23,36,0.7)] shadow-[0_8px_32px_rgba(0,0,0,0.35)]">
          <div class="whitespace-pre-wrap space-y-3">
            {props.message.content}
          </div>

          {/* Nested Tool Execution Accordions */}
          <Show when={props.message.tools && props.message.tools.length > 0}>
            <div class="mt-4 pt-3 border-t border-[rgba(255,255,255,0.06)]">
              <span class="text-[11px] font-medium text-slate-400 uppercase tracking-wider block mb-2">
                Autonomous Tool Invocations ({props.message.tools!.length})
              </span>
              <For each={props.message.tools}>
                {(tool) => <SovereignToolPill tool={tool} />}
              </For>
            </div>
          </Show>

          {/* Telemetry Metrics Footer */}
          <Show when={props.message.tokens || props.message.durationMs}>
            <div class="mt-3 pt-2.5 border-t border-[rgba(255,255,255,0.04)] flex items-center gap-3 text-[11px] text-slate-500 font-mono select-none">
              <Show when={props.message.durationMs}>
                <span>Latency: {props.message.durationMs}ms</span>
              </Show>
              <Show when={props.message.tokens}>
                <span>·</span>
                <span>Tokens: {props.message.tokens}</span>
              </Show>
            </div>
          </Show>
        </div>
      </div>
    </div>
  );
}
