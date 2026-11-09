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
    <div class="sv-tool-card">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        class="sv-tool-card-btn"
      >
        <div class="sv-tool-card-left">
          <span class="sv-tool-card-icon">
            <SovereignIcon name="zap" size={13} />
          </span>
          <span class="sv-tool-card-name">{props.tool.toolName}</span>
          <span
            class={`sv-tool-card-status-badge ${
              props.tool.status === "running"
                ? "sv-running"
                : props.tool.status === "failed"
                ? "sv-failed"
                : ""
            }`}
          >
            {props.tool.status}
          </span>
        </div>

        <div class="sv-tool-card-right">
          <Show when={props.tool.durationMs}>
            <span>{props.tool.durationMs}ms</span>
          </Show>
          <SovereignIcon
            name={expanded() ? "chevron-down" : "chevron-right"}
            size={11}
          />
        </div>
      </button>

      <Show when={expanded()}>
        <div class="sv-tool-card-output">
          <Show when={props.tool.args}>
            <div style={{ "margin-bottom": "6px" }}>
              <span style={{ color: "#656d7e", display: "block", "margin-bottom": "2px" }}>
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
              <span style={{ color: "#656d7e", display: "block", "margin-bottom": "2px" }}>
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
