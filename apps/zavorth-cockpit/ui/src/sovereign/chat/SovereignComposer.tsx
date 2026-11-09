import type { JSX } from "solid-js";
import { createSignal, createMemo, Show, For } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";

export interface SovereignComposerProps {
  onSend?: (message: string) => void;
  disabled?: boolean;
}

export interface OpenCodeCatalogModel {
  id: string;
  name: string;
  providerHint?: string;
  badge?: string;
  variant?: string;
  context?: string;
  capabilities?: string;
}

export function SovereignComposer(props: SovereignComposerProps): JSX.Element {
  const [text, setText] = createSignal("");
  const [selectedModel, setSelectedModel] = createSignal<string>("Flint 40B Free");
  const [effort, setEffort] = createSignal("High");
  const [showEffortMenu, setShowEffortMenu] = createSignal(false);
  const [selectedVariant, setSelectedVariant] = createSignal<string>("Padrão");
  const [hoveredModelId, setHoveredModelId] = createSignal<string>("flint-40b");
  const [showModelModal, setShowModelModal] = createSignal(false);
  const [modelSearch, setModelSearch] = createSignal("");

  const effortLevels = ["Off", "Low", "Medium", "High", "Max"];

  const catalog: { section: string; models: OpenCodeCatalogModel[] }[] = [
    {
      section: "Recent",
      models: [
        {
          id: "iceman-free",
          name: "Iceman Free",
          providerHint: "OpenCode",
          badge: "Grátis",
          variant: "Padrão",
          context: "128 mil context",
          capabilities: "Text e Tools",
        },
        {
          id: "crouton-alpha",
          name: "Crouton Alpha Free",
          providerHint: "OpenCode",
          badge: "Grátis",
          variant: "Padrão",
          context: "64 mil context",
          capabilities: "Text",
        },
        {
          id: "minimax-m3",
          name: "MiniMax-M3.1-Flash",
          providerHint: "NVIDIA (integrate.api.nvidia.com)",
          variant: "Padrão",
          context: "1M context",
          capabilities: "Text e Code",
        },
        {
          id: "inkling-2",
          name: "Inkling 2 Small Free",
          providerHint: "OpenCode",
          badge: "Grátis",
          variant: "Padrão",
          context: "32 mil context",
          capabilities: "Text",
        },
        {
          id: "nemotron-3",
          name: "Nemotron 3 Ultra 550B A55B",
          providerHint: "Nvidia",
          variant: "Padrão",
          context: "256 mil context",
          capabilities: "Reasoning e Tools",
        },
      ],
    },
    {
      section: "OpenCode",
      models: [
        {
          id: "beam-free",
          name: "Beam Free",
          badge: "Grátis",
          variant: "Padrão",
          context: "128 mil context",
          capabilities: "Text",
        },
        {
          id: "big-pickle",
          name: "Big Pickle",
          badge: "Grátis",
          variant: "Padrão",
          context: "128 mil context",
          capabilities: "Fast Text",
        },
        {
          id: "deepseek-v4",
          name: "DeepSeek V4.1 Flash Free",
          badge: "Grátis",
          variant: "Padrão",
          context: "128 mil context",
          capabilities: "Text e Tools",
        },
        {
          id: "flint-40b",
          name: "Flint 40B Free",
          badge: "Grátis",
          variant: "Padrão",
          context: "262 mil context",
          capabilities: "Text e Tools",
        },
        {
          id: "glm-5",
          name: "GLM-5.3-Flash Free",
          badge: "Grátis",
          variant: "Padrão",
          context: "128 mil context",
          capabilities: "Text",
        },
        {
          id: "longcat-2",
          name: "LongCat 2.5 Free",
          badge: "Grátis",
          variant: "Padrão",
          context: "256 mil context",
          capabilities: "Long Context",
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
            (m.providerHint && m.providerHint.toLowerCase().includes(q)),
        ),
      }))
      .filter((cat) => cat.models.length > 0);
  });

  const variantsList = ["Padrão", "Low", "Medium", "High", "Xhigh", "Max"];

  const activeModelMeta = createMemo(() => {
    for (const sec of catalog) {
      const found = sec.models.find((m) => m.id === hoveredModelId());
      if (found) return found;
    }
    return catalog[1].models[3]; // Flint 40B Free
  });

  const handleSend = () => {
    const val = text().trim();
    if (!val || props.disabled) return;
    props.onSend?.(val);
    setText("");
    setShowModelModal(false);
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
        <div class="sv-single-line-composer">
          {/* 1. Left Ghost + Button */}
          <button
            type="button"
            class="sv-composer-ghost-btn"
            title="Attach File"
          >
            <SovereignIcon name="plus" size={16} />
          </button>

          {/* 2. Middle Single-Line Input (Claude Code Style) */}
          <input
            type="text"
            value={text()}
            onInput={(e) => setText(e.currentTarget.value)}
            onKeyDown={handleKeyDown}
            disabled={props.disabled}
            placeholder="Message Zavorth..."
            class="sv-single-line-input"
          />

          {/* 3. Right Cluster: Model, Effort, Mic, Send */}
          <div class="sv-single-line-actions">
            {/* OpenCode Model Selector Trigger */}
            <button
              type="button"
              class={`sv-clean-chip-btn ${showModelModal() ? "sv-open" : ""}`}
              onClick={() => {
                setShowModelModal((prev) => !prev);
                setShowEffortMenu(false);
              }}
              title="Select Model"
            >
              <span>{selectedModel()}</span>
              <SovereignIcon name="chevron-down" size={11} />
            </button>

            {/* Effort Selector Dropdown Trigger */}
            <div style={{ position: "relative" }}>
              <button
                type="button"
                class={`sv-clean-chip-btn ${showEffortMenu() ? "sv-open" : ""}`}
                onClick={() => {
                  setShowEffortMenu((prev) => !prev);
                  setShowModelModal(false);
                }}
                title="Reasoning Effort"
              >
                <span>{effort()}</span>
                <SovereignIcon name="chevron-down" size={11} />
              </button>

              <Show when={showEffortMenu()}>
                <div class="sv-clean-menu" style={{ right: "0", width: "110px", bottom: "34px" }}>
                  <For each={effortLevels}>
                    {(lvl) => (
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
                    )}
                  </For>
                </div>
              </Show>
            </div>

            {/* Clean ghost microphone button */}
            <button
              type="button"
              class="sv-composer-ghost-btn"
              title="Voice Input"
            >
              <SovereignIcon name="mic" size={16} />
            </button>

            {/* Send Button */}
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

      {/* Real OpenCode Model Selection Dialog with Attached Flyout */}
      <Show when={showModelModal()}>
        <div
          class="sv-modal-backdrop"
          onClick={() => setShowModelModal(false)}
        >
          <div
            class="sv-opencode-dialog-wrapper"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 1. Main Search Dialog (440px) */}
            <div class="sv-model-dialog">
              {/* Search Header */}
              <div class="sv-model-dialog-search-header">
                <SovereignIcon name="search" size={14} color="#717888" />
                <input
                  type="text"
                  class="sv-model-dialog-search-input"
                  placeholder="Buscar modelos"
                  value={modelSearch()}
                  onInput={(e) => setModelSearch(e.currentTarget.value)}
                  autofocus
                />
                <div class="sv-model-dialog-actions">
                  <button
                    type="button"
                    class="sv-model-dialog-action-btn"
                    title="Adicionar provedor"
                  >
                    <SovereignIcon name="plus" size={13} />
                  </button>
                  <button
                    type="button"
                    class="sv-model-dialog-action-btn"
                    title="Configurações"
                  >
                    <SovereignIcon name="settings" size={13} />
                  </button>
                </div>
              </div>

              {/* Dialog Body with Sections & OpenCode Rows */}
              <div class="sv-model-dialog-body">
                <For each={filteredCatalog()}>
                  {(cat) => (
                    <div class="sv-provider-section">
                      <div class="sv-provider-header">
                        <span>{cat.section}</span>
                      </div>

                      <div style={{ display: "flex", "flex-direction": "column", gap: "1px" }}>
                        <For each={cat.models}>
                          {(item) => {
                            const isCurrent = () => selectedModel() === item.name;
                            const isHovered = () => hoveredModelId() === item.id;
                            return (
                              <div
                                class={`sv-provider-model-row ${isCurrent() ? "sv-active" : ""} ${
                                  isHovered() ? "sv-hovered" : ""
                                }`}
                                onMouseEnter={() => setHoveredModelId(item.id)}
                                onClick={() => {
                                  setSelectedModel(item.name);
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
                                  {item.providerHint && (
                                    <span class="sv-model-row-provider-hint">
                                      {item.providerHint}
                                    </span>
                                  )}
                                  {item.badge && (
                                    <span class="sv-opencode-badge">{item.badge}</span>
                                  )}
                                </div>

                                {isHovered() && (
                                  <div class="sv-model-row-variant-pill">
                                    <span>{selectedVariant()}</span>
                                    <SovereignIcon name="chevron-right" size={11} color="#656d7e" />
                                  </div>
                                )}
                              </div>
                            );
                          }}
                        </For>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </div>

            {/* 2. Attached Flyout Menu on the Right (176px) */}
            <div class="sv-model-flyout">
              <For each={variantsList}>
                {(variant) => (
                  <div
                    class={`sv-flyout-item ${selectedVariant() === variant ? "sv-active" : ""}`}
                    onClick={() => setSelectedVariant(variant)}
                  >
                    <span>{variant}</span>
                    {selectedVariant() === variant && (
                      <SovereignIcon name="check" size={12} color="#f1f3f7" />
                    )}
                  </div>
                )}
              </For>

              <div class="sv-flyout-divider" />

              <div class="sv-flyout-item">
                <span>Favorite</span>
                <span class="sv-flyout-keybind">CTRL F</span>
              </div>

              <div class="sv-flyout-divider" />

              <div class="sv-flyout-meta">
                <span class="sv-flyout-meta-line">
                  {activeModelMeta().providerHint ? `${activeModelMeta().providerHint} ·` : "OpenCode ·"}
                </span>
                <span class="sv-flyout-meta-line">
                  {activeModelMeta().context ?? "262 mil context"}
                </span>
                <span class="sv-flyout-meta-line">
                  {activeModelMeta().capabilities ?? "Text e Tools"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </Show>
    </>
  );
}
