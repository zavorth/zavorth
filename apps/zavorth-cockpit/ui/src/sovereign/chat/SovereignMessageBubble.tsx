import type { JSX } from "solid-js";
import { Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";

export interface ChatMessageData {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
  model?: string;
  commandSnippet?: string;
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
        <div class="sv-chat-bubble-user">
          {props.message.content}
        </div>

        {/* Action icons row like OpenClaw main-chat.png */}
        <div class="sv-chat-user-actions-row">
          <span class="sv-user-action-icon" title="Reply">
            <SovereignIcon name="chat" size={13} />
          </span>
          <span class="sv-user-action-icon" title="Copy Message">
            <SovereignIcon name="check" size={13} />
          </span>
          <span style={{ display: "inline-flex", "align-items": "center", gap: "4px" }}>
            <SovereignIcon name="clock" size={12} />
            <span>{props.message.timestamp}</span>
          </span>
          <span style={{ color: "#8b8b94" }}>Message</span>
        </div>
      </div>
    );
  }

  return (
    <div class="sv-chat-turn-asst">
      <div class="sv-chat-asst-avatar">
        <SovereignIcon name="sparkles" size={15} />
      </div>

      <div class="sv-chat-asst-body-wrap">
        <div class="sv-chat-asst-text">
          {props.message.content}
        </div>

        <Show when={props.message.commandSnippet}>
          <div class="sv-chat-command-pill">
            <span style={{ color: "#f87171" }}>/skill create-sovereign</span>{" "}
            {props.message.commandSnippet}{" "}
            <span class="sv-chat-command-link">Review: Inspect Sovereign Matrix</span>
          </div>
        </Show>

        <Show when={props.message.isWaiting}>
          <div class="sv-status-narration">
            <div class="sv-coral-spinner" />
            <span>Waiting for a response · 2s</span>
          </div>
        </Show>
      </div>
    </div>
  );
}
