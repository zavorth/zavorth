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

interface CatalogProviderOption {
  id: string;
  name: string;
  type: string;
  category: "local" | "aggregator" | "frontier" | "custom";
  defaultEndpoint?: string;
  placeholderKey?: string;
  isLocal?: boolean;
}

const PROVIDER_CATALOG: CatalogProviderOption[] = [
  // Local & Open Weights
  {
    id: "ollama",
    name: "Ollama",
    type: "Local Engine",
    category: "local",
    defaultEndpoint: "http://localhost:11434",
    isLocal: true,
  },
  {
    id: "lm-studio",
    name: "LM Studio / vLLM",
    type: "Local Server",
    category: "local",
    defaultEndpoint: "http://localhost:1234/v1",
    isLocal: true,
  },
  {
    id: "zavorth-core",
    name: "Zavorth Sovereign Core",
    type: "Offline GGUF",
    category: "local",
    defaultEndpoint: "local-engine://embedded",
    isLocal: true,
  },

  // Aggregators & High-Speed
  {
    id: "openrouter",
    name: "OpenRouter",
    type: "Aggregator",
    category: "aggregator",
    placeholderKey: "sk-or-v1-...",
  },
  {
    id: "groq",
    name: "Groq",
    type: "Fast LPU",
    category: "aggregator",
    placeholderKey: "gsk_...",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    type: "Cloud API",
    category: "aggregator",
    placeholderKey: "sk-...",
  },
  {
    id: "mistral",
    name: "Mistral AI",
    type: "Cloud API",
    category: "aggregator",
    placeholderKey: "...",
  },

  // Frontier Clouds
  {
    id: "google-deepmind",
    name: "Google Gemini",
    type: "Frontier Cloud",
    category: "frontier",
    placeholderKey: "AIzaSy...",
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    type: "Frontier Cloud",
    category: "frontier",
    placeholderKey: "sk-ant-api03-...",
  },
  {
    id: "openai",
    name: "OpenAI",
    type: "Frontier Cloud",
    category: "frontier",
    placeholderKey: "sk-proj-...",
  },

  // Custom Endpoint
  {
    id: "custom",
    name: "Custom OpenAI-Compatible",
    type: "Custom Proxy",
    category: "custom",
    defaultEndpoint: "https://api.internal/v1",
  },
];

export function SovereignComposer(props: SovereignComposerProps): JSX.Element {
  const [text, setText] = createSignal("");
  const [showEffortMenu, setShowEffortMenu] = createSignal(false);
  const [showModelModal, setShowModelModal] = createSignal(false);
  const [showConnectModal, setShowConnectModal] = createSignal(false);
  const [showManageModal, setShowManageModal] = createSignal(false);
  const [modelSearch, setModelSearch] = createSignal("");
  const [manageSearch, setManageSearch] = createSignal("");

  // Connect Provider Flow State
  const [connectStep, setConnectStep] = createSignal<"picker" | "configure">("picker");
  const [connectSearch, setConnectSearch] = createSignal("");
  const [selectedCatalogProvider, setSelectedCatalogProvider] = createSignal<CatalogProviderOption>(
    PROVIDER_CATALOG[0]
  );
  const [endpointInput, setEndpointInput] = createSignal("http://localhost:11434");
  const [apiKeyInput, setApiKeyInput] = createSignal("");
  const [customNameInput, setCustomNameInput] = createSignal("Ollama");
  const [customModelInput, setCustomModelInput] = createSignal("");
  const [isConnecting, setIsConnecting] = createSignal(false);

  const providers = SovereignGatewayAdapter.useProviders();
  const selectedModelId = SovereignGatewayAdapter.useSelectedModelId();
  const selectedEffort = SovereignGatewayAdapter.useSelectedEffort();
  const currentModelSpec = SovereignGatewayAdapter.currentModelSpec;
  const recentModels = SovereignGatewayAdapter.recentModels;

  const effortLevels = ["Low", "Medium", "High", "Max"];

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

  // Filter providers in Manage Models modal
  const filteredManageProviders = createMemo(() => {
    const q = manageSearch().trim().toLowerCase();
    const allProviders = providers();
    if (!q) return allProviders;

    return allProviders
      .map((group) => {
        const matchesGroup = group.providerName.toLowerCase().includes(q);
        const matchingModels = group.models.filter(
          (m) =>
            matchesGroup ||
            m.name.toLowerCase().includes(q) ||
            m.capabilities.toLowerCase().includes(q)
        );
        return {
          ...group,
          models: matchingModels,
        };
      })
      .filter((group) => group.models.length > 0);
  });

  // Filter catalog options in Connect Provider picker
  const filteredCatalog = createMemo(() => {
    const q = connectSearch().trim().toLowerCase();
    if (!q) return PROVIDER_CATALOG;
    return PROVIDER_CATALOG.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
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
    setShowModelModal(false);
  };

  const selectEffort = (level: string) => {
    SovereignGatewayAdapter.setSelectedEffort(level);
    setShowEffortMenu(false);
  };

  const openConnectProvider = (option?: CatalogProviderOption) => {
    if (option) {
      setSelectedCatalogProvider(option);
      setEndpointInput(option.defaultEndpoint || "");
      setApiKeyInput("");
      setCustomNameInput(option.name);
      setCustomModelInput("");
      setConnectStep("configure");
    } else {
      setConnectStep("picker");
      setConnectSearch("");
    }
    setShowConnectModal(true);
  };

  const handleConnectSubmit = (e: Event) => {
    e.preventDefault();
    setIsConnecting(true);

    const target = selectedCatalogProvider();
    setTimeout(() => {
      SovereignGatewayAdapter.connectProvider({
        providerId: target.id === "custom" ? `custom-${Date.now()}` : target.id,
        providerName: customNameInput().trim() || target.name,
        category: target.category,
        endpoint: endpointInput().trim() || target.defaultEndpoint,
        apiKey: apiKeyInput().trim(),
        modelIdentifier: customModelInput().trim(),
      });

      setIsConnecting(false);
      setShowConnectModal(false);
      setShowModelModal(false);
    }, 300);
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
              onClick={() => setShowModelModal(true)}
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
                <div class="sv-clean-menu" style={{ right: "0", width: "110px", bottom: "34px" }}>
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

      {/* 4. Modern, Intelligent & Unified Model Selector Modal */}
      <Show when={showModelModal()}>
        <div
          class="sv-modal-backdrop"
          onClick={() => setShowModelModal(false)}
        >
          <div
            class="sv-model-palette"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Search Bar with Direct Action Icons */}
            <div class="sv-palette-search-header">
              <SovereignIcon name="search" size={15} color="#7d8590" />
              <input
                type="text"
                class="sv-palette-search-input"
                placeholder="Search models, providers or capabilities..."
                value={modelSearch()}
                onInput={(e) => setModelSearch(e.currentTarget.value)}
                autofocus
              />
              <div class="sv-palette-header-actions">
                <button
                  type="button"
                  class="sv-palette-action-btn"
                  title="Connect Provider"
                  onClick={() => {
                    setShowModelModal(false);
                    openConnectProvider();
                  }}
                >
                  <SovereignIcon name="plus" size={14} />
                  <span>Connect</span>
                </button>
                <button
                  type="button"
                  class="sv-palette-icon-btn"
                  title="Manage Models"
                  onClick={() => {
                    setShowModelModal(false);
                    setShowManageModal(true);
                  }}
                >
                  <SovereignIcon name="sliders" size={14} />
                </button>
              </div>
            </div>

            {/* Intelligent Active Model & Inline Effort Bar */}
            <div class="sv-model-active-bar">
              <div class="sv-active-model-info">
                <span class="sv-active-status-dot" />
                <span class="sv-active-model-name">{currentModelSpec().name}</span>
                <span class="sv-active-provider-label">{currentModelSpec().providerName}</span>
              </div>
              <div class="sv-effort-segment-pill">
                <span class="sv-effort-segment-label">Effort</span>
                <For each={effortLevels}>
                  {(lvl) => (
                    <button
                      type="button"
                      class={`sv-effort-tab ${selectedEffort() === lvl ? "sv-active" : ""}`}
                      onClick={() => selectEffort(lvl)}
                    >
                      {lvl}
                    </button>
                  )}
                </For>
              </div>
            </div>

            {/* Clean Model List */}
            <div class="sv-palette-body">
              {/* Recent Models */}
              <Show when={filteredRecent().length > 0}>
                <div class="sv-palette-section">
                  <div class="sv-palette-section-title">RECENT</div>
                  <div class="sv-palette-list">
                    <For each={filteredRecent()}>
                      {(item) => {
                        const isCurrent = () => selectedModelId() === item.id;
                        return (
                          <div
                            class={`sv-palette-row ${isCurrent() ? "sv-active" : ""}`}
                            onClick={() => selectModel(item)}
                          >
                            <div class="sv-row-check-slot">
                              <Show when={isCurrent()}>
                                <SovereignIcon name="check" size={13} color="#f1f3f7" />
                              </Show>
                            </div>
                            <div class="sv-row-main-wrap">
                              <span class="sv-row-model-name">{item.name}</span>
                              <span class="sv-row-provider-tag">{item.providerName}</span>
                            </div>
                            <div class="sv-row-meta-wrap">
                              <span class="sv-row-context-chip">{item.context.split(" ")[0]}</span>
                              <Show when={item.supportsReasoning}>
                                <span class="sv-row-feature-chip">Reasoning</span>
                              </Show>
                            </div>
                          </div>
                        );
                      }}
                    </For>
                  </div>
                </div>
              </Show>

              {/* Provider Groups */}
              <For each={filteredProviders()}>
                {(group) => (
                  <div class="sv-palette-section">
                    <div class="sv-palette-section-title">{group.providerName}</div>
                    <div class="sv-palette-list">
                      <For each={group.models}>
                        {(item) => {
                          const isCurrent = () => selectedModelId() === item.id;
                          return (
                            <div
                              class={`sv-palette-row ${isCurrent() ? "sv-active" : ""}`}
                              onClick={() => selectModel(item)}
                            >
                              <div class="sv-row-check-slot">
                                <Show when={isCurrent()}>
                                  <SovereignIcon name="check" size={13} color="#f1f3f7" />
                                </Show>
                              </div>
                              <div class="sv-row-main-wrap">
                                <span class="sv-row-model-name">{item.name}</span>
                              </div>
                              <div class="sv-row-meta-wrap">
                                <span class="sv-row-context-chip">{item.context.split(" ")[0]}</span>
                                <Show when={item.supportsReasoning}>
                                  <span class="sv-row-feature-chip">Reasoning</span>
                                </Show>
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

            {/* Bottom Keyboard Hint Bar */}
            <div class="sv-palette-footer">
              <span>Press Enter to select</span>
              <span>Esc to dismiss</span>
            </div>
          </div>
        </div>
      </Show>

      {/* 5. Minimalist, Professional Connect Provider Modal */}
      <Show when={showConnectModal()}>
        <div
          class="sv-modal-backdrop"
          onClick={() => setShowConnectModal(false)}
        >
          <div
            class="sv-connect-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Step 1: Provider Picker */}
            <Show when={connectStep() === "picker"}>
              <div class="sv-connect-header">
                <span class="sv-connect-title">Connect Model Provider</span>
                <button
                  type="button"
                  class="sv-close-x-btn"
                  onClick={() => setShowConnectModal(false)}
                >
                  ✕
                </button>
              </div>

              <div class="sv-connect-search-wrap">
                <SovereignIcon name="search" size={14} color="#7d8590" />
                <input
                  type="text"
                  class="sv-connect-search-input"
                  placeholder="Filter providers..."
                  value={connectSearch()}
                  onInput={(e) => setConnectSearch(e.currentTarget.value)}
                  autofocus
                />
              </div>

              <div class="sv-connect-body">
                <div class="sv-provider-flat-list">
                  <For each={filteredCatalog()}>
                    {(item) => (
                      <div
                        class="sv-provider-flat-row"
                        onClick={() => openConnectProvider(item)}
                      >
                        <span class="sv-provider-row-name">{item.name}</span>
                        <div class="sv-provider-row-right">
                          <span class="sv-provider-row-type">{item.type}</span>
                          <SovereignIcon name="chevron-right" size={13} color="#6e7681" />
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            {/* Step 2: Configuration Step */}
            <Show when={connectStep() === "configure"}>
              <div class="sv-connect-header">
                <div class="sv-connect-header-left">
                  <button
                    type="button"
                    class="sv-back-link"
                    onClick={() => setConnectStep("picker")}
                  >
                    <SovereignIcon name="chevron-down" size={12} style={{ transform: "rotate(90deg)" }} />
                    <span>Back</span>
                  </button>
                  <span class="sv-connect-title">Connect {selectedCatalogProvider().name}</span>
                </div>
                <button
                  type="button"
                  class="sv-close-x-btn"
                  onClick={() => setShowConnectModal(false)}
                >
                  ✕
                </button>
              </div>

              <form class="sv-connect-form-clean" onSubmit={handleConnectSubmit}>
                {/* Local Engine URL */}
                <Show when={selectedCatalogProvider().isLocal}>
                  <div class="sv-field-block">
                    <label class="sv-field-label">Endpoint URL</label>
                    <input
                      type="text"
                      class="sv-field-input"
                      value={endpointInput()}
                      onInput={(e) => setEndpointInput(e.currentTarget.value)}
                      placeholder="http://localhost:11434"
                      required
                    />
                  </div>

                  <div class="sv-field-block">
                    <label class="sv-field-label">Model Identifier (Optional)</label>
                    <input
                      type="text"
                      class="sv-field-input"
                      value={customModelInput()}
                      onInput={(e) => setCustomModelInput(e.currentTarget.value)}
                      placeholder="e.g. llama3.3:70b (leave blank to discover all)"
                    />
                  </div>
                </Show>

                {/* Cloud / Aggregator API Key */}
                <Show when={!selectedCatalogProvider().isLocal && selectedCatalogProvider().category !== "custom"}>
                  <div class="sv-field-block">
                    <label class="sv-field-label">API Key / Token</label>
                    <input
                      type="password"
                      class="sv-field-input"
                      value={apiKeyInput()}
                      onInput={(e) => setApiKeyInput(e.currentTarget.value)}
                      placeholder={selectedCatalogProvider().placeholderKey || "Enter secret API key"}
                      required
                    />
                  </div>
                </Show>

                {/* Custom Endpoint */}
                <Show when={selectedCatalogProvider().category === "custom"}>
                  <div class="sv-field-block">
                    <label class="sv-field-label">Provider Name</label>
                    <input
                      type="text"
                      class="sv-field-input"
                      value={customNameInput()}
                      onInput={(e) => setCustomNameInput(e.currentTarget.value)}
                      placeholder="Custom Provider"
                      required
                    />
                  </div>

                  <div class="sv-field-block">
                    <label class="sv-field-label">Base URL / Endpoint</label>
                    <input
                      type="text"
                      class="sv-field-input"
                      value={endpointInput()}
                      onInput={(e) => setEndpointInput(e.currentTarget.value)}
                      placeholder="https://api.internal/v1"
                      required
                    />
                  </div>

                  <div class="sv-field-block">
                    <label class="sv-field-label">API Key (Optional)</label>
                    <input
                      type="password"
                      class="sv-field-input"
                      value={apiKeyInput()}
                      onInput={(e) => setApiKeyInput(e.currentTarget.value)}
                      placeholder="Optional secret token"
                    />
                  </div>
                </Show>

                <div class="sv-connect-form-actions">
                  <button
                    type="button"
                    class="sv-btn-ghost-cancel"
                    onClick={() => setConnectStep("picker")}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    class="sv-btn-solid-submit"
                    disabled={isConnecting()}
                  >
                    {isConnecting() ? "Connecting..." : "Connect"}
                  </button>
                </div>
              </form>
            </Show>
          </div>
        </div>
      </Show>

      {/* 6. Ultra-Clean Manage Models Modal (Zero Cards, Monochrome Micro-Toggles) */}
      <Show when={showManageModal()}>
        <div
          class="sv-modal-backdrop"
          onClick={() => setShowManageModal(false)}
        >
          <div
            class="sv-manage-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div class="sv-manage-header-row">
              <span class="sv-manage-title">Models & Providers</span>
              <div class="sv-manage-actions">
                <button
                  type="button"
                  class="sv-btn-add-provider"
                  onClick={() => {
                    setShowManageModal(false);
                    openConnectProvider();
                  }}
                >
                  <SovereignIcon name="plus" size={13} />
                  <span>Connect Provider</span>
                </button>
                <button
                  type="button"
                  class="sv-close-x-btn"
                  onClick={() => setShowManageModal(false)}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Search Input */}
            <div class="sv-manage-search-row">
              <SovereignIcon name="search" size={14} color="#7d8590" />
              <input
                type="text"
                class="sv-manage-search-input"
                placeholder="Search models..."
                value={manageSearch()}
                onInput={(e) => setManageSearch(e.currentTarget.value)}
                autofocus
              />
            </div>

            {/* Flat Table List */}
            <div class="sv-manage-scroll-body">
              <For each={filteredManageProviders()}>
                {(group) => (
                  <div class="sv-manage-group-block">
                    <div class="sv-manage-group-header">
                      <span class="sv-manage-group-name">{group.providerName}</span>
                      <span class="sv-manage-group-count">{group.models.length}</span>
                    </div>

                    <div class="sv-manage-rows-list">
                      <For each={group.models}>
                        {(m) => {
                          const isVis = () => SovereignGatewayAdapter.isModelVisible(m.id);
                          return (
                            <div
                              class="sv-manage-row"
                              onClick={() => SovereignGatewayAdapter.toggleModelVisibility(m.id)}
                            >
                              <span class="sv-manage-row-title">{m.name}</span>
                              <div onClick={(e) => e.stopPropagation()}>
                                <label class="sv-micro-toggle">
                                  <input
                                    type="checkbox"
                                    checked={isVis()}
                                    onChange={() => SovereignGatewayAdapter.toggleModelVisibility(m.id)}
                                  />
                                  <span class="sv-micro-slider" />
                                </label>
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

            {/* Footer */}
            <div class="sv-manage-footer">
              <button
                type="button"
                class="sv-btn-solid-submit"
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
