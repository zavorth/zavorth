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
      <div class="sv-msg-user-row">
        <div style={{ "max-width": "70%", display: "flex", "flex-direction": "column", "align-items": "flex-end" }}>
          <div class="sv-msg-user-bubble">
            <p style={{ margin: 0, "white-space": "pre-wrap" }}>{props.message.content}</p>
          </div>
          <span style={{ "font-size": "11px", color: "#64748b", "margin-top": "4px", "font-family": "monospace" }}>
            {props.message.timestamp}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div class="sv-msg-asst-row">
      <div class="sv-asst-avatar">
        <SovereignIcon name="sparkles" size={18} />
      </div>

      <div class="sv-msg-asst-container">
        <div class="sv-msg-asst-header">
          <span class="sv-msg-asst-name">Zavorth Sovereign</span>
          <Show when={props.message.model}>
            <span style={{ color: "#64748b", "font-family": "monospace" }}>· {props.message.model}</span>
          </Show>
          <SovereignBadge tone="emerald">Verified</SovereignBadge>
          <span style={{ "font-size": "11px", color: "#64748b", "font-family": "monospace", "margin-left": "auto" }}>
            {props.message.timestamp}
          </span>
        </div>

        <div class="sv-msg-asst-card">
          <div style={{ "white-space": "pre-wrap", display: "flex", "flex-direction": "column", gap: "10px" }}>
            {props.message.content}
          </div>

          <Show when={props.message.tools && props.message.tools.length > 0}>
            <div style={{ "margin-top": "14px", "padding-top": "12px", "border-top": "1px solid rgba(255,255,255,0.06)" }}>
              <span style={{ "font-size": "11px", "font-weight": "600", color: "#64748b", "text-transform": "uppercase", display: "block", "margin-bottom": "6px" }}>
                Autonomous Tool Invocations ({props.message.tools!.length})
              </span>
              <For each={props.message.tools}>
                {(tool) => <SovereignToolPill tool={tool} />}
              </For>
            </div>
          </Show>

          <Show when={props.message.tokens || props.message.durationMs}>
            <div style={{ "margin-top": "10px", "padding-top": "8px", "border-top": "1px solid rgba(255,255,255,0.04)", display: "flex", gap: "12px", "font-size": "11px", color: "#64748b", "font-family": "monospace" }}>
              <Show when={props.message.durationMs}>
                <span>Latency: {props.message.durationMs}ms</span>
              </Show>
              <Show when={props.message.tokens}>
                <span>Tokens: {props.message.tokens}</span>
              </Show>
            </div>
          </Show>
        </div>
      </div>
    </div>
  );
}
