import type { JSX } from "solid-js";
import { Show } from "solid-js";

export interface ChatMessageData {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
  model?: string;
  isWaiting?: boolean;
}

export interface SovereignMessageBubbleProps {
  message: ChatMessageData;
}

export function SovereignMessageBubble(props: SovereignMessageBubbleProps): JSX.Element {
  const isUser = () => props.message.role === "user";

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

      <div class="sv-chat-asst-text">
        {props.message.content}
      </div>

      <Show when={props.message.isWaiting}>
        <div class="sv-thinking-box">
          <div class="sv-wave-cluster">
            <div class="sv-wave-bar" />
            <div class="sv-wave-bar" />
            <div class="sv-wave-bar" />
            <div class="sv-wave-bar" />
          </div>
          <span class="sv-thinking-label">Thinking...</span>
        </div>
      </Show>
    </div>
  );
}
