import type { JSX } from "solid-js";
import { createSignal, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignBadge } from "../ui/SovereignBadge.tsx";

export interface ToolCallExecution {
  id: string;
  toolName: string;
  status: "running" | "completed" | "failed";
  durationMs?: number;
  args?: Record<string, unknown> | string;
  output?: string;
}

export interface SovereignToolPillProps {
  tool: ToolCallExecution;
}

export function SovereignToolPill(props: SovereignToolPillProps): JSX.Element {
  const [expanded, setExpanded] = createSignal(false);

  const statusBadge = () => {
    switch (props.tool.status) {
      case "running":
        return <SovereignBadge tone="teal" pulse={true}>Running</SovereignBadge>;
      case "completed":
        return <SovereignBadge tone="emerald">Success</SovereignBadge>;
      case "failed":
        return <SovereignBadge tone="rose">Error</SovereignBadge>;
    }
  };

  return (
    <div class="my-2 rounded-xl bg-[rgba(15,23,36,0.65)] border border-[rgba(255,255,255,0.08)] overflow-hidden transition-all duration-200">
      {/* Pill Header Bar */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        class="w-full px-3.5 py-2 flex items-center justify-between text-left hover:bg-white/[0.03] transition-colors cursor-pointer select-none"
      >
        <div class="flex items-center gap-2.5">
          <div class="text-emerald-400">
            <SovereignIcon name="zap" size={15} />
          </div>
          <span class="text-xs font-mono font-medium text-slate-200">
            {props.tool.toolName}
          </span>
          <Show when={props.tool.durationMs}>
            <span class="text-[10px] text-slate-400 font-mono">
              {props.tool.durationMs}ms
            </span>
          </Show>
        </div>

        <div class="flex items-center gap-2">
          {statusBadge()}
          <SovereignIcon
            name={expanded() ? "chevron-down" : "chevron-right"}
            size={14}
            class="text-slate-400"
          />
        </div>
      </button>

      {/* Expandable Details Drawer */}
      <Show when={expanded()}>
        <div class="p-3 bg-[rgba(9,14,23,0.7)] border-t border-[rgba(255,255,255,0.06)] text-xs font-mono space-y-2">
          <Show when={props.tool.args}>
            <div>
              <span class="text-[10px] uppercase tracking-wider text-slate-500 font-sans block mb-1">
                Arguments:
              </span>
              <pre class="p-2 rounded-lg bg-black/40 text-emerald-300 overflow-x-auto text-[11px]">
                {typeof props.tool.args === "string"
                  ? props.tool.args
                  : JSON.stringify(props.tool.args, null, 2)}
              </pre>
            </div>
          </Show>

          <Show when={props.tool.output}>
            <div>
              <span class="text-[10px] uppercase tracking-wider text-slate-500 font-sans block mb-1">
                Output:
              </span>
              <pre class="p-2 rounded-lg bg-black/40 text-slate-300 overflow-x-auto text-[11px] max-h-48">
                {props.tool.output}
              </pre>
            </div>
          </Show>
        </div>
      </Show>
    </div>
  );
}
