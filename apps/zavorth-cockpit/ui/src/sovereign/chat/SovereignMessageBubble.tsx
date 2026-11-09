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
        {/* Darker Gray Glass Card with Copy on Hover */}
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
      {/* Free-Floating Dharma Thinking Indicator (Conceito 1 - Livre sem card) */}
      <Show when={props.message.isWaiting || props.message.thoughtLog}>
        <div style={{ display: "flex", "flex-direction": "column" }}>
          <button
            type="button"
            class={`sv-thinking-dharma-btn ${showThoughts() ? "sv-open" : ""}`}
            onClick={() => setShowThoughts((prev) => !prev)}
            title="Toggle Agent Chain-of-Thought"
          >
            <SovereignIcon name="dharma" size={14} />
            <span class={props.message.isWaiting ? "thinking-shimmer sv-thinking-dharma-label" : "sv-thinking-dharma-label"}>
              {props.message.isWaiting ? "Thinking..." : "Thought for"}
            </span>
            <span class="sv-thinking-dharma-timer">
              {props.message.thoughtDuration ?? "3.4s"}
            </span>
            <SovereignIcon name="chevron-right" size={10} class="sv-thinking-chevron" />
          </button>

          {/* Collapsible Chain-of-Thought Monologue Drawer */}
          <Show when={showThoughts()}>
            <div class="sv-thinking-drawer">
              <div class="sv-thinking-drawer-content">
                {props.message.thoughtLog ??
                  "Decomposed prompt into domain invariants: validating DDD bounded contexts, establishing sovereign zero-vendor abstraction layers, and verifying mechanical turn physics."}
              </div>
            </div>
          </Show>
        </div>
      </Show>

      {/* Autonomous Tool Execution Accordions */}
      <Show when={props.message.tools && props.message.tools.length > 0}>
        <div class="sv-tool-card-group">
          <For each={props.message.tools}>
            {(tool) => <SovereignToolPill tool={tool} />}
          </For>
        </div>
      </Show>

      {/* Assistant Body Text directly */}
      <div class="sv-chat-asst-text">
        {props.message.content}
      </div>
    </div>
  );
}
