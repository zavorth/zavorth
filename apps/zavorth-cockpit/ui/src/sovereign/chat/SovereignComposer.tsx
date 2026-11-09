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
    <div class="sv-composer-anchor">
      <div class="sv-composer-box">
        <textarea
          rows={2}
          value={text()}
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={handleKeyDown}
          disabled={props.disabled}
          placeholder="Message Zavorth... (Enter to send, Shift+Enter for new line)"
          class="sv-composer-textarea"
        />

        <div class="sv-composer-toolbar">
          <div class="sv-composer-actions-left">
            <button
              type="button"
              class="sv-icon-btn"
              title="Attach File"
            >
              <SovereignIcon name="paperclip" size={15} />
            </button>

            <div class="sv-composer-model-tag">
              <SovereignIcon name="sparkles" size={12} />
              <span>Gemini 2.5 Pro</span>
            </div>
          </div>

          <button
            type="button"
            class="sv-send-btn"
            disabled={!text().trim() || props.disabled}
            onClick={handleSend}
            title="Send message"
          >
            <SovereignIcon name="send" size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
