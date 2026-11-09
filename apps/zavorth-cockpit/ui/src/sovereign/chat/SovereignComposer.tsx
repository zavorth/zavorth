import type { JSX } from "solid-js";
import { createSignal } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";

export interface SovereignComposerProps {
  onSend?: (message: string) => void;
  disabled?: boolean;
}

export function SovereignComposer(props: SovereignComposerProps): JSX.Element {
  const [text, setText] = createSignal("");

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

  return (
    <div class="sv-composer-outer">
      <div class="sv-composer-card">
        {/* Upper Region: Smooth, modern writing area */}
        <textarea
          rows={2}
          value={text()}
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={handleKeyDown}
          disabled={props.disabled}
          placeholder="Message Zavorth..."
          class="sv-composer-textarea"
        />

        {/* Lower Region: Refined action controls */}
        <div class="sv-composer-dock">
          <div class="sv-composer-controls-left">
            <button
              type="button"
              class="sv-composer-btn-icon"
              title="Attach File"
            >
              <SovereignIcon name="plus" size={17} />
            </button>
          </div>

          <div class="sv-composer-controls-right">
            {/* Clean Model Chip (no awkward icons next to provider as requested) */}
            <button
              type="button"
              class="sv-composer-model-pill"
              title="Select Model"
            >
              <span>Gemini 2.5 Pro</span>
              <SovereignIcon name="chevron-down" size={11} />
            </button>

            <button
              type="button"
              class="sv-composer-model-pill"
              title="Reasoning Effort"
            >
              <span>Deep Thinking</span>
              <SovereignIcon name="chevron-down" size={11} />
            </button>

            <button
              type="button"
              class="sv-composer-btn-icon"
              title="Dictate / Audio"
            >
              <SovereignIcon name="mic" size={15} />
            </button>

            {/* Clean modern circular send button */}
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
    </div>
  );
}
