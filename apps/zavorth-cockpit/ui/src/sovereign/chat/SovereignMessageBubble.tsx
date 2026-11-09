import type { JSX } from "solid-js";
import { For, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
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
      <div class="sv-chat-turn-user">
        <div>
          <div class="sv-chat-bubble-user">
            {props.message.content}
          </div>
          <div class="sv-chat-user-meta">
            {props.message.timestamp}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div class="sv-chat-turn-asst">
      <div class="sv-chat-asst-avatar">
        <SovereignIcon name="sparkles" size={17} />
      </div>

      <div class="sv-chat-asst-body-wrap">
        <div class="sv-chat-asst-header">
          <span class="sv-chat-asst-name">Zavorth</span>
          <Show when={props.message.model}>
            <span class="sv-chat-asst-model">· {props.message.model}</span>
          </Show>
          <span class="sv-chat-asst-time">{props.message.timestamp}</span>
        </div>

        <div class="sv-chat-asst-text">
          {props.message.content}
        </div>

        <Show when={props.message.tools && props.message.tools.length > 0}>
          <div class="sv-tool-list">
            <For each={props.message.tools}>
              {(tool) => <SovereignToolPill tool={tool} />}
            </For>
          </div>
        </Show>
      </div>
    </div>
  );
}
