import type { JSX } from "solid-js";
import { createSignal, createMemo, Show, For } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import {
  SovereignGatewayAdapter,
  type SovereignModelSpec,
} from "../gateway/SovereignGatewayAdapter.ts";

export interface SovereignComposerProps {
  onSend?: (message: string) => void;
  disabled?: boolean;
}

export function SovereignComposer(props: SovereignComposerProps): JSX.Element {
  const [text, setText] = createSignal("");
  const [showEffortMenu, setShowEffortMenu] = createSignal(false);
  const [showModelModal, setShowModelModal] = createSignal(false);
  const [modelSearch, setModelSearch] = createSignal("");

  const providers = SovereignGatewayAdapter.useProviders();
  const selectedModelId = SovereignGatewayAdapter.useSelectedModelId();
  const selectedEffort = SovereignGatewayAdapter.useSelectedEffort();
  const currentModelSpec = SovereignGatewayAdapter.currentModelSpec;

  const [hoveredModelId, setHoveredModelId] = createSignal<string>("gemini-2.5-pro");

  const effortLevels = ["Padrão", "Low", "Medium", "High", "Xhigh", "Max"];

  // Filter models dynamically based on search query
  const filteredProviders = createMemo(() => {
    const q = modelSearch().trim().toLowerCase();
    if (!q) return providers();

    return providers()
      .map((group) => {
        const matchingModels = group.models.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            m.providerName.toLowerCase().includes(q) ||
            m.capabilities.toLowerCase().includes(q)
        );
        return {
          ...group,
          models: matchingModels,
        };
      })
      .filter((group) => group.models.length > 0);
  });

  // Find hovered model spec for the right flyout
  const activeHoveredModel = createMemo<SovereignModelSpec>(() => {
    const id = hoveredModelId();
    for (const group of providers()) {
      const match = group.models.find((m) => m.id === id);
      if (match) return match;
    }
    return currentModelSpec();
  });

  const handleSend = () => {
    const val = text().trim();
    if (!val || props.disabled) return;
    props.onSend?.(val);
    setText("");
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const selectModel = (model: SovereignModelSpec) => {
    SovereignGatewayAdapter.setSelectedModel(model.id);
    if (model.variant && model.variant !== "Padrão") {
      SovereignGatewayAdapter.setSelectedEffort(model.variant);
    }
    setShowModelModal(false);
  };

  const selectEffort = (level: string) => {
    SovereignGatewayAdapter.setSelectedEffort(level);
    setShowEffortMenu(false);
  };

  return (
    <div class="sv-composer-wrapper">
      <div class="sv-composer-outer">
        {/* Single-Line Claude Code Composer Container (42px height) */}
        <div class="sv-single-line-composer">
          {/* 1. Ghost Plus Button */}
          <button
            type="button"
            class="sv-composer-ghost-btn"
            title="Add context / files"
            onClick={() => {}}
          >
            <SovereignIcon name="plus" size={17} />
          </button>

          {/* 2. Expanding Input Field */}
          <input
            type="text"
            class="sv-single-line-input"
            placeholder="Message Zavorth..."
            value={text()}
            onInput={(e) => setText(e.currentTarget.value)}
            onKeyDown={handleKeyDown}
            disabled={props.disabled}
          />

          {/* 3. Action Controls on the Same Single Line */}
          <div class="sv-single-line-actions">
            {/* Model Selector Chip */}
            <button
              type="button"
              class={`sv-clean-chip-btn ${showModelModal() ? "sv-open" : ""}`}
              onClick={() => {
                setHoveredModelId(selectedModelId());
                setShowModelModal(true);
              }}
              title="Select AI Model"
            >
              <span>{currentModelSpec().name}</span>
              <SovereignIcon name="chevron-down" size={12} />
            </button>

            {/* Effort Selector Chip & Dropdown */}
            <div style={{ position: "relative" }}>
              <button
                type="button"
                class={`sv-clean-chip-btn ${showEffortMenu() ? "sv-open" : ""}`}
                onClick={() => setShowEffortMenu((p) => !p)}
                title="Reasoning Effort"
              >
                <span>{selectedEffort()}</span>
                <SovereignIcon name="chevron-down" size={12} />
              </button>

              <Show when={showEffortMenu()}>
                <div class="sv-clean-menu" style={{ right: "0", width: "120px", bottom: "34px" }}>
                  <For each={effortLevels}>
                    {(lvl) => (
                      <div
                        class={`sv-clean-menu-item ${selectedEffort() === lvl ? "sv-active" : ""}`}
                        onClick={() => selectEffort(lvl)}
                      >
                        <span>{lvl}</span>
                        <Show when={selectedEffort() === lvl}>
                          <SovereignIcon name="check" size={12} />
                        </Show>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </div>

            {/* Microphone Dictation Button */}
            <button
              type="button"
              class="sv-composer-ghost-btn"
              title="Voice dictation"
              onClick={() => {}}
            >
              <SovereignIcon name="mic" size={16} />
            </button>

            {/* Send Arrow Button */}
            <button
              type="button"
              class="sv-composer-send-btn"
              onClick={handleSend}
              disabled={!text().trim() || props.disabled}
              title="Send message"
            >
              <SovereignIcon name="arrow-up" size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* 4. OpenCode 1:1 Center Screen Model Selection Modal Dialog */}
      <Show when={showModelModal()}>
        <div
          class="sv-modal-backdrop"
          onClick={() => setShowModelModal(false)}
        >
          <div
            class="sv-opencode-dialog-wrapper"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Main Dialog Box */}
            <div class="sv-model-dialog">
              {/* Top Search Bar */}
              <div class="sv-model-dialog-search-header">
                <SovereignIcon name="search" size={15} color="#6e7681" />
                <input
                  type="text"
                  class="sv-model-dialog-search-input"
                  placeholder="Buscar modelos..."
                  value={modelSearch()}
                  onInput={(e) => setModelSearch(e.currentTarget.value)}
                  autofocus
                />
                <div class="sv-model-dialog-actions">
                  <button
                    type="button"
                    class="sv-model-dialog-action-btn"
                    title="Add custom provider"
                  >
                    <SovereignIcon name="plus" size={14} color="#8b949e" />
                  </button>
                  <button
                    type="button"
                    class="sv-model-dialog-action-btn"
                    title="Model settings"
                  >
                    <SovereignIcon name="sliders" size={14} color="#8b949e" />
                  </button>
                </div>
              </div>

              {/* Dynamic Grouped List by Provider */}
              <div class="sv-model-dialog-body">
                <For each={filteredProviders()}>
                  {(group) => (
                    <div class="sv-provider-section">
                      <div class="sv-provider-header">
                        <span>{group.providerName}</span>
                      </div>

                      <div class="sv-provider-models-list">
                        <For each={group.models}>
                          {(item) => {
                            const isCurrent = () => selectedModelId() === item.id;
                            const isHovered = () => hoveredModelId() === item.id;
                            return (
                              <div
                                class={`sv-provider-model-row ${isCurrent() ? "sv-active" : ""} ${
                                  isHovered() ? "sv-hovered" : ""
                                }`}
                                onMouseEnter={() => setHoveredModelId(item.id)}
                                onClick={() => selectModel(item)}
                              >
                                {/* Left checkmark slot (16px) */}
                                <div class="sv-model-row-check">
                                  <Show when={isCurrent()}>
                                    <SovereignIcon name="check" size={13} color="#f1f3f7" />
                                  </Show>
                                </div>

                                {/* Model name & subtle badges */}
                                <div class="sv-model-row-name-wrap">
                                  <span class="sv-model-row-name">{item.name}</span>
                                  <Show when={item.badge}>
                                    <span class="sv-opencode-badge">{item.badge}</span>
                                  </Show>
                                </div>

                                {/* Right Variant / Effort indicator on active or hover */}
                                <div class="sv-model-row-variant-pill">
                                  <span>{item.variant ?? "Padrão"}</span>
                                  <SovereignIcon name="chevron-right" size={11} color="#6e7681" />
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
            </div>

            {/* Right-Attached Flyout Menu (160px width matching OpenCode) */}
            <div class="sv-model-flyout">
              <For each={effortLevels}>
                {(variant) => (
                  <div
                    class={`sv-flyout-item ${selectedEffort() === variant ? "sv-active" : ""}`}
                    onClick={() => selectEffort(variant)}
                  >
                    <span>{variant}</span>
                    <Show when={selectedEffort() === variant}>
                      <SovereignIcon name="check" size={12} color="#f1f3f7" />
                    </Show>
                  </div>
                )}
              </For>

              <div class="sv-flyout-divider" />

              <div class="sv-flyout-item" onClick={() => {}}>
                <span>Favorite</span>
                <span class="sv-flyout-keybind">CTRL F</span>
              </div>

              <div class="sv-flyout-divider" />

              {/* Technical Specifications Footer */}
              <div class="sv-flyout-meta">
                <span class="sv-flyout-meta-line">
                  {activeHoveredModel().providerName} ·
                </span>
                <span class="sv-flyout-meta-line">
                  {activeHoveredModel().context}
                </span>
                <span class="sv-flyout-meta-line">
                  {activeHoveredModel().capabilities}
                </span>
              </div>
            </div>
          </div>
        </div>
      </Show>
    </div>
  );
}
