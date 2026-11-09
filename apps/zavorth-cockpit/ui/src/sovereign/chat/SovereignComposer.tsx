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
  const [showConnectModal, setShowConnectModal] = createSignal(false);
  const [showManageModal, setShowManageModal] = createSignal(false);
  const [modelSearch, setModelSearch] = createSignal("");

  // Connect Provider Form State
  const [newProviderType, setNewProviderType] = createSignal("google");
  const [newProviderName, setNewProviderName] = createSignal("Google Gemini");
  const [newApiKey, setNewApiKey] = createSignal("");
  const [newBaseUrl, setNewBaseUrl] = createSignal("");
  const [newModelName, setNewModelName] = createSignal("");

  const providers = SovereignGatewayAdapter.useProviders();
  const selectedModelId = SovereignGatewayAdapter.useSelectedModelId();
  const selectedEffort = SovereignGatewayAdapter.useSelectedEffort();
  const currentModelSpec = SovereignGatewayAdapter.currentModelSpec;
  const recentModels = SovereignGatewayAdapter.recentModels;

  const [hoveredModelId, setHoveredModelId] = createSignal<string>("gemini-2.5-pro");
  const [flyoutTop, setFlyoutTop] = createSignal<number>(44);

  const effortLevels = ["Padrão", "Low", "Medium", "High", "Xhigh", "Max"];

  // Filter models dynamically based on search query and visibility
  const filteredProviders = createMemo(() => {
    const q = modelSearch().trim().toLowerCase();
    const allProviders = providers();

    return allProviders
      .map((group) => {
        const matchingModels = group.models.filter((m) => {
          if (!SovereignGatewayAdapter.isModelVisible(m.id)) return false;
          if (!q) return true;
          return (
            m.name.toLowerCase().includes(q) ||
            m.providerName.toLowerCase().includes(q) ||
            m.capabilities.toLowerCase().includes(q)
          );
        });
        return {
          ...group,
          models: matchingModels,
        };
      })
      .filter((group) => group.models.length > 0);
  });

  // Filter recent models
  const filteredRecent = createMemo(() => {
    const q = modelSearch().trim().toLowerCase();
    const list = recentModels();
    if (!q) return list;
    return list.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.providerName.toLowerCase().includes(q) ||
        m.capabilities.toLowerCase().includes(q)
    );
  });

  // Find hovered model spec for the right flyout
  const activeHoveredModel = createMemo<SovereignModelSpec>(() => {
    const id = hoveredModelId();
    const match = SovereignGatewayAdapter.findModelById(id);
    if (match) return match;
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

  const handleRowHover = (model: SovereignModelSpec, e: MouseEvent) => {
    setHoveredModelId(model.id);
    const row = e.currentTarget as HTMLElement;
    const dialog = row.closest(".sv-model-dialog") as HTMLElement;
    if (dialog && row) {
      const dialogRect = dialog.getBoundingClientRect();
      const rowRect = row.getBoundingClientRect();
      let top = rowRect.top - dialogRect.top;
      // Clamp so flyout doesn't overflow bottom of dialog container
      const flyoutHeight = 310;
      if (top + flyoutHeight > dialogRect.height) {
        top = Math.max(8, dialogRect.height - flyoutHeight);
      }
      setFlyoutTop(top);
    }
  };

  const handleConnectSubmit = (e: Event) => {
    e.preventDefault();
    const pType = newProviderType();
    const name = newProviderName().trim() || "Custom Provider";
    const mName = newModelName().trim() || `${name} Model`;
    const mId = mName.toLowerCase().replace(/\s+/g, "-");

    SovereignGatewayAdapter.registerProvider({
      providerId: `provider-${Date.now()}`,
      providerName: name,
      isCustom: true,
      enabled: true,
      models: [
        {
          id: mId,
          name: mName,
          provider: pType,
          providerName: name,
          variant: "Padrão",
          context: "128 mil context",
          contextTokens: 131072,
          capabilities: "Text, Code e Tools",
          supportsReasoning: true,
          supportsTools: true,
        },
      ],
    });

    SovereignGatewayAdapter.setSelectedModel(mId);
    setShowConnectModal(false);
    setShowModelModal(false);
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
                setFlyoutTop(44);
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

      {/* 4. OpenCode 1:1 Center Screen Model Selection Modal Dialog with Hover-Aligned Flyout */}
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
                    title="Connect provider (+)"
                    onClick={() => {
                      setShowModelModal(false);
                      setShowConnectModal(true);
                    }}
                  >
                    <SovereignIcon name="plus" size={15} color="#8b949e" />
                  </button>
                  <button
                    type="button"
                    class="sv-model-dialog-action-btn"
                    title="Manage models & providers"
                    onClick={() => {
                      setShowModelModal(false);
                      setShowManageModal(true);
                    }}
                  >
                    <SovereignIcon name="sliders" size={15} color="#8b949e" />
                  </button>
                </div>
              </div>

              {/* Dynamic Grouped List with Real Recent & Providers */}
              <div class="sv-model-dialog-body">
                {/* 1. Real Working Recent Models Section */}
                <Show when={filteredRecent().length > 0}>
                  <div class="sv-provider-section">
                    <div class="sv-provider-header">
                      <span>Recent</span>
                    </div>

                    <div class="sv-provider-models-list">
                      <For each={filteredRecent()}>
                        {(item) => {
                          const isCurrent = () => selectedModelId() === item.id;
                          const isHovered = () => hoveredModelId() === item.id;
                          return (
                            <div
                              class={`sv-provider-model-row ${isCurrent() ? "sv-active" : ""} ${
                                isHovered() ? "sv-hovered" : ""
                              }`}
                              onMouseEnter={(e) => handleRowHover(item, e)}
                              onClick={() => selectModel(item)}
                            >
                              {/* Left checkmark slot (18px) */}
                              <div class="sv-model-row-check">
                                <Show when={isCurrent()}>
                                  <SovereignIcon name="check" size={13} color="#f1f3f7" />
                                </Show>
                              </div>

                              {/* Model name & real provider hint side-by-side */}
                              <div class="sv-model-row-name-wrap">
                                <span class="sv-model-row-name">{item.name}</span>
                                <span class="sv-model-row-provider-hint">{item.providerName}</span>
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
                </Show>

                {/* 2. Real Providers Sections */}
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
                                onMouseEnter={(e) => handleRowHover(item, e)}
                                onClick={() => selectModel(item)}
                              >
                                {/* Left checkmark slot (18px) */}
                                <div class="sv-model-row-check">
                                  <Show when={isCurrent()}>
                                    <SovereignIcon name="check" size={13} color="#f1f3f7" />
                                  </Show>
                                </div>

                                {/* Model name */}
                                <div class="sv-model-row-name-wrap">
                                  <span class="sv-model-row-name">{item.name}</span>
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

            {/* Right-Attached Flyout Menu: Vertically Aligned Next to the Hovered Model */}
            <div
              class="sv-model-flyout"
              style={{
                top: `${flyoutTop()}px`,
              }}
            >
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

              {/* Technical Specifications Footer (From Live Model Definition) */}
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

      {/* 5. DialogConnectProvider Modal (Triggered by + Button) */}
      <Show when={showConnectModal()}>
        <div
          class="sv-modal-backdrop"
          onClick={() => setShowConnectModal(false)}
        >
          <div
            class="sv-manage-modal-box"
            onClick={(e) => e.stopPropagation()}
          >
            <div class="sv-manage-modal-header">
              <span class="sv-manage-modal-title">Connect Provider</span>
              <button
                type="button"
                class="sv-manage-modal-close"
                onClick={() => setShowConnectModal(false)}
              >
                ✕
              </button>
            </div>

            <form class="sv-connect-form" onSubmit={handleConnectSubmit}>
              <div class="sv-form-field">
                <label class="sv-form-label">Provider Type</label>
                <select
                  class="sv-form-select"
                  value={newProviderType()}
                  onChange={(e) => {
                    const val = e.currentTarget.value;
                    setNewProviderType(val);
                    if (val === "google") setNewProviderName("Google Gemini");
                    if (val === "anthropic") setNewProviderName("Anthropic Claude");
                    if (val === "openai") setNewProviderName("OpenAI");
                    if (val === "ollama") setNewProviderName("Ollama Local");
                    if (val === "custom") setNewProviderName("Custom Gateway");
                  }}
                >
                  <option value="google">Google DeepMind / Gemini</option>
                  <option value="anthropic">Anthropic Claude</option>
                  <option value="openai">OpenAI</option>
                  <option value="ollama">Ollama (Local Server)</option>
                  <option value="custom">OpenAI-Compatible Custom Endpoint</option>
                </select>
              </div>

              <div class="sv-form-field">
                <label class="sv-form-label">Provider Name</label>
                <input
                  type="text"
                  class="sv-form-input"
                  value={newProviderName()}
                  onInput={(e) => setNewProviderName(e.currentTarget.value)}
                  placeholder="e.g. My Custom Provider"
                  required
                />
              </div>

              <Show when={newProviderType() === "ollama" || newProviderType() === "custom"}>
                <div class="sv-form-field">
                  <label class="sv-form-label">Base URL / Endpoint</label>
                  <input
                    type="text"
                    class="sv-form-input"
                    value={newBaseUrl()}
                    onInput={(e) => setNewBaseUrl(e.currentTarget.value)}
                    placeholder="http://localhost:11434"
                  />
                </div>
              </Show>

              <div class="sv-form-field">
                <label class="sv-form-label">API Key / Token</label>
                <input
                  type="password"
                  class="sv-form-input"
                  value={newApiKey()}
                  onInput={(e) => setNewApiKey(e.currentTarget.value)}
                  placeholder="Enter secret API key or leave blank for local"
                />
              </div>

              <div class="sv-form-field">
                <label class="sv-form-label">Model Identifier</label>
                <input
                  type="text"
                  class="sv-form-input"
                  value={newModelName()}
                  onInput={(e) => setNewModelName(e.currentTarget.value)}
                  placeholder="e.g. gemini-2.5-pro, llama3.3:70b"
                  required
                />
              </div>

              <div class="sv-modal-actions">
                <button
                  type="button"
                  class="sv-modal-btn-cancel"
                  onClick={() => setShowConnectModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" class="sv-modal-btn-primary">
                  Connect Provider
                </button>
              </div>
            </form>
          </div>
        </div>
      </Show>

      {/* 6. DialogManageModels Modal (Triggered by Sliders Button, Matching OpenCode manage.tsx) */}
      <Show when={showManageModal()}>
        <div
          class="sv-modal-backdrop"
          onClick={() => setShowManageModal(false)}
        >
          <div
            class="sv-manage-modal-box"
            onClick={(e) => e.stopPropagation()}
          >
            <div class="sv-manage-modal-header">
              <span class="sv-manage-modal-title">Manage Models & Providers</span>
              <button
                type="button"
                class="sv-manage-modal-close"
                onClick={() => setShowManageModal(false)}
              >
                ✕
              </button>
            </div>

            <div class="sv-manage-modal-body">
              <For each={providers()}>
                {(group) => (
                  <div class="sv-manage-provider-block">
                    <div class="sv-manage-provider-header">
                      <span class="sv-manage-provider-name">{group.providerName}</span>
                      <span class="sv-manage-provider-count">{group.models.length} models</span>
                    </div>

                    <div class="sv-manage-models-list">
                      <For each={group.models}>
                        {(m) => {
                          const isVis = () => SovereignGatewayAdapter.isModelVisible(m.id);
                          return (
                            <div class="sv-manage-model-row">
                              <span class="sv-manage-model-title">{m.name}</span>
                              <label class="sv-toggle-switch">
                                <input
                                  type="checkbox"
                                  checked={isVis()}
                                  onChange={() => SovereignGatewayAdapter.toggleModelVisibility(m.id)}
                                />
                                <span class="sv-toggle-slider" />
                              </label>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  </div>
                )}
              </For>
            </div>

            <div class="sv-modal-actions" style={{ "justify-content": "space-between" }}>
              <button
                type="button"
                class="sv-modal-btn-secondary"
                onClick={() => {
                  setShowManageModal(false);
                  setShowConnectModal(true);
                }}
              >
                + Connect Another Provider
              </button>
              <button
                type="button"
                class="sv-modal-btn-primary"
                onClick={() => setShowManageModal(false)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </Show>
    </div>
  );
}
