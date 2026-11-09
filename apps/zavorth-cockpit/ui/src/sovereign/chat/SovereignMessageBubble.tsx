import type { JSX } from "solid-js";
import { Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";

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
        {/* Smoky translucent dark card requested by user */}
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
      <div class="sv-chat-asst-avatar">
        <SovereignIcon name="sparkles" size={14} />
      </div>

      <div class="sv-chat-asst-body-wrap">
        <div class="sv-chat-asst-text">
          {props.message.content}
        </div>

        <Show when={props.message.isWaiting}>
          <div class="sv-status-narration">
            <div class="sv-status-dot-pulse" />
            <span>Waiting for response · 2s</span>
          </div>
        </Show>
      </div>
    </div>
  );
}
