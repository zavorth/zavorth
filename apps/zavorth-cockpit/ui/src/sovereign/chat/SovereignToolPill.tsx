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
    <div class="sv-tool-pill">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        class="sv-tool-pill-header"
      >
        <div style={{ display: "flex", "align-items": "center", gap: "8px" }}>
          <SovereignIcon name="zap" size={14} color="#34d399" />
          <span style={{ "font-family": "monospace", "font-weight": "500" }}>
            {props.tool.toolName}
          </span>
          <Show when={props.tool.durationMs}>
            <span style={{ "font-size": "10px", color: "#64748b", "font-family": "monospace" }}>
              {props.tool.durationMs}ms
            </span>
          </Show>
        </div>

        <div style={{ display: "flex", "align-items": "center", gap: "8px" }}>
          {statusBadge()}
          <SovereignIcon
            name={expanded() ? "chevron-down" : "chevron-right"}
            size={12}
            color="#64748b"
          />
        </div>
      </button>

      <Show when={expanded()}>
        <div class="sv-tool-details">
          <Show when={props.tool.args}>
            <div style={{ "margin-bottom": "8px" }}>
              <span style={{ color: "#64748b", "text-transform": "uppercase", "font-size": "10px", display: "block", "margin-bottom": "4px" }}>
                Arguments:
              </span>
              <pre style={{ margin: 0, padding: "8px", "border-radius": "8px", background: "rgba(0,0,0,0.4)", color: "#6ee7b7", "overflow-x": "auto" }}>
                {typeof props.tool.args === "string" ? props.tool.args : JSON.stringify(props.tool.args, null, 2)}
              </pre>
            </div>
          </Show>

          <Show when={props.tool.output}>
            <div>
              <span style={{ color: "#64748b", "text-transform": "uppercase", "font-size": "10px", display: "block", "margin-bottom": "4px" }}>
                Output:
              </span>
              <pre style={{ margin: 0, padding: "8px", "border-radius": "8px", background: "rgba(0,0,0,0.4)", color: "#cbd5e1", "overflow-x": "auto", "max-height": "160px" }}>
                {props.tool.output}
              </pre>
            </div>
          </Show>
        </div>
      </Show>
    </div>
  );
}
