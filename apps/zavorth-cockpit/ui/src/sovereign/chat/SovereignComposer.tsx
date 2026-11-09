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
  category: "local" | "aggregator" | "frontier" | "custom";
  description: string;
  badge?: string;
  defaultEndpoint?: string;
  apiDocsUrl?: string;
  placeholderKey?: string;
  isLocal?: boolean;
}

const PROVIDER_CATALOG: CatalogProviderOption[] = [
  // Local & Open Weights
  {
    id: "ollama",
    name: "Ollama",
    category: "local",
    description: "Run open weights (Llama 3.3, DeepSeek R1, Qwen) locally on your GPU",
    badge: "Local",
    defaultEndpoint: "http://localhost:11434",
    isLocal: true,
  },
  {
    id: "lm-studio",
    name: "LM Studio / vLLM",
    category: "local",
    description: "Connect to any local OpenAI-compatible inference server",
    badge: "Local",
    defaultEndpoint: "http://localhost:1234/v1",
    isLocal: true,
  },
  {
    id: "zavorth-core",
    name: "Zavorth Sovereign Engine",
    category: "local",
    description: "Offline native GGUF engine with zero data leakage",
    badge: "Native",
    defaultEndpoint: "local-engine://embedded",
    isLocal: true,
  },

  // Aggregators & High-Speed
  {
    id: "openrouter",
    name: "OpenRouter",
    category: "aggregator",
    description: "Unified API gateway to 200+ frontier and open models",
    badge: "Aggregator",
    placeholderKey: "sk-or-v1-...",
    apiDocsUrl: "https://openrouter.ai/keys",
  },
  {
    id: "groq",
    name: "Groq",
    category: "aggregator",
    description: "Ultra low-latency LPU inference for open models (300+ tok/s)",
    badge: "Fast LPU",
    placeholderKey: "gsk_...",
    apiDocsUrl: "https://console.groq.com/keys",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    category: "aggregator",
    description: "Official DeepSeek-V3 and DeepSeek-R1 reasoning API",
    badge: "Reasoning",
    placeholderKey: "sk-...",
    apiDocsUrl: "https://platform.deepseek.com/api_keys",
  },
  {
    id: "mistral",
    name: "Mistral AI",
    category: "aggregator",
    description: "Codestral, Mistral Large, and Pixtral frontier models",
    badge: "API",
    placeholderKey: "...",
    apiDocsUrl: "https://console.mistral.ai/api-keys",
  },
  {
    id: "together",
    name: "Together AI",
    category: "aggregator",
    description: "Fast serverless inference for leading open models",
    badge: "Serverless",
    placeholderKey: "...",
    apiDocsUrl: "https://api.together.ai",
  },

  // Frontier Providers
  {
    id: "google-deepmind",
    name: "Google Gemini",
    category: "frontier",
    description: "Gemini 2.5 Pro, Flash, and Thinking models via Google AI Studio",
    badge: "Frontier",
    placeholderKey: "AIzaSy...",
    apiDocsUrl: "https://aistudio.google.com/apikey",
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    category: "frontier",
    description: "Claude 3.7 Sonnet with hybrid reasoning and Haiku",
    badge: "Frontier",
    placeholderKey: "sk-ant-api03-...",
    apiDocsUrl: "https://console.anthropic.com/settings/keys",
  },
  {
    id: "openai",
    name: "OpenAI",
    category: "frontier",
    description: "GPT-4o, o3-mini, and o1 reasoning models",
    badge: "Frontier",
    placeholderKey: "sk-proj-...",
    apiDocsUrl: "https://platform.openai.com/api-keys",
  },

  // Custom
  {
    id: "custom",
    name: "Custom OpenAI-Compatible",
    category: "custom",
    description: "Connect any self-hosted proxy, enterprise cluster, or endpoint",
    badge: "Proxy",
    defaultEndpoint: "https://api.custom.internal/v1",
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

  // Connect Provider Wizard State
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
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  });

  const catalogGroups = createMemo(() => {
    const items = filteredCatalog();
    return [
      {
        title: "Local & Open Weights",
        items: items.filter((i) => i.category === "local"),
      },
      {
        title: "Aggregators & High-Speed",
        items: items.filter((i) => i.category === "aggregator"),
      },
      {
        title: "Frontier Clouds",
        items: items.filter((i) => i.category === "frontier"),
      },
      {
        title: "Custom Endpoints",
        items: items.filter((i) => i.category === "custom"),
      },
    ].filter((g) => g.items.length > 0);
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
      const newModelId = SovereignGatewayAdapter.connectProvider({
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
      setHoveredModelId(newModelId);
    }, 350);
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
                      openConnectProvider();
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

                              {/* Right Variant / Effort indicator ONLY when row is hovered */}
                              <Show when={isHovered()}>
                                <div class="sv-model-row-variant-pill">
                                  <span>{item.variant ?? "Padrão"}</span>
                                  <SovereignIcon name="chevron-right" size={11} color="#8b949e" />
                                </div>
                              </Show>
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

                                {/* Right Variant / Effort indicator ONLY when row is hovered */}
                                <Show when={isHovered()}>
                                  <div class="sv-model-row-variant-pill">
                                    <span>{item.variant ?? "Padrão"}</span>
                                    <SovereignIcon name="chevron-right" size={11} color="#8b949e" />
                                  </div>
                                </Show>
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

            {/* OpenCode Adjacent Flyout Menu (Vertically row-aligned with hovered model) */}
            <Show when={hoveredModelId()}>
              <div
                class="sv-model-flyout"
                style={{ top: `${flyoutTop()}px` }}
              >
                {/* Effort Selection Rows */}
                <For each={effortLevels}>
                  {(lvl) => {
                    const isSelected = () =>
                      (activeHoveredModel().variant === lvl) ||
                      (!activeHoveredModel().variant && lvl === "Padrão") ||
                      (selectedModelId() === activeHoveredModel().id && selectedEffort() === lvl);
                    return (
                      <div
                        class={`sv-flyout-item ${isSelected() ? "sv-active" : ""}`}
                        onClick={() => {
                          SovereignGatewayAdapter.setSelectedEffort(lvl);
                          selectModel(activeHoveredModel());
                        }}
                      >
                        <span>{lvl}</span>
                        <Show when={isSelected()}>
                          <SovereignIcon name="check" size={12} color="#f1f3f7" />
                        </Show>
                      </div>
                    );
                  }}
                </For>

                <div class="sv-flyout-divider" />

                {/* Favorite Action Row with Keyboard Shortcut */}
                <div
                  class="sv-flyout-item"
                  onClick={() => {}}
                >
                  <span>Favorite</span>
                  <span class="sv-flyout-keybind">CTRL F</span>
                </div>

                <div class="sv-flyout-divider" />

                {/* Model Metadata Section */}
                <div class="sv-flyout-meta">
                  <div class="sv-flyout-meta-line" style={{ "font-weight": "550", color: "#c9d1d9" }}>
                    {activeHoveredModel().providerName} ·
                  </div>
                  <div class="sv-flyout-meta-line">
                    {activeHoveredModel().context}
                  </div>
                  <div class="sv-flyout-meta-line" style={{ color: "#8b949e" }}>
                    {activeHoveredModel().capabilities}
                  </div>
                </div>
              </div>
            </Show>
          </div>
        </div>
      </Show>

      {/* 5. Real Connect Provider Dialog (Matching OpenCode 2-Step Architecture) */}
      <Show when={showConnectModal()}>
        <div
          class="sv-modal-backdrop"
          onClick={() => setShowConnectModal(false)}
        >
          <div
            class="sv-connect-modal-box"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Step 1: Provider Catalog / Picker */}
            <Show when={connectStep() === "picker"}>
              <div class="sv-connect-modal-header">
                <div>
                  <h3 class="sv-connect-modal-title">Connect Provider</h3>
                  <p class="sv-connect-modal-sub">
                    Select an AI provider, local inference engine, or custom endpoint.
                  </p>
                </div>
                <button
                  type="button"
                  class="sv-manage-modal-close"
                  onClick={() => setShowConnectModal(false)}
                >
                  ✕
                </button>
              </div>

              <div class="sv-connect-search-bar">
                <SovereignIcon name="search" size={14} color="#6e7681" />
                <input
                  type="text"
                  class="sv-connect-search-input"
                  placeholder="Search providers..."
                  value={connectSearch()}
                  onInput={(e) => setConnectSearch(e.currentTarget.value)}
                  autofocus
                />
              </div>

              <div class="sv-connect-modal-body">
                <For each={catalogGroups()}>
                  {(group) => (
                    <div class="sv-connect-catalog-section">
                      <div class="sv-connect-section-title">{group.title}</div>
                      <div class="sv-connect-catalog-list">
                        <For each={group.items}>
                          {(item) => (
                            <div
                              class="sv-connect-catalog-item"
                              onClick={() => openConnectProvider(item)}
                            >
                              <div class="sv-connect-item-icon">
                                {item.name.slice(0, 2).toUpperCase()}
                              </div>
                              <div class="sv-connect-item-info">
                                <div class="sv-connect-item-header">
                                  <span class="sv-connect-item-name">{item.name}</span>
                                  <Show when={item.badge}>
                                    <span class="sv-connect-item-badge">{item.badge}</span>
                                  </Show>
                                </div>
                                <div class="sv-connect-item-desc">{item.description}</div>
                              </div>
                              <div class="sv-connect-item-arrow">
                                <SovereignIcon name="chevron-right" size={14} color="#6e7681" />
                              </div>
                            </div>
                          )}
                        </For>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Show>

            {/* Step 2: Provider Configuration Step */}
            <Show when={connectStep() === "configure"}>
              <div class="sv-connect-modal-header">
                <div class="sv-connect-header-with-back">
                  <button
                    type="button"
                    class="sv-connect-back-btn"
                    onClick={() => setConnectStep("picker")}
                  >
                    <SovereignIcon name="chevron-down" size={13} style={{ transform: "rotate(90deg)" }} />
                    <span>Back</span>
                  </button>
                  <h3 class="sv-connect-modal-title">Connect {selectedCatalogProvider().name}</h3>
                </div>
                <button
                  type="button"
                  class="sv-manage-modal-close"
                  onClick={() => setShowConnectModal(false)}
                >
                  ✕
                </button>
              </div>

              <form class="sv-connect-form" onSubmit={handleConnectSubmit}>
                {/* Local Engine Specific Configuration */}
                <Show when={selectedCatalogProvider().isLocal}>
                  <div class="sv-form-field">
                    <label class="sv-form-label">Endpoint URL</label>
                    <input
                      type="text"
                      class="sv-form-input"
                      value={endpointInput()}
                      onInput={(e) => setEndpointInput(e.currentTarget.value)}
                      placeholder="http://localhost:11434"
                      required
                    />
                    <span class="sv-form-hint">
                      Ensure your local engine is running. Available models in your local library will be discovered and registered.
                    </span>
                  </div>

                  <div class="sv-form-field">
                    <label class="sv-form-label">Model Identifier (Optional)</label>
                    <input
                      type="text"
                      class="sv-form-input"
                      value={customModelInput()}
                      onInput={(e) => setCustomModelInput(e.currentTarget.value)}
                      placeholder="e.g. llama3.3:70b, deepseek-r1:32b (or leave blank to fetch all)"
                    />
                  </div>
                </Show>

                {/* Cloud / Aggregator Specific Configuration */}
                <Show when={!selectedCatalogProvider().isLocal && selectedCatalogProvider().category !== "custom"}>
                  <div class="sv-form-field">
                    <label class="sv-form-label">API Key / Secret Token</label>
                    <input
                      type="password"
                      class="sv-form-input"
                      value={apiKeyInput()}
                      onInput={(e) => setApiKeyInput(e.currentTarget.value)}
                      placeholder={selectedCatalogProvider().placeholderKey || "Enter API Key"}
                      required
                    />
                    <Show when={selectedCatalogProvider().apiDocsUrl}>
                      <span class="sv-form-hint">
                        Get your API key at{" "}
                        <a
                          href={selectedCatalogProvider().apiDocsUrl}
                          target="_blank"
                          rel="noreferrer"
                          class="sv-form-link"
                        >
                          {selectedCatalogProvider().name} Developer Console
                        </a>
                      </span>
                    </Show>
                  </div>
                </Show>

                {/* Custom Endpoint Specific Configuration */}
                <Show when={selectedCatalogProvider().category === "custom"}>
                  <div class="sv-form-field">
                    <label class="sv-form-label">Provider Display Name</label>
                    <input
                      type="text"
                      class="sv-form-input"
                      value={customNameInput()}
                      onInput={(e) => setCustomNameInput(e.currentTarget.value)}
                      placeholder="e.g. My Private vLLM Cluster"
                      required
                    />
                  </div>

                  <div class="sv-form-field">
                    <label class="sv-form-label">Base URL / Endpoint</label>
                    <input
                      type="text"
                      class="sv-form-input"
                      value={endpointInput()}
                      onInput={(e) => setEndpointInput(e.currentTarget.value)}
                      placeholder="https://api.internal/v1"
                      required
                    />
                  </div>

                  <div class="sv-form-field">
                    <label class="sv-form-label">API Key / Token (Optional)</label>
                    <input
                      type="password"
                      class="sv-form-input"
                      value={apiKeyInput()}
                      onInput={(e) => setApiKeyInput(e.currentTarget.value)}
                      placeholder="Leave blank if unauthenticated"
                    />
                  </div>

                  <div class="sv-form-field">
                    <label class="sv-form-label">Primary Model Identifier</label>
                    <input
                      type="text"
                      class="sv-form-input"
                      value={customModelInput()}
                      onInput={(e) => setCustomModelInput(e.currentTarget.value)}
                      placeholder="e.g. deepseek-r1-q4"
                    />
                  </div>
                </Show>

                <div class="sv-modal-actions">
                  <button
                    type="button"
                    class="sv-modal-btn-cancel"
                    onClick={() => setConnectStep("picker")}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    class="sv-modal-btn-primary"
                    disabled={isConnecting()}
                  >
                    <Show when={isConnecting()} fallback="Connect & Discover Models">
                      Connecting...
                    </Show>
                  </button>
                </div>
              </form>
            </Show>
          </div>
        </div>
      </Show>

      {/* 6. Minimalist Manage Models & Providers Modal (1:1 OpenCode manage.tsx) */}
      <Show when={showManageModal()}>
        <div
          class="sv-modal-backdrop"
          onClick={() => setShowManageModal(false)}
        >
          <div
            class="sv-manage-modal-box"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header: Title, Subtitle, and + Connect Provider Button */}
            <div class="sv-manage-modal-header">
              <div class="sv-manage-header-titles">
                <span class="sv-manage-modal-title">Manage Models & Providers</span>
                <span class="sv-manage-modal-sub">
                  Choose which models are enabled and visible in the composer.
                </span>
              </div>
              <div class="sv-manage-header-actions">
                <button
                  type="button"
                  class="sv-manage-btn-connect"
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
                  class="sv-manage-modal-close"
                  onClick={() => setShowManageModal(false)}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Clean Search Input */}
            <div class="sv-manage-search-bar">
              <SovereignIcon name="search" size={14} color="#6e7681" />
              <input
                type="text"
                class="sv-manage-search-input"
                placeholder="Search models..."
                value={manageSearch()}
                onInput={(e) => setManageSearch(e.currentTarget.value)}
                autofocus
              />
            </div>

            {/* Minimalist Flat List - Zero Heavy Cards */}
            <div class="sv-manage-modal-body">
              <For each={filteredManageProviders()}>
                {(group) => (
                  <div class="sv-manage-flat-section">
                    <div class="sv-manage-section-header">
                      <span class="sv-manage-section-name">{group.providerName}</span>
                      <span class="sv-manage-section-count">{group.models.length} models</span>
                    </div>

                    <div class="sv-manage-section-rows">
                      <For each={group.models}>
                        {(m) => {
                          const isVis = () => SovereignGatewayAdapter.isModelVisible(m.id);
                          return (
                            <div
                              class="sv-manage-model-row"
                              onClick={() => SovereignGatewayAdapter.toggleModelVisibility(m.id)}
                            >
                              <span class="sv-manage-model-title">{m.name}</span>
                              <div onClick={(e) => e.stopPropagation()}>
                                <label class="sv-toggle-switch">
                                  <input
                                    type="checkbox"
                                    checked={isVis()}
                                    onChange={() => SovereignGatewayAdapter.toggleModelVisibility(m.id)}
                                  />
                                  <span class="sv-toggle-slider" />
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

            {/* Minimalist Footer */}
            <div class="sv-modal-actions" style={{ "justify-content": "flex-end" }}>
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
