import type { JSX } from "solid-js";
import { createSignal, createMemo, Show, For } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";

export interface SovereignComposerProps {
  onSend?: (message: string) => void;
  disabled?: boolean;
}

export interface ProviderCatalogModel {
  id: string;
  name: string;
  provider: string;
}

export function SovereignComposer(props: SovereignComposerProps): JSX.Element {
  const [text, setText] = createSignal("");
  const [selectedModel, setSelectedModel] = createSignal<string>("Gemini 2.5 Pro");
  const [selectedProvider, setSelectedProvider] = createSignal<string>("Google");
  const [effort, setEffort] = createSignal("High");
  const [showModelModal, setShowModelModal] = createSignal(false);
  const [showEffortMenu, setShowEffortMenu] = createSignal(false);
  const [modelSearch, setModelSearch] = createSignal("");

  const catalog: { provider: string; models: ProviderCatalogModel[] }[] = [
    {
      provider: "Google",
      models: [
        { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", provider: "Google" },
        { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", provider: "Google" },
      ],
    },
    {
      provider: "Anthropic",
      models: [
        { id: "claude-3.7-sonnet", name: "Claude 3.7 Sonnet", provider: "Anthropic" },
        { id: "claude-3.5-haiku", name: "Claude 3.5 Haiku", provider: "Anthropic" },
      ],
    },
    {
      provider: "OpenAI",
      models: [
        { id: "gpt-4o", name: "GPT-4o", provider: "OpenAI" },
        { id: "o3-mini", name: "o3-mini", provider: "OpenAI" },
      ],
    },
    {
      provider: "Local / OpenCode",
      models: [
        { id: "deepseek-r1-671b", name: "DeepSeek R1", provider: "Local / OpenCode" },
        { id: "zavorth-sovereign-32b", name: "Zavorth Sovereign 32B", provider: "Local / OpenCode" },
      ],
    },
  ];

  const filteredCatalog = createMemo(() => {
    const q = modelSearch().toLowerCase().trim();
    if (!q) return catalog;

    return catalog
      .map((cat) => ({
        ...cat,
        models: cat.models.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            m.provider.toLowerCase().includes(q),
        ),
      }))
      .filter((cat) => cat.models.length > 0);
  });

  const effortLevels = ["Off", "Low", "Medium", "High"];

  const handleSend = () => {
    const val = text().trim();
    if (!val || props.disabled) return;
    props.onSend?.(val);
    setText("");
    setShowModelModal(false);
    setShowEffortMenu(false);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <>
      <div class="sv-composer-outer">
        <div class="sv-composer-box">
          {/* Generous Text Writing Area */}
          <textarea
            rows={1}
            value={text()}
            onInput={(e) => setText(e.currentTarget.value)}
            onKeyDown={handleKeyDown}
            disabled={props.disabled}
            placeholder="Message Zavorth..."
            class="sv-composer-textarea"
          />

          {/* Bottom Bar: Action Controls (OpenClaw / OpenCode Standard) */}
          <div class="sv-composer-bottom-bar">
            <div class="sv-composer-actions-left">
              {/* Clean ghost + button (no cards or circles) */}
              <button
                type="button"
                class="sv-composer-attach-btn"
                title="Attach File"
              >
                <SovereignIcon name="plus" size={15} />
              </button>
            </div>

            <div class="sv-composer-actions-right">
              {/* OpenCode-Style Model Selector Button with Provider slash */}
              <button
                type="button"
                class={`sv-clean-dropdown-trigger ${showModelModal() ? "sv-open" : ""}`}
                onClick={() => {
                  setShowModelModal(true);
                  setShowEffortMenu(false);
                }}
                title="Select Model"
              >
                <span style={{ color: "#717888", "margin-right": "2px" }}>{selectedProvider()}</span>
                <span style={{ color: "#555c6d", "margin-right": "4px" }}>/</span>
                <span>{selectedModel()}</span>
                <SovereignIcon name="chevron-down" size={11} />
              </button>

              {/* Clean Reasoning Effort Selector Dropdown */}
              <div style={{ position: "relative" }}>
                <button
                  type="button"
                  class={`sv-clean-dropdown-trigger ${showEffortMenu() ? "sv-open" : ""}`}
                  onClick={() => {
                    setShowEffortMenu((prev) => !prev);
                  }}
                  title="Reasoning Effort"
                >
                  <span>{effort()}</span>
                  <SovereignIcon name="chevron-down" size={11} />
                </button>

                <Show when={showEffortMenu()}>
                  <div class="sv-clean-menu" style={{ right: "0", width: "120px" }}>
                    {effortLevels.map((lvl) => (
                      <div
                        class={`sv-clean-menu-item ${effort() === lvl ? "sv-active" : ""}`}
                        onClick={() => {
                          setEffort(lvl);
                          setShowEffortMenu(false);
                        }}
                      >
                        <span>{lvl}</span>
                        {effort() === lvl && <SovereignIcon name="check" size={12} />}
                      </div>
                    ))}
                  </div>
                </Show>
              </div>

              {/* Clean ghost microphone button (no cards or circles) */}
              <button
                type="button"
                class="sv-composer-mic-btn"
                title="Voice Input"
              >
                <SovereignIcon name="mic" size={15} />
              </button>

              {/* Circular Send Button */}
              <button
                type="button"
                class="sv-composer-send-btn"
                disabled={!text().trim() || props.disabled}
                onClick={handleSend}
                title="Send Message"
              >
                <SovereignIcon name="send" size={13} color="#0b0d13" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* OpenCode Real Command-Palette Model Selection Dialog (480px) */}
      <Show when={showModelModal()}>
        <div
          class="sv-modal-backdrop"
          onClick={() => setShowModelModal(false)}
        >
          <div
            class="sv-model-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Search Header */}
            <div class="sv-model-dialog-search-header">
              <SovereignIcon name="search" size={14} color="#717888" />
              <input
                type="text"
                class="sv-model-dialog-search-input"
                placeholder="Search models..."
                value={modelSearch()}
                onInput={(e) => setModelSearch(e.currentTarget.value)}
                autofocus
              />
              <div class="sv-model-dialog-actions">
                <button
                  type="button"
                  class="sv-model-dialog-action-btn"
                  title="Connect provider"
                  onClick={() => {}}
                >
                  <SovereignIcon name="plus" size={13} />
                </button>
                <button
                  type="button"
                  class="sv-model-dialog-action-btn"
                  title="Manage models"
                  onClick={() => {}}
                >
                  <SovereignIcon name="settings" size={13} />
                </button>
              </div>
            </div>

            {/* Dialog Body with OpenCode Sections & Single-line Rows */}
            <div class="sv-model-dialog-body">
              <For each={filteredCatalog()}>
                {(cat) => (
                  <div class="sv-provider-section">
                    <div class="sv-provider-header">
                      <span>{cat.provider}</span>
                    </div>

                    <div style={{ display: "flex", "flex-direction": "column", gap: "1px" }}>
                      <For each={cat.models}>
                        {(item) => {
                          const isCurrent = () => selectedModel() === item.name;
                          return (
                            <div
                              class={`sv-provider-model-row ${isCurrent() ? "sv-active" : ""}`}
                              onClick={() => {
                                setSelectedModel(item.name);
                                setSelectedProvider(item.provider);
                                setShowModelModal(false);
                              }}
                            >
                              <div class="sv-model-row-check">
                                {isCurrent() && (
                                  <SovereignIcon name="check" size={12} color="#f1f3f7" />
                                )}
                              </div>

                              <div class="sv-model-row-name-wrap">
                                <span class="sv-model-row-name">{item.name}</span>
                              </div>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  </div>
                )}
              </For>
            </div>

            {/* Dialog Footer */}
            <div class="sv-model-dialog-footer">
              <span>Press <strong style={{ color: "#a1a1aa" }}>↵</strong> to select</span>
              <span><strong style={{ color: "#a1a1aa" }}>Esc</strong> to dismiss</span>
            </div>
          </div>
        </div>
      </Show>
    </>
  );
}
