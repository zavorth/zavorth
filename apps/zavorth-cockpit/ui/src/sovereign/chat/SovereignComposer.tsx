import type { JSX } from "solid-js";
import { createSignal, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";

export interface SovereignComposerProps {
  onSend?: (message: string) => void;
  disabled?: boolean;
}

export function SovereignComposer(props: SovereignComposerProps): JSX.Element {
  const [text, setText] = createSignal("");
  const [model, setModel] = createSignal("Gemini 2.5 Pro");
  const [effort, setEffort] = createSignal("High");
  const [showModelMenu, setShowModelMenu] = createSignal(false);
  const [showEffortMenu, setShowEffortMenu] = createSignal(false);

  const models = [
    "Gemini 2.5 Pro",
    "Claude 3.7 Sonnet",
    "GPT-4o",
  ];

  const effortLevels = ["Off", "Low", "Medium", "High"];

  const handleSend = () => {
    const val = text().trim();
    if (!val || props.disabled) return;
    props.onSend?.(val);
    setText("");
    setShowModelMenu(false);
    setShowEffortMenu(false);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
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
            <button
              type="button"
              class="sv-composer-attach-btn"
              title="Attach File"
            >
              <SovereignIcon name="plus" size={15} />
            </button>
          </div>

          <div class="sv-composer-actions-right">
            {/* Clean Model Selector Dropdown */}
            <div style={{ position: "relative" }}>
              <button
                type="button"
                class={`sv-clean-dropdown-trigger ${showModelMenu() ? "sv-open" : ""}`}
                onClick={() => {
                  setShowModelMenu((prev) => !prev);
                  setShowEffortMenu(false);
                }}
                title="Select AI Model"
              >
                <span>{model()}</span>
                <SovereignIcon name="chevron-down" size={11} />
              </button>

              <Show when={showModelMenu()}>
                <div class="sv-clean-menu" style={{ right: "0", width: "170px" }}>
                  {models.map((m) => (
                    <div
                      class={`sv-clean-menu-item ${model() === m ? "sv-active" : ""}`}
                      onClick={() => {
                        setModel(m);
                        setShowModelMenu(false);
                      }}
                    >
                      <span>{m}</span>
                      {model() === m && <SovereignIcon name="check" size={12} />}
                    </div>
                  ))}
                </div>
              </Show>
            </div>

            {/* Clean Reasoning Effort Selector Dropdown */}
            <div style={{ position: "relative" }}>
              <button
                type="button"
                class={`sv-clean-dropdown-trigger ${showEffortMenu() ? "sv-open" : ""}`}
                onClick={() => {
                  setShowEffortMenu((prev) => !prev);
                  setShowModelMenu(false);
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

            {/* Microphone Button */}
            <button
              type="button"
              class="sv-composer-mic-btn"
              title="Voice Input"
            >
              <SovereignIcon name="mic" size={15} />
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
    </div>
  );
}
