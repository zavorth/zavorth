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
  description: string;
  contextWindow: string;
  tags: { label: string; color?: "green" | "blue" | "purple" }[];
}

export function SovereignComposer(props: SovereignComposerProps): JSX.Element {
  const [text, setText] = createSignal("");
  const [selectedModel, setSelectedModel] = createSignal<string>("Gemini 2.5 Pro");
  const [effort, setEffort] = createSignal("High");
  const [showModelModal, setShowModelModal] = createSignal(false);
  const [showEffortMenu, setShowEffortMenu] = createSignal(false);
  const [modelSearch, setModelSearch] = createSignal("");

  const catalog: { provider: string; models: ProviderCatalogModel[] }[] = [
    {
      provider: "Google DeepMind",
      models: [
        {
          id: "gemini-2.5-pro",
          name: "Gemini 2.5 Pro",
          provider: "Google DeepMind",
          description: "Premier frontier reasoning model for complex architectural synthesis.",
          contextWindow: "2M Context",
          tags: [
            { label: "Reasoning", color: "green" },
            { label: "2M Tokens", color: "blue" },
            { label: "Vision", color: "purple" },
          ],
        },
        {
          id: "gemini-2.5-flash",
          name: "Gemini 2.5 Flash",
          provider: "Google DeepMind",
          description: "Ultra-low latency multimodal model optimized for sub-second agent loops.",
          contextWindow: "1M Context",
          tags: [
            { label: "Fast", color: "blue" },
            { label: "1M Tokens" },
          ],
        },
      ],
    },
    {
      provider: "Anthropic",
      models: [
        {
          id: "claude-3.7-sonnet",
          name: "Claude 3.7 Sonnet",
          provider: "Anthropic",
          description: "Hybrid architecture supporting dynamically steered cognitive passes.",
          contextWindow: "200k Context",
          tags: [
            { label: "Hybrid Reasoning", color: "green" },
            { label: "Code Expert", color: "purple" },
          ],
        },
        {
          id: "claude-3.5-haiku",
          name: "Claude 3.5 Haiku",
          provider: "Anthropic",
          description: "Swift and efficient model for localized diff generation.",
          contextWindow: "200k Context",
          tags: [{ label: "Fast", color: "blue" }],
        },
      ],
    },
    {
      provider: "OpenAI",
      models: [
        {
          id: "gpt-4o",
          name: "GPT-4o",
          provider: "OpenAI",
          description: "Omni model integrating text, vision, and advanced reasoning.",
          contextWindow: "128k Context",
          tags: [
            { label: "Multimodal", color: "purple" },
            { label: "128k Tokens" },
          ],
        },
        {
          id: "o3-mini",
          name: "o3-mini",
          provider: "OpenAI",
          description: "Compact STEM and competitive coding reasoning specialist.",
          contextWindow: "200k Context",
          tags: [{ label: "Reasoning", color: "green" }],
        },
      ],
    },
    {
      provider: "Local / OpenCode & Sovereign Weights",
      models: [
        {
          id: "deepseek-r1-671b",
          name: "DeepSeek R1 (671B)",
          provider: "Local / OpenCode",
          description: "Open-weights frontier reasoning engine running self-hosted or via local proxy.",
          contextWindow: "128k Context",
          tags: [
            { label: "Open Weights", color: "green" },
            { label: "Full Reasoning", color: "purple" },
          ],
        },
        {
          id: "zavorth-sovereign-32b",
          name: "Zavorth Sovereign 32B",
          provider: "Local / OpenCode",
          description: "Offline native GGUF engine tuned for zero-leakage enterprise boundaries.",
          contextWindow: "32k Context",
          tags: [
            { label: "Offline", color: "green" },
            { label: "Local GGUF", color: "blue" },
          ],
        },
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
            m.provider.toLowerCase().includes(q) ||
            m.description.toLowerCase().includes(q) ||
            m.tags.some((t) => t.label.toLowerCase().includes(q)),
        ),
      }))
      .filter((cat) => cat.models.length > 0);
  });

  const totalModelsCount = createMemo(() => {
    return catalog.reduce((acc, cat) => acc + cat.models.length, 0);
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

          {/* Bottom Bar: Action Controls (OpenClaw Standard) */}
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
              {/* Clean Model Selector Button (Opens Center Screen Dialog like OpenCode) */}
              <button
                type="button"
                class={`sv-clean-dropdown-trigger ${showModelModal() ? "sv-open" : ""}`}
                onClick={() => {
                  setShowModelModal(true);
                  setShowEffortMenu(false);
                }}
                title="Select AI Model and Provider"
              >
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

      {/* OpenCode-Style Center Screen Model Selection Modal Dialog */}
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
                placeholder="Search models, providers or capabilities..."
                value={modelSearch()}
                onInput={(e) => setModelSearch(e.currentTarget.value)}
                autofocus
              />
              <span class="sv-model-dialog-esc-badge">Esc</span>
            </div>

            {/* Dialog Body with Provider Sections */}
            <div class="sv-model-dialog-body">
              <For each={filteredCatalog()}>
                {(cat) => (
                  <div class="sv-provider-section">
                    <div class="sv-provider-header">
                      <span>{cat.provider}</span>
                      <span style={{ "font-size": "10px", color: "#52525b" }}>{cat.models.length} models</span>
                    </div>

                    <div style={{ display: "flex", "flex-direction": "column", gap: "2px" }}>
                      <For each={cat.models}>
                        {(item) => {
                          const isCurrent = () => selectedModel() === item.name;
                          return (
                            <div
                              class={`sv-provider-model-row ${isCurrent() ? "sv-active" : ""}`}
                              onClick={() => {
                                setSelectedModel(item.name);
                                setShowModelModal(false);
                              }}
                            >
                              <div class="sv-model-row-left">
                                <div class="sv-model-row-title-line">
                                  <span class="sv-model-row-title">{item.name}</span>
                                  <For each={item.tags}>
                                    {(tag) => (
                                      <span
                                        class={`sv-model-feature-tag ${
                                          tag.color === "green"
                                            ? "sv-tag-green"
                                            : tag.color === "blue"
                                            ? "sv-tag-blue"
                                            : tag.color === "purple"
                                            ? "sv-tag-purple"
                                            : ""
                                        }`}
                                      >
                                        {tag.label}
                                      </span>
                                    )}
                                  </For>
                                </div>
                                <span class="sv-model-row-desc">{item.description}</span>
                              </div>

                              <div class="sv-model-row-right">
                                {isCurrent() && (
                                  <SovereignIcon name="check" size={14} color="#10b981" />
                                )}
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
              <span>{totalModelsCount()} models available across connected providers</span>
              <span>Press <strong style={{ color: "#a1a1aa" }}>↵ Enter</strong> to select, <strong style={{ color: "#a1a1aa" }}>Esc</strong> to dismiss</span>
            </div>
          </div>
        </div>
      </Show>
    </>
  );
}
