import type { JSX } from "solid-js";
import { createSignal, For, Show } from "solid-js";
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
    <div class="p-4 bg-gradient-to-t from-[#06090e] via-[#06090e]/95 to-transparent relative z-20 flex flex-col gap-2.5 max-w-4xl mx-auto w-full">
      {/* Quick Prompt Suggestions */}
      <div class="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar select-none">
        <For each={quickPrompts}>
          {(prompt) => (
            <button
              type="button"
              onClick={() => setText(prompt)}
              class="px-3 py-1 rounded-full text-xs text-slate-400 hover:text-emerald-300 bg-white/[0.03] hover:bg-emerald-500/10 border border-white/5 hover:border-emerald-500/30 whitespace-nowrap transition-all duration-200 cursor-pointer"
            >
              ✦ {prompt}
            </button>
          )}
        </For>
      </div>

      {/* Main Glass Composer Bar */}
      <div class="relative rounded-2xl bg-[rgba(15,23,36,0.75)] backdrop-blur-2xl border border-[rgba(255,255,255,0.1)] focus-within:border-emerald-500/40 focus-within:ring-2 focus-within:ring-emerald-500/20 shadow-[0_8px_32px_rgba(0,0,0,0.4)] transition-all duration-200 p-2.5">
        <textarea
          rows={2}
          value={text()}
          onInput={(e) => setText(e.currentTarget.value)}
          onKeyDown={handleKeyDown}
          disabled={props.disabled}
          placeholder="Message Zavorth Sovereign... (Enter to send, Shift+Enter for new line)"
          class="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 outline-none resize-none px-2 py-1 leading-relaxed"
        />

        {/* Toolbar Controls */}
        <div class="flex items-center justify-between pt-2 border-t border-[rgba(255,255,255,0.05)] mt-1">
          {/* Left Actions: Attach, Model Chip */}
          <div class="flex items-center gap-2">
            <button
              type="button"
              title="Attach File"
              class="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            >
              <SovereignIcon name="paperclip" size={16} />
            </button>

            <div class="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] text-xs text-slate-300 border border-white/5">
              <SovereignIcon name="sparkles" size={13} class="text-emerald-400" />
              <span>Sovereign 2.5 Pro</span>
            </div>
          </div>

          {/* Right Action: Send Button */}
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
