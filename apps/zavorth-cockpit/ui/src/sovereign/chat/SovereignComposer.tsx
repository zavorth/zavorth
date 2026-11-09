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
        {/* Upper Region: Clean Writing Surface */}
        <textarea
          rows={2}
          value={text()}
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={handleKeyDown}
          disabled={props.disabled}
          placeholder="Message Zavorth..."
          class="sv-composer-textarea"
        />

        {/* Lower Region: Docked Action Controls (100% OpenClaw layout) */}
        <div class="sv-composer-dock">
          <div class="sv-composer-controls-left">
            <button
              type="button"
              class="sv-composer-round-btn"
              title="Attach File"
            >
              <SovereignIcon name="plus" size={16} />
            </button>

            <button
              type="button"
              class="sv-composer-round-btn"
              title="Safety & Verification Active"
            >
              <SovereignIcon name="shield" size={15} />
            </button>
          </div>

          <div class="sv-composer-controls-right">
            <div style={{ width: "8px", height: "8px", "border-radius": "50%", background: "#4ade80", "box-shadow": "0 0 6px rgba(74,222,128,0.5)" }} title="Engine Ready" />

            <button
              type="button"
              class="sv-composer-pill-select"
              title="Select Model"
            >
              <SovereignIcon name="sparkles" size={13} />
              <span>Gemini 2.5 Pro</span>
              <SovereignIcon name="chevron-down" size={10} />
            </button>

            <button
              type="button"
              class="sv-composer-pill-select"
              title="Reasoning Effort"
            >
              <span>Medium</span>
              <SovereignIcon name="chevron-down" size={10} />
            </button>

            <button
              type="button"
              class="sv-composer-round-btn"
              title="Dictate / Microphone"
            >
              <SovereignIcon name="pulse" size={15} />
            </button>

            <button
              type="button"
              class="sv-composer-send-btn"
              disabled={!text().trim() || props.disabled}
              onClick={handleSend}
              title="Send message"
            >
              <SovereignIcon name="send" size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
