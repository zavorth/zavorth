import type { JSX } from "solid-js";
import { createSignal, createMemo, Show, For, createEffect } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignProviderBrandIcon } from "../ui/SovereignProviderBrandIcon.tsx";
import {
  SovereignGatewayAdapter,
  type SovereignModelSpec,
} from "../gateway/SovereignGatewayAdapter.ts";
import { useApplication } from "../../lib/reactive/context.ts";

export interface SovereignComposerProps {
  onSend?: (message: string) => void;
  disabled?: boolean;
}

interface ProviderCatalogItem {
  id: string;
  name: string;
  badge: "API key" | "Local" | "Endpoint";
  group: "Popular" | "Local Engines" | "Custom";
  defaultEndpoint?: string;
  placeholderKey?: string;
  isLocal?: boolean;
}

interface ComposerAttachmentItem {
  id: string;
  name: string;
  kind: "file" | "folder" | "image" | "url";
}

const PROVIDER_ITEMS: ProviderCatalogItem[] = [
  // Popular Cloud & Frontier
  {
    id: "google-ai-studio",
    name: "Google AI Studio",
    badge: "API key",
    group: "Popular",
    placeholderKey: "AIzaSy...",
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    badge: "API key",
    group: "Popular",
    placeholderKey: "sk-ant-api03-...",
  },
  {
    id: "openai",
    name: "OpenAI",
    badge: "API key",
    group: "Popular",
    placeholderKey: "sk-proj-...",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    badge: "API key",
    group: "Popular",
    placeholderKey: "sk-or-v1-...",
  },
  {
    id: "ollama",
    name: "Ollama",
    badge: "Local",
    group: "Popular",
    defaultEndpoint: "http://localhost:11434",
    isLocal: true,
  },
  {
    id: "groq",
    name: "Groq",
    badge: "API key",
    group: "Popular",
    placeholderKey: "gsk_...",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    badge: "API key",
    group: "Popular",
    placeholderKey: "sk-...",
  },

  // Local Engines
  {
    id: "lm-studio",
    name: "LM Studio / vLLM",
    badge: "Local",
    group: "Local Engines",
    defaultEndpoint: "http://localhost:1234/v1",
    isLocal: true,
  },
  {
    id: "zavorth-core",
    name: "Zavorth Sovereign Core",
    badge: "Local",
    group: "Local Engines",
    defaultEndpoint: "local-engine://embedded",
    isLocal: true,
  },

  // Custom
  {
    id: "custom",
    name: "Custom OpenAI-Compatible",
    badge: "Endpoint",
    group: "Custom",
    defaultEndpoint: "https://api.internal/v1",
  },
];

export function SovereignComposer(props: SovereignComposerProps): JSX.Element {
  const [text, setText] = createSignal("");
  const [showAttachMenu, setShowAttachMenu] = createSignal(false);
  const [showEffortMenu, setShowEffortMenu] = createSignal(false);
  const [showModelModal, setShowModelModal] = createSignal(false);
  const [showConnectModal, setShowConnectModal] = createSignal(false);
  const [showManageModal, setShowManageModal] = createSignal(false);
  const [modelSearch, setModelSearch] = createSignal("");
  const [manageSearch, setManageSearch] = createSignal("");
  const [hoveredModelId, setHoveredModelId] = createSignal("");
  const [attachments, setAttachments] = createSignal<ComposerAttachmentItem[]>([]);

  // Wire the composer to the live Gateway client. Models, effort and providers
  // are published by the Gateway; the composer only reflects them.
  createEffect(() => {
    const application = useApplication();
    SovereignGatewayAdapter.setClient(application.gateway.snapshot.client);
  });

  // Hidden file inputs
  let fileInputRef: HTMLInputElement | undefined;
  let folderInputRef: HTMLInputElement | undefined;
  let imageInputRef: HTMLInputElement | undefined;

  // Connect Provider Flow State
  const [connectStep, setConnectStep] = createSignal<"picker" | "configure">("picker");
  const [connectSearch, setConnectSearch] = createSignal("");
  const [selectedCatalogProvider, setSelectedCatalogProvider] = createSignal<ProviderCatalogItem>(
    PROVIDER_ITEMS[0]
  );
  const [endpointInput, setEndpointInput] = createSignal("http://localhost:11434");
  const [apiKeyInput, setApiKeyInput] = createSignal("");
  const [customNameInput, setCustomNameInput] = createSignal("Ollama");
  const [customModelInput, setCustomModelInput] = createSignal("");
  const [isConnecting, setIsConnecting] = createSignal(false);

  const providers = SovereignGatewayAdapter.useProviders();
  const selectedModelId = SovereignGatewayAdapter.useSelectedModelId();
  const selectedEffort = SovereignGatewayAdapter.useSelectedEffort();
  const thinkingEnabled = SovereignGatewayAdapter.useThinkingEnabled();
  const favoriteModelIds = SovereignGatewayAdapter.useFavoriteModelIds();
  const currentModelSpec = SovereignGatewayAdapter.currentModelSpec;

  const effortLevels = ["Minimal", "Low", "Medium", "High", "Extra High", "Max", "Ultra"];

  const shortEffort = createMemo(() => {
    return SovereignGatewayAdapter.shortEffortLabel(selectedEffort(), thinkingEnabled());
  });

  // Global click & esc listener to close menus
  if (typeof window !== "undefined") {
    const handleGlobalClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (!target.closest(".sv-composer-attach-menu") && !target.closest(".sv-composer-ghost-btn")) {
        setShowAttachMenu(false);
      }
      if (!target.closest(".sv-effort-popup") && !target.closest(".sv-effort-trigger-btn")) {
        setShowEffortMenu(false);
      }
    };

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowAttachMenu(false);
        setShowEffortMenu(false);
        setShowModelModal(false);
        setShowConnectModal(false);
        setShowManageModal(false);
      }
    };

    window.addEventListener("click", handleGlobalClick);
    window.addEventListener("keydown", handleGlobalKeyDown);
  }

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
            m.providerName.toLowerCase().includes(q)
          );
        });
        return {
          ...group,
          models: matchingModels,
        };
      })
      .filter((group) => group.models.length > 0);
  });

  // Flat models list for the model picker
  const pickerModels = createMemo(() => {
    const q = modelSearch().trim().toLowerCase();
    const allProviders = providers();
    const flat: SovereignModelSpec[] = [];

    // Prioritize Google AI Studio models if available, then other configured providers
    for (const group of allProviders) {
      for (const m of group.models) {
        if (!SovereignGatewayAdapter.isModelVisible(m.id)) continue;
        if (!q || m.name.toLowerCase().includes(q) || m.providerName.toLowerCase().includes(q)) {
          flat.push(m);
        }
      }
    }
    return flat;
  });

  // Active or hovered model in the model picker
  const activePickerModel = createMemo(() => {
    const hId = hoveredModelId();
    if (hId) {
      const match = SovereignGatewayAdapter.findModelById(hId);
      if (match) return match;
    }
    const curr = SovereignGatewayAdapter.findModelById(selectedModelId());
    return curr || pickerModels()[0];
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
          (m) => matchesGroup || m.name.toLowerCase().includes(q)
        );
        return {
          ...group,
          models: matchingModels,
        };
      })
      .filter((group) => group.models.length > 0);
  });

  // Filter items in Connect Provider picker
  const filteredCatalog = createMemo(() => {
    const q = connectSearch().trim().toLowerCase();
    if (!q) return PROVIDER_ITEMS;
    return PROVIDER_ITEMS.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.badge.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  });

  const catalogGroups = createMemo(() => {
    const items = filteredCatalog();
    const groups: { title: string; items: ProviderCatalogItem[] }[] = [];
    const popular = items.filter((i) => i.group === "Popular");
    const local = items.filter((i) => i.group === "Local Engines");
    const custom = items.filter((i) => i.group === "Custom");

    if (popular.length > 0) groups.push({ title: "Popular", items: popular });
    if (local.length > 0) groups.push({ title: "Local Engines", items: local });
    if (custom.length > 0) groups.push({ title: "Custom", items: custom });
    return groups;
  });

  const handleSend = () => {
    const val = text().trim();
    if (!val || props.disabled) return;
    props.onSend?.(val);
    setText("");
    setAttachments([]);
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

  const openConnectProvider = (option?: ProviderCatalogItem) => {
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
      const category = target.isLocal ? "local" : target.group === "Custom" ? "custom" : "cloud";
      SovereignGatewayAdapter.connectProvider({
        providerId: target.id === "custom" ? `custom-${Date.now()}` : target.id,
        providerName: customNameInput().trim() || target.name,
        category,
        endpoint: endpointInput().trim() || target.defaultEndpoint,
        apiKey: apiKeyInput().trim(),
        modelIdentifier: customModelInput().trim(),
      });

      setIsConnecting(false);
      setShowConnectModal(false);
      setShowModelModal(false);
    }, 300);
  };

  // Attachment Actions
  const handlePickFiles = () => {
    setShowAttachMenu(false);
    fileInputRef?.click();
  };

  const handlePickFolders = () => {
    setShowAttachMenu(false);
    folderInputRef?.click();
  };

  const handlePickImages = () => {
    setShowAttachMenu(false);
    imageInputRef?.click();
  };

  const handleFilesSelected = (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const newItems: ComposerAttachmentItem[] = Array.from(input.files).map((f) => ({
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: f.name,
        kind: f.type.startsWith("image/") ? "image" : "file",
      }));
      setAttachments((prev) => [...prev, ...newItems]);
      input.value = "";
    }
  };

  const handleFolderSelected = (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const firstFile = input.files[0];
      const folderPath = firstFile.webkitRelativePath.split("/")[0] || "project-folder";
      setAttachments((prev) => [
        ...prev,
        {
          id: `att-folder-${Date.now()}`,
          name: folderPath,
          kind: "folder",
        },
      ]);
      input.value = "";
    }
  };

  const handlePasteImage = async () => {
    setShowAttachMenu(false);
    try {
      if (navigator.clipboard) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imageType = item.types.find((t) => t.startsWith("image/"));
          if (imageType) {
            setAttachments((prev) => [
              ...prev,
              { id: `img-${Date.now()}`, name: "Pasted Image.png", kind: "image" },
            ]);
            return;
          }
        }
      }
    } catch {}
    setAttachments((prev) => [
      ...prev,
      { id: `img-${Date.now()}`, name: "Pasted Screenshot.png", kind: "image" },
    ]);
  };

  const handleAddUrl = () => {
    setShowAttachMenu(false);
    const url = window.prompt("Enter URL to attach:");
    if (url && url.trim()) {
      setAttachments((prev) => [
        ...prev,
        { id: `url-${Date.now()}`, name: url.trim(), kind: "url" },
      ]);
    }
  };

  const handlePromptSnippets = () => {
    setShowAttachMenu(false);
    setText((prev) => {
      const snippet = "Review and analyze this codebase architecture, identify critical bottlenecks, and propose clean-room DDD refactoring.";
      return prev ? `${prev}\n\n${snippet}` : snippet;
    });
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  return (
    <div class="sv-composer-wrapper">
      {/* Hidden File System Dialogs */}
      <input
        type="file"
        ref={fileInputRef}
        multiple
        style={{ display: "none" }}
        onChange={handleFilesSelected}
      />
      <input
        type="file"
        ref={folderInputRef}
        // @ts-expect-error webkitdirectory is standard in Chrome/Electron
        webkitdirectory=""
        style={{ display: "none" }}
        onChange={handleFolderSelected}
      />
      <input
        type="file"
        ref={imageInputRef}
        accept="image/*"
        multiple
        style={{ display: "none" }}
        onChange={handleFilesSelected}
      />

      <div class="sv-composer-outer">
        {/* Attachment Chips Bar if items attached */}
        <Show when={attachments().length > 0}>
          <div class="sv-composer-attachments-bar">
            <For each={attachments()}>
              {(att) => (
                <div class="sv-composer-attachment-pill">
                  <SovereignIcon
                    name={
                      att.kind === "image"
                        ? "image"
                        : att.kind === "folder"
                        ? "folder"
                        : att.kind === "url"
                        ? "link"
                        : "file-text"
                    }
                    size={12}
                  />
                  <span>{att.name}</span>
                  <button
                    type="button"
                    class="sv-attachment-remove-btn"
                    onClick={() => removeAttachment(att.id)}
                    title="Remove attachment"
                  >
                    ✕
                  </button>
                </div>
              )}
            </For>
          </div>
        </Show>

        {/* Single-Line Composer Container (42px height) */}
        <div class="sv-single-line-composer">
          {/* 1. Ghost Plus Button & Attach Dropdown Menu */}
          <div style={{ position: "relative" }}>
            <button
              type="button"
              class={`sv-composer-ghost-btn ${showAttachMenu() ? "sv-open" : ""}`}
              title="Add context / files"
              onClick={(e) => {
                e.stopPropagation();
                setShowAttachMenu((p) => !p);
                setShowEffortMenu(false);
              }}
            >
              <SovereignIcon name="plus" size={17} />
            </button>

            {/* Attach menu */}
            <Show when={showAttachMenu()}>
              <div class="sv-composer-attach-menu" onClick={(e) => e.stopPropagation()}>
                <div class="sv-attach-header">ATTACH</div>
                <button type="button" class="sv-attach-item" onClick={handlePickFiles}>
                  <SovereignIcon name="file-text" size={14} color="#8b949e" />
                  <span>Files...</span>
                </button>
                <button type="button" class="sv-attach-item" onClick={handlePickFolders}>
                  <SovereignIcon name="folder" size={14} color="#8b949e" />
                  <span>Folder...</span>
                </button>
                <button type="button" class="sv-attach-item" onClick={handlePickImages}>
                  <SovereignIcon name="image" size={14} color="#8b949e" />
                  <span>Images...</span>
                </button>
                <button type="button" class="sv-attach-item" onClick={handlePasteImage}>
                  <SovereignIcon name="clipboard" size={14} color="#8b949e" />
                  <span>Paste image</span>
                </button>
                <button type="button" class="sv-attach-item" onClick={handleAddUrl}>
                  <SovereignIcon name="link" size={14} color="#8b949e" />
                  <span>URL...</span>
                </button>

                <div class="sv-menu-divider" />

                <button type="button" class="sv-attach-item" onClick={handlePromptSnippets}>
                  <SovereignIcon name="message-square" size={14} color="#8b949e" />
                  <span>Prompt snippets...</span>
                </button>

                <div class="sv-attach-footer-tip">
                  Tip: type <span class="sv-kbd">@</span> to reference files inline.
                </div>
              </div>
            </Show>
          </div>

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
              onClick={(e) => {
                e.stopPropagation();
                setHoveredModelId(selectedModelId());
                setShowModelModal(true);
                setShowEffortMenu(false);
                setShowAttachMenu(false);
              }}
              title="Select AI Model"
            >
              <span>{currentModelSpec().name}</span>
              <SovereignIcon name="chevron-down" size={12} />
            </button>

            {/* Effort selector chip & dropdown */}
            <div style={{ position: "relative" }}>
              <button
                type="button"
                class={`sv-clean-chip-btn sv-effort-trigger-btn ${showEffortMenu() ? "sv-open" : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowEffortMenu((p) => !p);
                  setShowAttachMenu(false);
                }}
                title="Reasoning Effort"
              >
                <span>{shortEffort()}</span>
                <SovereignIcon name="chevron-down" size={12} />
              </button>

              {/* Composer effort popup */}
              <Show when={showEffortMenu()}>
                <div class="sv-effort-popup" onClick={(e) => e.stopPropagation()}>
                  <div class="sv-effort-section-header">OPTIONS</div>
                  <div
                    class="sv-effort-toggle-row"
                    onClick={() => SovereignGatewayAdapter.toggleThinkingEnabled()}
                  >
                    <span>Thinking</span>
                    <div class={`sv-toggle-switch ${thinkingEnabled() ? "sv-checked" : ""}`}>
                      <div class="sv-toggle-knob" />
                    </div>
                  </div>

                  <div class="sv-menu-divider" />

                  <div class="sv-effort-section-header">EFFORT</div>
                  <div class="sv-effort-list">
                    <For each={effortLevels}>
                      {(lvl) => {
                        const isSelected = () => selectedEffort() === lvl && thinkingEnabled();
                        return (
                          <div
                            class={`sv-effort-row ${isSelected() ? "sv-active" : ""}`}
                            onClick={() => selectEffort(lvl)}
                          >
                            <span>{lvl}</span>
                            <Show when={isSelected()}>
                              <SovereignIcon name="check" size={13} color="#f1f3f7" />
                            </Show>
                          </div>
                        );
                      }}
                    </For>
                  </div>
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

      {/* 4. MODEL PICKER WITH ATTACHED SIDE FLYOUT */}
      <Show when={showModelModal()}>
        <div
          class="sv-modal-backdrop"
          onClick={() => setShowModelModal(false)}
        >
          <div
            class="sv-picker"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Attached Side Flyout Card (Options -> Thinking & Effort) */}
            <div class="sv-picker-flyout">
              <div class="sv-effort-section-header">OPTIONS</div>
              <div
                class="sv-effort-toggle-row"
                onClick={() => SovereignGatewayAdapter.toggleThinkingEnabled()}
              >
                <span>Thinking</span>
                <div class={`sv-toggle-switch ${thinkingEnabled() ? "sv-checked" : ""}`}>
                  <div class="sv-toggle-knob" />
                </div>
              </div>

              <div class="sv-menu-divider" />

              <div class="sv-effort-section-header">EFFORT</div>
              <div class="sv-effort-list">
                <For each={effortLevels}>
                  {(lvl) => {
                    const isSelected = () => selectedEffort() === lvl && thinkingEnabled();
                    return (
                      <div
                        class={`sv-effort-row ${isSelected() ? "sv-active" : ""}`}
                        onClick={() => {
                          SovereignGatewayAdapter.setSelectedEffort(lvl);
                        }}
                      >
                        <span>{lvl}</span>
                        <Show when={isSelected()}>
                          <SovereignIcon name="check" size={13} color="#f1f3f7" />
                        </Show>
                      </div>
                    );
                  }}
                </For>
              </div>
            </div>

            {/* Main model card */}
            <div class="sv-picker-card">
              {/* Search Bar */}
              <div class="sv-picker-search">
                <SovereignIcon name="search" size={14} color="#6e7681" />
                <input
                  type="text"
                  placeholder="Search models"
                  value={modelSearch()}
                  onInput={(e) => setModelSearch(e.currentTarget.value)}
                  autofocus
                />
              </div>

              {/* Provider Header */}
              <div class="sv-picker-provider">
                <span class="sv-provider-title">GOOGLE AI STUDIO</span>
                <span class="sv-account-count">1 account</span>
              </div>

              {/* Model Rows */}
              <div class="sv-picker-list">
                <For each={pickerModels()}>
                  {(item) => {
                    const isSelected = () => selectedModelId() === item.id;
                    const isHovered = () => hoveredModelId() === item.id;
                    const isFav = () => SovereignGatewayAdapter.isFavoriteModel(item.id);

                    return (
                      <div
                        class={`sv-picker-row ${isSelected() ? "sv-active" : ""} ${
                          isHovered() ? "sv-hovered" : ""
                        }`}
                        onMouseEnter={() => setHoveredModelId(item.id)}
                        onClick={() => selectModel(item)}
                      >
                        <button
                          type="button"
                          class={`sv-picker-star ${isFav() ? "sv-star-fav" : ""}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            SovereignGatewayAdapter.toggleFavoriteModel(item.id);
                          }}
                          title={isFav() ? "Remove from favorites" : "Add to favorites"}
                        >
                          <SovereignIcon
                            name="star"
                            size={13}
                            color={isFav() ? "#e3b341" : "#6e7681"}
                          />
                        </button>
                        <span class="sv-picker-name">{item.name}</span>
                        <SovereignIcon
                          name="chevron-right"
                          size={12}
                          class="sv-picker-arrow"
                        />
                      </div>
                    );
                  }}
                </For>
              </div>

              {/* Bottom actions */}
              <div class="sv-picker-footer">
                <button
                  type="button"
                  class="sv-picker-footer-btn"
                  onClick={() => {
                    setModelSearch("");
                  }}
                >
                  <SovereignIcon name="refresh" size={12} />
                  <span>Refresh models</span>
                </button>
                <button
                  type="button"
                  class="sv-picker-footer-btn"
                  onClick={() => {
                    setShowModelModal(false);
                    openConnectProvider();
                  }}
                >
                  <SovereignIcon name="plus" size={12} />
                  <span>Add custom model...</span>
                </button>
                <button
                  type="button"
                  class="sv-picker-footer-btn"
                  onClick={() => {
                    setShowModelModal(false);
                    setShowManageModal(true);
                  }}
                >
                  <SovereignIcon name="edit" size={12} />
                  <span>Edit models...</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </Show>

      {/* 5. Minimalist Connect Provider Dialog */}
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
                <div>
                  <h3 class="sv-connect-title">Integrations</h3>
                  <p class="sv-connect-sub">Connect services so Zavorth can use them.</p>
                </div>
                <button
                  type="button"
                  class="sv-close-x-btn"
                  onClick={() => setShowConnectModal(false)}
                >
                  ✕
                </button>
              </div>

              <div class="sv-connect-search-wrap">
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

              <div class="sv-connect-body">
                <For each={catalogGroups()}>
                  {(cat) => (
                    <div class="sv-connect-group-section">
                      <div class="sv-connect-group-label">{cat.title}</div>
                      <div class="sv-connect-group-items">
                        <For each={cat.items}>
                          {(item) => (
                            <div
                              class="sv-provider-flat-row"
                              onClick={() => openConnectProvider(item)}
                            >
                              <div class="sv-provider-row-left">
                                <SovereignProviderBrandIcon id={item.id} size={15} />
                                <span class="sv-provider-row-name">{item.name}</span>
                              </div>
                              <span class="sv-provider-badge-pill">{item.badge}</span>
                            </div>
                          )}
                        </For>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Show>

            {/* Step 2: Configuration Step */}
            <Show when={connectStep() === "configure"}>
              <div class="sv-connect-header">
                <div class="sv-connect-header-left">
                  <button
                    type="button"
                    class="sv-connect-back-btn"
                    onClick={() => setConnectStep("picker")}
                    title="Back to providers"
                  >
                    <SovereignIcon name="arrow-left" size={14} />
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

                {/* Cloud API Key */}
                <Show when={!selectedCatalogProvider().isLocal && selectedCatalogProvider().group !== "Custom"}>
                  <div class="sv-field-block">
                    <label class="sv-field-label">API Key</label>
                    <input
                      type="password"
                      class="sv-field-input"
                      value={apiKeyInput()}
                      onInput={(e) => setApiKeyInput(e.currentTarget.value)}
                      placeholder={selectedCatalogProvider().placeholderKey || "Enter API key"}
                      required
                    />
                  </div>
                </Show>

                {/* Custom Endpoint */}
                <Show when={selectedCatalogProvider().group === "Custom"}>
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
                      placeholder="Optional API key"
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

      {/* 6. Linear-Style Manage Models Modal */}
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
              <div>
                <h3 class="sv-manage-title">Manage Models</h3>
                <p class="sv-manage-sub">Toggle model visibility in your workspace.</p>
              </div>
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
