import type { JSX } from "solid-js";
import { createSignal, For, Show } from "solid-js";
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
  const [sessions, setSessions] = createSignal<ChatSessionPreview[]>([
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
      <div class="flex-1 flex overflow-hidden relative">
        {/* Left Session Drawer */}
        <aside class="hidden md:flex flex-col w-72 border-r border-[rgba(255,255,255,0.06)] bg-[rgba(9,14,23,0.5)] backdrop-blur-xl p-3">
          <div class="flex items-center justify-between pb-3 mb-2 border-b border-white/5">
            <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Active Missions
            </span>
            <SovereignBadge tone="emerald">{sessions().length}</SovereignBadge>
          </div>

          <div class="flex-1 overflow-y-auto space-y-1.5 pr-1">
            <For each={sessions()}>
              {(s) => (
                <button
                  type="button"
                  class={`w-full text-left p-3 rounded-xl transition-all duration-200 cursor-pointer ${
                    s.active
                      ? "bg-gradient-to-r from-emerald-500/15 to-transparent border border-emerald-500/30 text-white shadow-[0_4px_16px_rgba(16,185,129,0.1)]"
                      : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.03] border border-transparent"
                  }`}
                >
                  <div class="flex items-center justify-between mb-1">
                    <span class="text-xs font-medium truncate flex-1">{s.title}</span>
                  </div>
                  <div class="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{s.timestamp}</span>
                    <span class="font-mono">{s.messageCount} msgs</span>
                  </div>
                </button>
              )}
            </For>
          </div>
        </aside>

        {/* Center Conversation Thread */}
        <div class="flex-1 flex flex-col h-full overflow-hidden relative">
          <div class="flex-1 overflow-y-auto p-6 md:p-8 max-w-4xl mx-auto w-full">
            {/* Hero Welcome Banner */}
            <div class="mb-8 p-6 rounded-3xl sovereign-glass-panel bg-gradient-to-br from-emerald-950/30 via-slate-900/60 to-transparent border border-emerald-500/25 flex flex-col md:flex-row items-center justify-between gap-6">
              <div class="space-y-2 text-center md:text-left">
                <div class="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-xs font-medium text-emerald-400">
                  <SovereignIcon name="sparkles" size={13} />
                  <span>Sovereign Clean-Room Active</span>
                </div>
                <h2 class="text-xl md:text-2xl font-bold text-white tracking-tight">
                  Welcome to Zavorth Cockpit
                </h2>
                <p class="text-xs md:text-sm text-slate-300 max-w-lg leading-relaxed">
                  Your autonomous engineering command center. Powered by genuine Clean-Room architecture, DDD isolation, and deep telemetry.
                </p>
              </div>

              <div class="flex flex-col gap-2 w-full md:w-auto">
                <SovereignButton variant="emerald" size="sm" icon="zap" onClick={() => handleSendMessage("Run full system health and security diagnostics")}>
                  Run Diagnostics
                </SovereignButton>
                <SovereignButton variant="glass" size="sm" icon="workboard" onClick={() => handleNavigate("/workboard")}>
                  Open Workboard
                </SovereignButton>
              </div>
            </div>

            {/* Live Message Thread */}
            <div class="space-y-2">
              <For each={messages()}>
                {(msg) => <SovereignMessageBubble message={msg} />}
              </For>
            </div>
          </div>

          {/* Bottom Floating Composer */}
          <SovereignComposer onSend={handleSendMessage} />
        </div>
      </div>
    </SovereignShellLayout>
  );
}
