import type { JSX } from "solid-js";
import { createSignal, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";

export interface SovereignComposerProps {
  onSend?: (message: string) => void;
  disabled?: boolean;
}

export type ReasoningEffort = "Off" | "Low" | "Med" | "High";

export interface ModelOption {
  id: string;
  name: string;
  badge: string;
}

export function SovereignComposer(props: SovereignComposerProps): JSX.Element {
  const [text, setText] = createSignal("");
  const [selectedModel, setSelectedModel] = createSignal<ModelOption>({
    id: "gemini-2.5-pro",
    name: "Gemini 2.5 Pro",
    badge: "2M Context",
  });
  const [effort, setEffort] = createSignal<ReasoningEffort>("High");
  const [showDropdown, setShowDropdown] = createSignal(false);

  const models: ModelOption[] = [
    { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", badge: "2M Context" },
    { id: "claude-3.7-sonnet", name: "Claude 3.7 Sonnet", badge: "Hybrid Reasoning" },
    { id: "gpt-4o", name: "GPT-4o", badge: "Multimodal" },
  ];

  const effortSteps: ReasoningEffort[] = ["Off", "Low", "Med", "High"];

  const effortHints: Record<ReasoningEffort, string> = {
    Off: "Fast generation without explicit reasoning chain.",
    Low: "Lightweight thinking pass for quick code edits.",
    Med: "Balanced multi-step analysis for complex queries.",
    High: "Deep cognitive passes with recursive tool verification.",
  };

  const handleSend = () => {
    const val = text().trim();
    if (!val || props.disabled) return;
    props.onSend?.(val);
    setText("");
    setShowDropdown(false);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const toggleDropdown = () => {
    setShowDropdown((prev) => !prev);
  };

  return (
    <div class="sv-composer-outer">
      <div class="sv-composer-unified-bar">
        {/* Plus / Attach */}
        <button
          type="button"
          class="sv-composer-attach-btn"
          title="Attach File or Context"
        >
          <SovereignIcon name="plus" size={16} />
        </button>

        {/* Typing Input */}
        <input
          type="text"
          value={text()}
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={handleKeyDown}
          disabled={props.disabled}
          placeholder="Message Zavorth..."
          class="sv-composer-inline-input"
        />

        {/* Right Actions: Model pill with dropdown, mic, send */}
        <div class="sv-composer-right-actions">
          {/* Model trigger pill */}
          <button
            type="button"
            class="sv-composer-model-pill"
            onClick={toggleDropdown}
            title="Configure Model & Reasoning Engine"
          >
            <span class="sv-model-status-dot" />
            <span>{selectedModel().name}</span>
            <span class="sv-model-effort-tag">{effort()}</span>
            <SovereignIcon name={showDropdown() ? "chevron-up" : "chevron-down"} size={11} />
          </button>

          {/* Model & Reasoning Effort Dropdown Popover */}
          <Show when={showDropdown()}>
            <div class="sv-model-dropdown-popover">
              {/* Card 1: AI Model */}
              <div>
                <div class="sv-dropdown-section-title">
                  <span>AI Engine</span>
                  <span style={{ "font-size": "9.5px", color: "#71717a", "text-transform": "none", "font-weight": "400" }}>3 available</span>
                </div>
                <div style={{ display: "flex", "flex-direction": "column", gap: "2px" }}>
                  {models.map((m) => {
                    const isSelected = selectedModel().id === m.id;
                    return (
                      <div
                        class={`sv-dropdown-item ${isSelected ? "sv-active" : ""}`}
                        onClick={() => {
                          setSelectedModel(m);
                        }}
                      >
                        <div style={{ display: "flex", "align-items": "center", gap: "8px" }}>
                          <span>{m.name}</span>
                          <span class="sv-model-badge">{m.badge}</span>
                        </div>
                        {isSelected && <SovereignIcon name="check" size={13} color="#10b981" />}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Card 2: Separated Reasoning Effort */}
              <div style={{ "border-top": "1px solid rgba(255, 255, 255, 0.06)", "padding-top": "9px" }}>
                <div class="sv-dropdown-section-title">
                  <span>Reasoning Effort</span>
                  <span style={{ "font-size": "10px", color: effort() === "Off" ? "#71717a" : "#10b981", "font-family": "ui-monospace, monospace" }}>
                    {effort() === "High" ? "64k tokens" : effort() === "Med" ? "32k tokens" : effort() === "Low" ? "16k tokens" : "Disabled"}
                  </span>
                </div>
                <div class="sv-effort-row">
                  {effortSteps.map((step) => (
                    <div
                      class={`sv-effort-step ${effort() === step ? "sv-active" : ""}`}
                      onClick={() => setEffort(step)}
                    >
                      {step}
                    </div>
                  ))}
                </div>
                <p class="sv-effort-hint">{effortHints[effort()]}</p>
              </div>
            </div>
          </Show>

          {/* Microphone */}
          <button
            type="button"
            class="sv-composer-mic-btn"
            title="Dictate / Voice Input"
          >
            <SovereignIcon name="mic" size={16} />
          </button>

          {/* Circular Send Button */}
          <button
            type="button"
            class="sv-composer-send-btn"
            disabled={!text().trim() || props.disabled}
            onClick={handleSend}
            title="Send"
          >
            <SovereignIcon name="send" size={14} color="#0b0d13" />
          </button>
        </div>
      </div>
    </div>
  );
}
