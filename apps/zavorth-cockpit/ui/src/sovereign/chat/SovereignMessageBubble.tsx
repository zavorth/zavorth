import type { JSX } from "solid-js";
import { createSignal, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";

export interface ChatMessageData {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
  model?: string;
  isWaiting?: boolean;
  thoughtLog?: string;
  thoughtDuration?: string;
}

export interface SovereignMessageBubbleProps {
  message: ChatMessageData;
}

export function SovereignMessageBubble(props: SovereignMessageBubbleProps): JSX.Element {
  const isUser = () => props.message.role === "user";
  const [showThoughts, setShowThoughts] = createSignal(false);

  if (isUser()) {
    return (
      <div class="sv-chat-turn-user">
        {/* Smoky translucent dark glass card */}
        <div class="sv-chat-bubble-user">
          {props.message.content}
        </div>

        <div class="sv-chat-user-meta">
          <span>{props.message.timestamp}</span>
        </div>
      </div>
    );
  }

  return (
    <div class="sv-chat-turn-asst">
      {/* Clean author header without square avatars */}
      <div class="sv-asst-author-bar">
        <span class="sv-asst-name">{props.message.model ?? "Zavorth"}</span>
        <span class="sv-asst-meta">{props.message.timestamp}</span>
      </div>

      {/* Advanced Dharma Thinking Component (Conceito 1) */}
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

      {/* Assistant Body Text */}
      <div class="sv-chat-asst-text">
        {props.message.content}
      </div>
    </div>
  );
}
