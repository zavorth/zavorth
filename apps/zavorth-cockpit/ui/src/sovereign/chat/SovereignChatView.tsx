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
      content: "I compare public software releases using official release notes, changelogs, and linked pull requests, then summarize consequential changes, breaking changes, and migration steps with source links and clear uncertainty. I may read public sources and write workspace drafts, but must ask before posting, changing repositories, connecting accounts, or running system-mutating commands.",
      timestamp: "3m ago",
      thoughtDuration: "2.8s",
      thoughtLog: "Parsed release-scout domain rules. Checked repository boundary constraints against policy contracts. Verified public versus workspace mutation permissions.",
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
      content: "Prepared clean-room sovereign definition and exported domain contracts for verification. The architectural boundary isolates domain models from infrastructure adapters.",
      isWaiting: true,
      timestamp: "Just now",
      thoughtDuration: "3.4s",
      thoughtLog: "Decomposing prompt into domain invariants: validating DDD bounded contexts, establishing sovereign zero-vendor abstraction layers, and verifying mechanical turn physics.",
      tools: [
        {
          id: "t-1",
          toolName: "verify_sovereign_tokens",
          status: "completed",
          durationMs: 24,
          args: { mode: "strict-cleanroom", scope: "domain-models" },
          output: "Tokens validated: 0 legacy bloat, 100% DDD boundaries confirmed.",
        },
        {
          id: "t-2",
          toolName: "audit_clean_room_similarity",
          status: "completed",
          durationMs: 68,
          args: { target: "sovereign-core", tolerance: 0.0 },
          output: "Isolation score: 100% sovereign cleanroom verified.",
        },
      ],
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
        content: `Executing sovereign mission: "${content}". Sovereign agents dispatched across the workspace.`,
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
        {/* Clean, Refined Header */}
        <header class="sv-chat-header">
          <div style={{ display: "flex", "align-items": "center", gap: "10px" }}>
            <span class="sv-chat-header-title">release-scout / main</span>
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
