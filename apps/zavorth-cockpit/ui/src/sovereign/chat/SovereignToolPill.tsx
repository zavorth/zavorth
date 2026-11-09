import type { JSX } from "solid-js";
import { createSignal, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";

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

  return (
    <div class="sv-tool-pill-card">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        class="sv-tool-pill-header"
      >
        <div class="sv-tool-pill-left">
          <SovereignIcon name="zap" size={13} />
          <span class="sv-tool-pill-name">{props.tool.toolName}</span>
          <span class="sv-tool-status-tag">{props.tool.status}</span>
        </div>

        <div class="sv-tool-pill-right">
          <Show when={props.tool.durationMs}>
            <span>{props.tool.durationMs}ms</span>
          </Show>
          <SovereignIcon
            name={expanded() ? "chevron-down" : "chevron-right"}
            size={12}
          />
        </div>
      </button>

      <Show when={expanded()}>
        <div class="sv-tool-pill-body">
          <Show when={props.tool.args}>
            <div style={{ "margin-bottom": "6px" }}>
              <span style={{ color: "var(--zv-text-tertiary)", display: "block", "margin-bottom": "2px" }}>
                Arguments:
              </span>
              <div>
                {typeof props.tool.args === "string"
                  ? props.tool.args
                  : JSON.stringify(props.tool.args, null, 2)}
              </div>
            </div>
          </Show>

          <Show when={props.tool.output}>
            <div>
              <span style={{ color: "var(--zv-text-tertiary)", display: "block", "margin-bottom": "2px" }}>
                Output:
              </span>
              <div>{props.tool.output}</div>
            </div>
          </Show>
        </div>
      </Show>
    </div>
  );
}
