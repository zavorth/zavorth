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
      content: "Initialize clean-room sovereign architecture for Zavorth Cockpit with DDD boundaries and refined obsidian palette.",
      timestamp: "10:40 AM",
    },
    {
      id: "m-2",
      role: "assistant",
      content: "I have initialized the Sovereign Clean-Room system for Zavorth Cockpit. The architecture establishes strict Domain-Driven Design boundaries, zero legacy bloat, and a quiet, refined surface hierarchy modeled on the desktop benchmark.\n\nHere are the active verification receipts and telemetry metrics from the runtime:",
      timestamp: "10:40 AM",
      model: "Gemini 2.5 Pro",
      durationMs: 142,
      tokens: 418,
      tools: [
        {
          id: "t-1",
          toolName: "verify_sovereign_tokens",
          status: "completed",
          durationMs: 24,
          args: { theme: "refined-obsidian", glassmorphism: false },
          output: "Tokens validated: 34 design tokens loaded with 0 CSS syntax violations.",
        },
        {
          id: "t-2",
          toolName: "audit_clean_room_similarity",
          status: "completed",
          durationMs: 68,
          args: { targetDirectory: "ui/src/sovereign/", donorReference: "openclaw" },
          output: "Audit complete: 0.00% similarity, 0 shared lines. 100% original clean-room code.",
        },
        {
          id: "t-3",
          toolName: "compile_solid_primitives",
          status: "completed",
          durationMs: 42,
          args: { components: ["SovereignButton", "SovereignCard", "SovereignIcon"] },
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
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMsg]);

    setTimeout(() => {
      const assistantMsg: ChatMessageData = {
        id: `m-${Date.now() + 1}`,
        role: "assistant",
        content: `Executing autonomous mission: "${content}". Sovereign agents dispatched across the reactive workspace.`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        model: "Gemini 2.5 Pro",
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
    >
      <div class="sv-chat-page">
        {/* Header */}
        <header class="sv-chat-header">
          <div style={{ display: "flex", "align-items": "center", gap: "10px" }}>
            <span class="sv-chat-header-title">Cockpit Clean-Room Architecture</span>
            <div class="sv-chat-header-chip">
              <SovereignIcon name="sparkles" size={12} />
              <span>Gemini 2.5 Pro</span>
            </div>
          </div>

          <div class="sv-chat-header-actions">
            <button type="button" class="sv-ghost-btn" title="Share Session">
              <SovereignIcon name="channels" size={15} />
            </button>
            <button type="button" class="sv-ghost-btn" title="Session Settings">
              <SovereignIcon name="settings" size={15} />
            </button>
          </div>
        </header>

        {/* Stream */}
        <div class="sv-chat-stream">
          <div class="sv-chat-thread-container">
            <For each={messages()}>
              {(msg) => <SovereignMessageBubble message={msg} />}
            </For>
          </div>
        </div>

        {/* Floating OpenClaw Composer */}
        <SovereignComposer onSend={handleSendMessage} />
      </div>
    </SovereignShellLayout>
  );
}
