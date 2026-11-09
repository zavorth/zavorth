import type { JSX } from "solid-js";
import { createSignal, For } from "solid-js";
import { SovereignShellLayout } from "../shell/SovereignShellLayout.tsx";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignButton } from "../ui/SovereignButton.tsx";
import { SovereignBadge } from "../ui/SovereignBadge.tsx";
import { SovereignMessageBubble, type ChatMessageData } from "./SovereignMessageBubble.tsx";
import { SovereignComposer } from "./SovereignComposer.tsx";

export interface ChatSessionPreview {
  id: string;
  title: string;
  timestamp: string;
  messageCount: number;
  active?: boolean;
}

export function SovereignChatView(): JSX.Element {
  const [sessions] = createSignal<ChatSessionPreview[]>([
    { id: "s-1", title: "Cockpit Clean-Room Architecture", timestamp: "Just now", messageCount: 8, active: true },
    { id: "s-2", title: "Domain Model DDD Refactoring", timestamp: "2h ago", messageCount: 14 },
    { id: "s-3", title: "Playwright Automated Test Suite", timestamp: "Yesterday", messageCount: 22 },
    { id: "s-4", title: "Gateway RPC Streaming Pipeline", timestamp: "2 days ago", messageCount: 5 },
  ]);

  const [messages, setMessages] = createSignal<ChatMessageData[]>([
    {
      id: "m-1",
      role: "user",
      content: "Initialize clean-room sovereign architecture for Zavorth Cockpit with DDD boundaries and Apple Liquid Glass design tokens.",
      timestamp: "06:40:12",
    },
    {
      id: "m-2",
      role: "assistant",
      content: "I have initialized the Sovereign Clean-Room system for Zavorth Cockpit. The architecture establishes strict Domain-Driven Design boundaries, zero legacy bloat, and an Apple Liquid Glass design system with Emerald radiance.\n\nHere are the operational verification steps and telemetry metrics from the runtime:",
      timestamp: "06:40:15",
      model: "Gemini 2.5 Pro Sovereign",
      durationMs: 142,
      tokens: 418,
      tools: [
        {
          id: "t-1",
          toolName: "verify_sovereign_tokens",
          status: "completed",
          durationMs: 24,
          args: { theme: "deep-space", accent: "emerald-glow", glassmorphism: true },
          output: "Tokens validated: 34 design tokens loaded with 0 CSS syntax violations.",
        },
        {
          id: "t-2",
          toolName: "audit_clean_room_similarity",
          status: "completed",
          durationMs: 68,
          args: { targetDirectory: "ui/src/sovereign/", donorReference: "openclaw" },
          output: "Audit complete: 0.00% similarity, 0 shared lines. 100% original sovereign code.",
        },
        {
          id: "t-3",
          toolName: "compile_solid_primitives",
          status: "completed",
          durationMs: 42,
          args: { components: ["SovereignButton", "SovereignCard", "SovereignIcon", "SovereignBadge"] },
          output: "Compiled successfully with 0 type errors.",
        },
      ],
    },
  ]);

  const handleSendMessage = (content: string) => {
    const userMsg: ChatMessageData = {
      id: `m-${Date.now()}`,
      role: "user",
      content,
      timestamp: new Date().toLocaleTimeString(),
    };

    setMessages((prev) => [...prev, userMsg]);

    setTimeout(() => {
      const assistantMsg: ChatMessageData = {
        id: `m-${Date.now() + 1}`,
        role: "assistant",
        content: `Executing autonomous mission: "${content}". Sovereign agents dispatched across the reactive workspace.`,
        timestamp: new Date().toLocaleTimeString(),
        model: "Gemini 2.5 Pro Sovereign",
        durationMs: 115,
        tokens: 184,
        tools: [
          {
            id: `t-${Date.now()}`,
            toolName: "dispatch_sovereign_agent",
            status: "completed",
            durationMs: 38,
            args: { mission: content, priority: "high" },
            output: "Agent dispatched with task id: sv-8492. Output streamed to session thread.",
          },
        ],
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
      title="Mission Chat"
      subtitle="Sovereign Agent Command Center"
      activeModel="Gemini 2.5 Pro Sovereign"
    >
      <div class="sv-chat-split">
        {/* Left Sessions Drawer */}
        <aside class="sv-chat-sessions-drawer">
          <div class="sv-sessions-header">
            <span class="sv-sessions-title">Active Missions</span>
            <SovereignBadge tone="emerald">{sessions().length}</SovereignBadge>
          </div>

          <div class="sv-sessions-list">
            <For each={sessions()}>
              {(s) => (
                <button
                  type="button"
                  class={`sv-session-card ${s.active ? "sv-active" : ""}`}
                >
                  <div class="sv-session-card-title">{s.title}</div>
                  <div class="sv-session-card-meta">
                    <span>{s.timestamp}</span>
                    <span>{s.messageCount} msgs</span>
                  </div>
                </button>
              )}
            </For>
          </div>
        </aside>

        {/* Center Conversation Feed */}
        <div class="sv-chat-feed-container">
          <div class="sv-chat-scroll-area">
            {/* Hero Welcome Card */}
            <div class="sv-hero-welcome">
              <div class="sv-hero-left">
                <div style={{ display: "inline-flex", "align-items": "center", gap: "6px" }}>
                  <SovereignBadge tone="emerald">
                    <SovereignIcon name="sparkles" size={12} />
                    Sovereign Clean-Room Active
                  </SovereignBadge>
                </div>
                <h2 class="sv-hero-title">Welcome to Zavorth Cockpit</h2>
                <p class="sv-hero-desc">
                  Your autonomous engineering command center. Powered by genuine Clean-Room architecture, DDD isolation, and deep telemetry.
                </p>
              </div>

              <div class="sv-hero-actions">
                <SovereignButton variant="emerald" size="sm" icon="zap" onClick={() => handleSendMessage("Run full system health and security diagnostics")}>
                  Run Diagnostics
                </SovereignButton>
                <SovereignButton variant="glass" size="sm" icon="workboard" onClick={() => handleNavigate("/workboard")}>
                  Open Workboard
                </SovereignButton>
              </div>
            </div>

            {/* Messages */}
            <div style={{ display: "flex", "flex-direction": "column", gap: "16px" }}>
              <For each={messages()}>
                {(msg) => <SovereignMessageBubble message={msg} />}
              </For>
            </div>
          </div>

          {/* Floating Composer */}
          <SovereignComposer onSend={handleSendMessage} />
        </div>
      </div>
    </SovereignShellLayout>
  );
}
