import type { JSX } from "solid-js";
import { createSignal, For, Show } from "solid-js";
import { SovereignShellLayout } from "../shell/SovereignShellLayout.tsx";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignMessageBubble } from "./SovereignMessageBubble.tsx";
import { SovereignComposer } from "./SovereignComposer.tsx";
import { SovereignGatewayAdapter } from "../gateway/SovereignGatewayAdapter.ts";

export interface StudioFileDetail {
  filePath: string;
  language?: string;
  mode?: string;
  content?: string;
}

export function SovereignChatView(): JSX.Element {
  const activeSession = SovereignGatewayAdapter.useActiveSession();
  const messages = SovereignGatewayAdapter.useActiveMessages();

  // Zavorth Studio Slide-Over State (integrated from thinking_dharma_component.html)
  const [studioFile, setStudioFile] = createSignal<StudioFileDetail | null>(null);

  if (typeof window !== "undefined") {
    window.addEventListener("zavorth:open", (e: Event) => {
      const custom = e as CustomEvent<StudioFileDetail>;
      setStudioFile(custom.detail);
    });
    window.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Escape" && studioFile()) {
        setStudioFile(null);
      }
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

        {/* Zavorth Studio Slide-Over Panel */}
        <Show when={studioFile()}>
          {(file) => (
            <>
              <div class="sv-studio-backdrop" onClick={() => setStudioFile(null)} />
              <aside class="sv-studio-panel">
                <div class="sv-studio-header">
                  <div class="sv-studio-title-wrap">
                    <SovereignIcon name="box" size={14} color="#a1a1aa" />
                    <span style={{ "font-size": "12.5px", "font-weight": 500, color: "#e4e4e7" }}>Zavorth Studio</span>
                    <span class="sv-studio-badge">
                      {file().mode === "create" ? "novo arquivo" : file().mode === "edit" ? "modificado" : "leitura"}
                    </span>
                  </div>
                  <button
                    type="button"
                    class="sv-session-hover-btn"
                    style={{ width: "26px", height: "26px" }}
                    onClick={() => setStudioFile(null)}
                    title="Fechar (Esc)"
                  >
                    <SovereignIcon name="close" size={14} />
                  </button>
                </div>

                <div class="sv-studio-filebar">
                  <span style={{ color: "#f4f4f5" }}>{file().filePath}</span>
                  <span style={{ color: "#71717a", "font-size": "11px" }}>{file().language ?? "TypeScript"}</span>
                </div>

                <pre class="sv-studio-editor select-text whitespace-pre outline-none">{file().content}</pre>

                <div class="sv-studio-footer">
                  <div style={{ display: "flex", "align-items": "center", gap: "6px" }}>
                    <span style={{ width: "6px", height: "6px", "border-radius": "50%", background: "#10b981" }} />
                    <span style={{ color: "#a1a1aa" }}>Conectado ao Workspace</span>
                  </div>
                  <span>Esc para fechar</span>
                </div>
              </aside>
            </>
          )}
        </Show>
      </div>
    </SovereignShellLayout>
  );
}
