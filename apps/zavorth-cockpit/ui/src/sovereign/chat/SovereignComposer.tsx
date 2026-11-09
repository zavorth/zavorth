import type { JSX } from "solid-js";
import { createSignal, For } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignButton } from "../ui/SovereignButton.tsx";

export interface SovereignComposerProps {
  onSend?: (message: string) => void;
  disabled?: boolean;
}

export function SovereignComposer(props: SovereignComposerProps): JSX.Element {
  const [text, setText] = createSignal("");

  const quickPrompts = [
    "Run automated test verification suite",
    "Inspect DDD architecture compliance",
    "Generate sovereign refactor plan",
  ];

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
    <div class="sv-composer-wrapper">
      <div class="sv-quick-prompts-row">
        <For each={quickPrompts}>
          {(prompt) => (
            <button
              type="button"
              onClick={() => setText(prompt)}
              class="sv-quick-chip"
            >
              ✦ {prompt}
            </button>
          )}
        </For>
      </div>

      <div class="sv-composer-box">
        <textarea
          rows={2}
          value={text()}
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={handleKeyDown}
          disabled={props.disabled}
          placeholder="Message Zavorth Sovereign... (Enter to send, Shift+Enter for new line)"
          class="sv-composer-textarea"
        />

        <div class="sv-composer-toolbar">
          <div style={{ display: "flex", "align-items": "center", gap: "8px" }}>
            <button
              type="button"
              title="Attach File"
              style={{
                background: "transparent",
                border: "none",
                color: "#64748b",
                cursor: "pointer",
                padding: "4px",
                display: "flex",
              }}
            >
              <SovereignIcon name="paperclip" size={16} />
            </button>

            <div style={{ display: "flex", "align-items": "center", gap: "6px", padding: "4px 8px", "border-radius": "6px", background: "rgba(255,255,255,0.04)", "font-size": "11px", color: "#94a3b8" }}>
              <SovereignIcon name="sparkles" size={12} color="#34d399" />
              <span>Sovereign 2.5 Pro</span>
            </div>
          </div>

          <SovereignButton
            variant="emerald"
            size="sm"
            icon="send"
            disabled={!text().trim() || props.disabled}
            onClick={handleSend}
          >
            Send
          </SovereignButton>
        </div>
      </div>
    </div>
  );
}
