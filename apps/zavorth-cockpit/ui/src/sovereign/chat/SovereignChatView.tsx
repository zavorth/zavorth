import type { JSX } from "solid-js";
import { For } from "solid-js";
import { SovereignShellLayout } from "../shell/SovereignShellLayout.tsx";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignMessageBubble } from "./SovereignMessageBubble.tsx";
import { SovereignComposer } from "./SovereignComposer.tsx";
import { SovereignGatewayAdapter } from "../gateway/SovereignGatewayAdapter.ts";

export function SovereignChatView(): JSX.Element {
  const activeSession = SovereignGatewayAdapter.useActiveSession();
  const messages = SovereignGatewayAdapter.useActiveMessages();

  const handleSendMessage = (content: string) => {
    SovereignGatewayAdapter.sendMessageToActiveSession(content);
  };

  const handleNavigate = (path: string) => {
    if (path === "/" || path === "/workboard") {
      window.history.pushState({}, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    } else {
      window.location.assign(path);
    }
  };

  return (
    <SovereignShellLayout
      currentPath="/"
      onNavigate={handleNavigate}
    >
      <div class="sv-chat-page">
        {/* Clean, Refined Header */}
        <header class="sv-chat-header">
          <div style={{ display: "flex", "align-items": "center", gap: "10px" }}>
            <span class="sv-chat-header-title">{activeSession().title} / main</span>
          </div>

          <div class="sv-chat-header-actions">
            <button type="button" class="sv-chat-header-action-btn" title="Share">
              <SovereignIcon name="agent" size={13} />
              <span>Share</span>
            </button>

            <button type="button" class="sv-chat-header-action-btn" title="Layout">
              <SovereignIcon name="workboard" size={13} />
              <span>Layout</span>
            </button>

            <button type="button" class="sv-chat-header-action-btn" title="Details">
              <SovereignIcon name="settings" size={13} />
              <span>Details</span>
            </button>
          </div>
        </header>

        {/* Chat Transcript Stream */}
        <div class="sv-chat-stream">
          <div class="sv-chat-thread-container">
            <For each={messages()}>
              {(msg) => <SovereignMessageBubble message={msg} />}
            </For>
          </div>
        </div>

        {/* Refined Floating Modern Composer */}
        <SovereignComposer onSend={handleSendMessage} />
      </div>
    </SovereignShellLayout>
  );
}
