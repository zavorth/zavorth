import type { JSX } from "solid-js";
import { createSignal, Show, For } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignToolPill, type ToolCallExecution } from "./SovereignToolPill.tsx";

export interface ChatMessageData {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
  model?: string;
  isWaiting?: boolean;
  thoughtLog?: string;
  thoughtDuration?: string;
  tools?: ToolCallExecution[];
}

export interface SovereignMessageBubbleProps {
  message: ChatMessageData;
}

export function SovereignMessageBubble(props: SovereignMessageBubbleProps): JSX.Element {
  const isUser = () => props.message.role === "user";
  const [showThoughts, setShowThoughts] = createSignal(false);
  const [copied, setCopied] = createSignal(false);

  const handleCopy = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(props.message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  if (isUser()) {
    return (
      <div class="sv-chat-turn-user">
        <div class="sv-chat-bubble-user">
          {props.message.content}
          <button
            type="button"
            class="sv-user-bubble-copy"
            onClick={handleCopy}
            title={copied() ? "Copied to clipboard!" : "Copy message"}
          >
            <SovereignIcon name={copied() ? "check" : "copy"} size={12} />
          </button>
        </div>

        <div class="sv-chat-user-meta">
          <span>{props.message.timestamp}</span>
        </div>
      </div>
    );
  }

  return (
    <div class="sv-chat-turn-asst">
      {/* 1. Dharma Thinking Trigger & Thought Drawer */}
      <Show when={props.message.isWaiting || props.message.thoughtLog}>
        <div style={{ display: "flex", "flex-direction": "column" }}>
          <button
            type="button"
            class={`row-trigger ${showThoughts() ? "active" : ""}`}
            style={{
              display: "inline-flex",
              "align-items": "center",
              gap: "8px",
              padding: "2px 0",
              color: "#71717a",
              background: "transparent",
              border: "none",
              cursor: "pointer",
              "font-size": "13px",
              transition: "color 0.15s ease",
            }}
            onClick={() => setShowThoughts((prev) => !prev)}
            title="Toggle Agent Chain-of-Thought"
          >
            <SovereignIcon name="dharma" size={15} />
            <div style={{ display: "inline-flex", "align-items": "center", gap: "6px" }}>
              <span class={props.message.isWaiting ? "thinking-shimmer" : ""} style={{ color: props.message.isWaiting ? undefined : "#71717a" }}>
                {props.message.isWaiting ? "Pensando..." : "Pensou por"}
              </span>
              <span class="mono" style={{ "font-size": "11.5px", color: "#71717a" }}>
                {props.message.thoughtDuration ?? "3.4s"}
              </span>
            </div>
            <SovereignIcon name="chevron-right" size={10} class="chevron-icon" />
          </button>

          {/* Thought content inside 1px spine drawer */}
          <div class={`drawer ${showThoughts() ? "open" : ""}`}>
            <div class="drawer-content" style={{ "margin-left": "7px", "padding-left": "14px", "border-left": "1px solid rgba(255,255,255,0.08)" }}>
              <p style={{ "font-size": "12px", "line-height": 1.6, color: "#71717a", "user-select": "text", "max-width": "540px", margin: "4px 0" }}>
                {props.message.thoughtLog ??
                  "Decomposed prompt into domain invariants: validating DDD bounded contexts, establishing sovereign zero-vendor abstraction layers, and verifying mechanical turn physics."}
              </p>
            </div>
          </div>
        </div>
      </Show>

      {/* 2. Autonomous Tool Executions along the 1px Vertical Timeline Spine */}
      <Show when={props.message.tools && props.message.tools.length > 0}>
        <div class="timeline-spine">
          <For each={props.message.tools}>
            {(tool) => <SovereignToolPill tool={tool} />}
          </For>
        </div>
      </Show>

      {/* 3. Assistant Final Response Body Text */}
      <div class="sv-chat-asst-text" style={{ "margin-top": props.message.tools && props.message.tools.length > 0 ? "10px" : "4px" }}>
        {props.message.content}
      </div>
    </div>
  );
}
