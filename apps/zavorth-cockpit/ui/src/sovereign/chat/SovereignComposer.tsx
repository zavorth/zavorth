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
        {/* Upper Region: Writing Surface */}
        <textarea
          rows={2}
          value={text()}
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={handleKeyDown}
          disabled={props.disabled}
          placeholder="Message Zavorth... (Enter to send, Shift+Enter for new line)"
          class="sv-composer-textarea"
        />

        {/* Lower Region: Docked Action Row */}
        <div class="sv-composer-dock">
          <div class="sv-composer-controls-left">
            <button
              type="button"
              class="sv-composer-attach-btn"
              title="Attach File"
            >
              <SovereignIcon name="paperclip" size={16} />
            </button>

            <button
              type="button"
              class="sv-composer-chip"
              title="Select Model"
            >
              <SovereignIcon name="sparkles" size={13} />
              <span>Gemini 2.5 Pro</span>
              <SovereignIcon name="chevron-down" size={10} />
            </button>

            <button
              type="button"
              class="sv-composer-chip"
              title="Reasoning Effort"
            >
              <SovereignIcon name="zap" size={12} />
              <span>Deep Thinking</span>
            </button>
          </div>

          <div class="sv-composer-controls-right">
            <button
              type="button"
              class="sv-composer-send-btn"
              disabled={!text().trim() || props.disabled}
              onClick={handleSend}
              title="Send message"
            >
              <SovereignIcon name="send" size={15} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
