import type { JSX } from "solid-js";
import { createSignal, For } from "solid-js";
import { SovereignShellLayout } from "../shell/SovereignShellLayout.tsx";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignMessageBubble, type ChatMessageData } from "./SovereignMessageBubble.tsx";
import { SovereignComposer } from "./SovereignComposer.tsx";

export function SovereignChatView(): JSX.Element {
  const [messages, setMessages] = createSignal<ChatMessageData[]>([
    {
      id: "m-1",
      role: "user",
      content: "For this sample conversation, describe your reusable release-research job and what you are allowed to do. Keep it to two sentences.",
      timestamp: "4m ago",
    },
    {
      id: "m-2",
      role: "assistant",
      content: "I compare public software releases using official release notes, changelogs, and linked pull requests, then summarize consequential changes, breaking changes, and migration steps with source links and clear uncertainty. I may read public sources and write workspace drafts, but must ask before posting, changing repositories, connecting accounts, or running system-mutating commands, and must never disclose private information.",
      timestamp: "3m ago",
    },
    {
      id: "m-3",
      role: "user",
      content: "Turn this agent into a shareable Sovereign Module with clean-room DDD boundaries.",
      timestamp: "1m ago",
    },
    {
      id: "m-4",
      role: "assistant",
      content: "Prepared clean-room sovereign definition and exported domain contracts for verification.",
      commandSnippet: "Draft: { id: \"3d390a71\", spec: \"sovereign-agent.json\" }",
      isWaiting: true,
      timestamp: "Just now",
    },
  ]);

  const handleSendMessage = (content: string) => {
    const userMsg: ChatMessageData = {
      id: `m-${Date.now()}`,
      role: "user",
      content,
      timestamp: "Just now",
    };

    setMessages((prev) => [...prev, userMsg]);

    setTimeout(() => {
      const assistantMsg: ChatMessageData = {
        id: `m-${Date.now() + 1}`,
        role: "assistant",
        content: `Executing sovereign workflow for "${content}". Clean-room agents synchronized.`,
        isWaiting: true,
        timestamp: "Just now",
      };
      setMessages((prev) => [...prev, assistantMsg]);
    }, 600);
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
        {/* Header matching OpenClaw main-chat.png */}
        <header class="sv-chat-header">
          <div class="sv-chat-header-left">
            <span class="sv-chat-header-title">
              <SovereignIcon name="channels" size={15} />
              <span>release-scout / main</span>
            </span>

            <div class="sv-avatar-pile">
              <div class="sv-avatar-pile-item">Z</div>
              <div class="sv-avatar-pile-item">A</div>
            </div>
          </div>

          <div class="sv-chat-header-actions">
            <button type="button" class="sv-chat-header-action-btn" title="Share Session">
              <SovereignIcon name="agent" size={13} />
              <span>Share</span>
            </button>

            <button type="button" class="sv-chat-header-action-btn" title="Split Layout">
              <SovereignIcon name="workboard" size={13} />
              <span>Layout</span>
            </button>

            <button type="button" class="sv-chat-header-action-btn" title="More Options">
              <span>···</span>
            </button>

            <button type="button" class="sv-chat-header-action-btn" title="Session Details">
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

        {/* OpenClaw Two-Region Floating Composer */}
        <SovereignComposer onSend={handleSendMessage} />
      </div>
    </SovereignShellLayout>
  );
}
