import type { JSX } from "solid-js";
import { createSignal, createMemo, For, Show } from "solid-js";
import { SovereignShellLayout } from "../shell/SovereignShellLayout.tsx";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignMessageBubble } from "./SovereignMessageBubble.tsx";
import { SovereignComposer } from "./SovereignComposer.tsx";
import { SovereignGatewayAdapter } from "../gateway/SovereignGatewayAdapter.ts";

export function SovereignChatView(): JSX.Element {
  const activeSession = SovereignGatewayAdapter.useActiveSession();
  const sessions = SovereignGatewayAdapter.useSessions();
  const messages = SovereignGatewayAdapter.useActiveMessages();
  const currentModel = SovereignGatewayAdapter.currentModelSpec;
  const currentEffort = SovereignGatewayAdapter.useSelectedEffort();

  // Layout & Inspector States
  const [isSplitView, setIsSplitView] = createSignal(false);
  const [showDetails, setShowDetails] = createSignal(false);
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
              class={`sv-chat-header-action-btn ${showDetails() ? "sv-active" : ""}`}
              title="Toggle session details inspector"
              onClick={() => setShowDetails((p) => !p)}
            >
              <SovereignIcon name="settings" size={13} />
              <span>Details</span>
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

          {/* C. Right Details Inspector Panel */}
          <Show when={showDetails()}>
            <aside class="sv-details-inspector">
              <div class="sv-inspector-header">
                <span>Session Details</span>
                <button
                  type="button"
                  class="sv-session-hover-btn"
                  onClick={() => setShowDetails(false)}
                  title="Close Inspector"
                >
                  <SovereignIcon name="close" size={13} />
                </button>
              </div>

              <div class="sv-inspector-body">
                {/* 1. Metadata */}
                <div class="sv-inspector-section">
                  <span class="sv-inspector-section-title">Session Metadata</span>
                  <div class="sv-inspector-field">
                    <span>Session ID</span>
                    <span class="sv-inspector-value">{activeSession().id}</span>
                  </div>
                  <div class="sv-inspector-field">
                    <span>Workspace</span>
                    <span class="sv-inspector-value">{activeSession().workspace}</span>
                  </div>
                  <div class="sv-inspector-field">
                    <span>Branch</span>
                    <span class="sv-inspector-value">{activeBranch()}</span>
                  </div>
                  <div class="sv-inspector-field">
                    <span>Status</span>
                    <span style={{ color: "#10b981", "font-weight": 500, "font-size": "11.5px" }}>Active</span>
                  </div>
                </div>

                {/* 2. Runtime & Model */}
                <div class="sv-inspector-section">
                  <span class="sv-inspector-section-title">Model Runtime</span>
                  <div class="sv-inspector-field">
                    <span>Model</span>
                    <span class="sv-inspector-value">{currentModel().name}</span>
                  </div>
                  <div class="sv-inspector-field">
                    <span>Provider</span>
                    <span class="sv-inspector-value">{currentModel().providerName}</span>
                  </div>
                  <div class="sv-inspector-field">
                    <span>Effort Level</span>
                    <span class="sv-inspector-value">{currentEffort()}</span>
                  </div>
                  <div class="sv-inspector-field">
                    <span>Generation Speed</span>
                    <span class="sv-inspector-value">48.2 tok/s</span>
                  </div>
                </div>

                {/* 3. Context Budget */}
                <div class="sv-inspector-section">
                  <div style={{ display: "flex", "align-items": "center", "justify-content": "space-between" }}>
                    <span class="sv-inspector-section-title">Context Budget</span>
                    <span class="mono" style={{ "font-size": "10.5px", color: "#58a6ff" }}>0.7%</span>
                  </div>
                  <div class="sv-token-meter">
                    <div class="sv-token-meter-fill" style={{ width: "0.7%" }} />
                  </div>
                  <div class="sv-inspector-field" style={{ "margin-top": "4px" }}>
                    <span>Tokens Used</span>
                    <span class="sv-inspector-value">14,240 / {currentModel().context}</span>
                  </div>
                </div>

                {/* 4. Autonomous Boundaries */}
                <div class="sv-inspector-section">
                  <span class="sv-inspector-section-title">Governance & Isolation</span>
                  <div class="sv-inspector-field">
                    <span>Tool Access</span>
                    <span style={{ color: "#58a6ff", "font-size": "11.5px" }}>Read & Write</span>
                  </div>
                  <div class="sv-inspector-field">
                    <span>DDD Cleanroom</span>
                    <span style={{ color: "#10b981", "font-size": "11.5px" }}>100% Isolated</span>
                  </div>
                  <div class="sv-inspector-field">
                    <span>Data Leakage</span>
                    <span style={{ color: "#10b981", "font-size": "11.5px" }}>Zero External</span>
                  </div>
                </div>
              </div>
            </aside>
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
