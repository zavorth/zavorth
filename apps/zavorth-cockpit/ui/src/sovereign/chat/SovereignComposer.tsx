import type { JSX } from "solid-js";
import { createSignal, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";

export interface SovereignComposerProps {
  onSend?: (message: string) => void;
  disabled?: boolean;
}

export type ReasoningEffort = "Off" | "Low" | "Medium" | "High";

export function SovereignComposer(props: SovereignComposerProps): JSX.Element {
  const [text, setText] = createSignal("");
  const [model, setModel] = createSignal("Gemini 2.5 Pro");
  const [effort, setEffort] = createSignal<ReasoningEffort>("High");
  const [showDropdown, setShowDropdown] = createSignal(false);

  const models = [
    "Gemini 2.5 Pro",
    "Claude 3.7 Sonnet",
    "GPT-4o",
  ];

  const effortSteps: ReasoningEffort[] = ["Off", "Low", "Medium", "High"];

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
            title="Select Model & Reasoning Effort"
          >
            <span>{model()}</span>
            <SovereignIcon name="chevron-down" size={11} />
          </button>

          {/* Model & Reasoning Effort Dropdown Popover */}
          <Show when={showDropdown()}>
            <div class="sv-model-dropdown-popover">
              <div class="sv-dropdown-section-title">Model</div>
              <div style={{ display: "flex", "flex-direction": "column", gap: "2px" }}>
                {models.map((m) => (
                  <div
                    class={`sv-dropdown-item ${model() === m ? "sv-active" : ""}`}
                    onClick={() => {
                      setModel(m);
                      setShowDropdown(false);
                    }}
                  >
                    <span>{m}</span>
                    {model() === m && <SovereignIcon name="check" size={13} />}
                  </div>
                ))}
              </div>

              <div style={{ "border-top": "1px solid rgba(255, 255, 255, 0.07)", "padding-top": "10px" }}>
                <div class="sv-dropdown-section-title">Reasoning Effort</div>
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
