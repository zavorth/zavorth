import type { JSX } from "solid-js";
import { createSignal, createMemo, For, Show } from "solid-js";
import { SovereignShellLayout } from "../shell/SovereignShellLayout.tsx";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignMessageBubble } from "./SovereignMessageBubble.tsx";
import { SovereignComposer } from "./SovereignComposer.tsx";
import { SovereignOverviewPanel } from "./SovereignOverviewPanel.tsx";
import { SovereignGatewayAdapter } from "../gateway/SovereignGatewayAdapter.ts";

export function SovereignChatView(): JSX.Element {
  const activeSession = SovereignGatewayAdapter.useActiveSession();
  const sessions = SovereignGatewayAdapter.useSessions();
  const messages = SovereignGatewayAdapter.useActiveMessages();
  const currentModel = SovereignGatewayAdapter.currentModelSpec;
  const currentEffort = SovereignGatewayAdapter.useSelectedEffort();

  // Layout & Overview Panel States
  const [isSplitView, setIsSplitView] = createSignal(false);
  const [showOverview, setShowOverview] = createSignal(false);
  const [splitSessionId, setSplitSessionId] = createSignal("s-todo");
  const [activeBranch, setActiveBranch] = createSignal("main");
  const [toastMessage, setToastMessage] = createSignal<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  if (typeof window !== "undefined") {
    window.addEventListener("zavorth:toast", (e: Event) => {
      const custom = e as CustomEvent<string>;
      if (custom.detail) showToast(custom.detail);
    });
  }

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

  const splitMessages = createMemo(() => {
    const sId = splitSessionId();
    return SovereignGatewayAdapter.getSessionTranscript(sId);
  });

  const handleShare = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(`https://zavorth.internal/session/${activeSession().id}`);
      showToast("Session link copied to clipboard");
    }
  };

  const toggleBranch = () => {
    setActiveBranch((prev) => (prev === "main" ? "release-scout" : "main"));
    showToast(`Switched active branch to ${activeBranch()}`);
  };

  return (
    <SovereignShellLayout
      currentPath="/"
      onNavigate={handleNavigate}
    >
      <div class="sv-chat-page">
        {/* Clean, Refined Header */}
        <header class="sv-chat-header">
          <div style={{ display: "flex", "align-items": "center", gap: "8px" }}>
            <span class="sv-chat-header-title">{activeSession().title}</span>
            <span style={{ color: "#6e7681" }}>/</span>
            <button
              type="button"
              class="sv-branch-chip"
              onClick={toggleBranch}
              title="Click to toggle branch / subagent"
            >
              <span>{activeBranch()}</span>
              <SovereignIcon name="chevron-down" size={10} color="#8b949e" />
            </button>
          </div>

          <div class="sv-chat-header-actions">
            <button
              type="button"
              class="sv-chat-header-action-btn"
              title="Share session link"
              onClick={handleShare}
            >
              <SovereignIcon name="agent" size={13} />
              <span>Share</span>
            </button>

            <button
              type="button"
              class={`sv-chat-header-action-btn ${isSplitView() ? "sv-active" : ""}`}
              title="Toggle split view layout"
              onClick={() => setIsSplitView((p) => !p)}
            >
              <SovereignIcon name="split" size={13} />
              <span>Layout</span>
            </button>

            <button
              type="button"
              class={`sv-chat-header-action-btn ${showOverview() ? "sv-active" : ""}`}
              title="Toggle Overview panel"
              onClick={() => setShowOverview((p) => !p)}
            >
              <SovereignIcon name="overview" size={13} />
              <span>Overview</span>
            </button>
          </div>
        </header>

        {/* Main Work Area: Chat Stream (Single or Split) + Inspector Panel */}
        <div class="sv-chat-main-container">
          {/* A. Single Pane Mode */}
          <Show when={!isSplitView()}>
            <div style={{ flex: 1, display: "flex", "flex-direction": "column", overflow: "hidden", position: "relative" }}>
              <div class="sv-chat-stream">
                <div class="sv-chat-thread-container">
                  <For each={messages()}>
                    {(msg) => <SovereignMessageBubble message={msg} />}
                  </For>
                </div>
              </div>
              <SovereignComposer onSend={handleSendMessage} />
            </div>
          </Show>

          {/* B. Split View Mode */}
          <Show when={isSplitView()}>
            <div class="sv-chat-split-container">
              {/* Left Pane (Primary active conversation) */}
              <div class="sv-split-pane">
                <div class="sv-split-pane-header">
                  <span style={{ "font-weight": 500, color: "#f1f3f7" }}>
                    Primary: {activeSession().title}
                  </span>
                  <span class="mono" style={{ "font-size": "10.5px", color: "#6e7681" }}>
                    {activeSession().workspace}
                  </span>
                </div>
                <div class="sv-chat-stream">
                  <div class="sv-chat-thread-container">
                    <For each={messages()}>
                      {(msg) => <SovereignMessageBubble message={msg} />}
                    </For>
                  </div>
                </div>
                <SovereignComposer onSend={handleSendMessage} />
              </div>

              {/* Split Divider */}
              <div class="sv-split-pane-divider" />

              {/* Right Pane (Secondary split conversation) */}
              <div class="sv-split-pane">
                <div class="sv-split-pane-header">
                  <div style={{ display: "flex", "align-items": "center", gap: "8px" }}>
                    <span>Comparing:</span>
                    <select
                      class="sv-split-select"
                      value={splitSessionId()}
                      onChange={(e) => setSplitSessionId(e.currentTarget.value)}
                    >
                      <For each={sessions().filter((s) => s.id !== activeSession().id)}>
                        {(s) => <option value={s.id}>{s.title}</option>}
                      </For>
                    </select>
                  </div>
                  <button
                    type="button"
                    class="sv-session-hover-btn"
                    title="Close Split View"
                    onClick={() => setIsSplitView(false)}
                  >
                    <SovereignIcon name="close" size={13} />
                  </button>
                </div>
                <div class="sv-chat-stream">
                  <div class="sv-chat-thread-container">
                    <For each={splitMessages()}>
                      {(msg) => <SovereignMessageBubble message={msg} />}
                    </For>
                  </div>
                </div>
              </div>
            </div>
          </Show>

          {/* C. Right Overview Panel (Replaces old details inspector) */}
          <Show when={showOverview()}>
            <SovereignOverviewPanel
              onClose={() => setShowOverview(false)}
              onOpenStudio={() => showToast("Zavorth Studio route (/studio) ready")}
            />
          </Show>
        </div>

        {/* Ephemeral Toast Notification */}
        <Show when={toastMessage()}>
          <div class="sv-toast-pill">
            <SovereignIcon name="check" size={13} color="#58a6ff" />
            <span>{toastMessage()}</span>
          </div>
        </Show>
      </div>
    </SovereignShellLayout>
  );
}
