import type { JSX } from "solid-js";
import { createSignal, Show, For } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";

export interface DiffLineItem {
  num: number;
  type: "add" | "del" | "context";
  code: string;
}

export interface ToolMatchItem {
  file: string;
  line: number;
  snippet: string;
}

export interface ToolCallExecution {
  id: string;
  toolName: string;
  status: "running" | "completed" | "failed";
  durationMs?: number;
  args?: Record<string, unknown> | string;
  output?: string;
  type?: "read" | "create" | "edit" | "execute" | "search" | "web_search" | "delete" | "mcp_tool";
  path?: string;
  shortName?: string;
  command?: string;
  fullCommand?: string;
  exitCode?: number;
  addedLines?: number;
  removedLines?: number;
  diffLines?: DiffLineItem[];
  codeSnippet?: string;
  query?: string;
  sourceDomain?: string;
  summary?: string;
  matches?: ToolMatchItem[];
  language?: string;
  content?: string;
}

export interface SovereignToolPillProps {
  tool: ToolCallExecution;
}

export function SovereignToolPill(props: SovereignToolPillProps): JSX.Element {
  const [expanded, setExpanded] = createSignal(false);
  const [copied, setCopied] = createSignal(false);
  const [reverted, setReverted] = createSignal(false);

  const toolType = () => props.tool.type ?? "mcp_tool";

  const handleCopy = (text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    }
  };

  const handleOpenStudio = (filePath: string, mode: string, content?: string) => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("zavorth:open", {
          detail: {
            filePath,
            language: props.tool.language ?? "typescript",
            mode,
            content: content ?? props.tool.codeSnippet ?? `// File: ${filePath}\n// Loaded in Zavorth Studio`,
          },
        })
      );
    }
  };

  const handleRollback = (filePath: string) => {
    setReverted(true);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("zavorth:rollback", {
          detail: { filePath },
        })
      );
    }
    setTimeout(() => setReverted(false), 1500);
  };

  return (
    <div class="step-node" data-id={props.tool.id}>
      {/* 1. Tool Execution Header Line */}
      <button
        type="button"
        onClick={() => setExpanded((p) => !p)}
        class={`row-trigger ${expanded() ? "active" : ""}`}
      >
        {/* Dynamic Icon based on Tool Type */}
        <span style={{ display: "inline-flex", "align-items": "center", "justify-content": "center", width: "15px", height: "15px" }}>
          <Show when={toolType() === "edit"}>
            <SovereignIcon name="edit" size={13} color="#71717a" />
          </Show>
          <Show when={toolType() === "create"}>
            <SovereignIcon name="file-plus" size={13} color="#71717a" />
          </Show>
          <Show when={toolType() === "read"}>
            <SovereignIcon name="file-text" size={13} color="#71717a" />
          </Show>
          <Show when={toolType() === "execute"}>
            <SovereignIcon name="terminal" size={13} color="#71717a" />
          </Show>
          <Show when={toolType() === "search"}>
            <SovereignIcon name="search" size={13} color="#71717a" />
          </Show>
          <Show when={toolType() === "web_search"}>
            <SovereignIcon name="globe" size={13} color="#71717a" />
          </Show>
          <Show when={toolType() === "mcp_tool"}>
            <SovereignIcon name="zap" size={13} color="#71717a" />
          </Show>
        </span>

        {/* Dynamic Label */}
        <Show when={toolType() === "edit"}>
          <span>
            Editou{" "}
            <span class="mono" style={{ color: "#e4e4e7", "font-size": "12px" }}>
              {props.tool.shortName || props.tool.path}
            </span>
          </span>
          <span class="mono" style={{ "font-size": "11px", "margin-left": "2px" }}>
            <span style={{ color: "#10b981", "font-weight": 500 }}>+{props.tool.addedLines ?? 3}</span>
            <span style={{ color: "#f43f5e", "font-weight": 500, "margin-left": "4px" }}>-{props.tool.removedLines ?? 1}</span>
          </span>
        </Show>

        <Show when={toolType() === "create"}>
          <span>
            Criou{" "}
            <span class="mono" style={{ color: "#e4e4e7", "font-size": "12px" }}>
              {props.tool.shortName || props.tool.path}
            </span>
          </span>
        </Show>

        <Show when={toolType() === "read"}>
          <span>
            Leu{" "}
            <span class="mono" style={{ color: "#e4e4e7", "font-size": "12px" }}>
              {props.tool.shortName || props.tool.path}
            </span>
          </span>
        </Show>

        <Show when={toolType() === "execute"}>
          <span>
            Executou{" "}
            <span class="mono" style={{ color: "#e4e4e7", "font-size": "12px" }}>
              {props.tool.command || props.tool.fullCommand || props.tool.toolName}
            </span>
          </span>
          <Show when={props.tool.exitCode !== undefined && props.tool.exitCode !== 0}>
            <span class="mono" style={{ "font-size": "10.5px", color: "#f43f5e", "margin-left": "4px" }}>
              falhou (exit {props.tool.exitCode})
            </span>
          </Show>
        </Show>

        <Show when={toolType() === "search"}>
          <span>
            Buscou{" "}
            <span class="mono" style={{ color: "#e4e4e7", "font-size": "12px" }}>
              "{props.tool.query}"
            </span>
          </span>
        </Show>

        <Show when={toolType() === "mcp_tool"}>
          <span>
            Executou{" "}
            <span class="mono" style={{ color: "#e4e4e7", "font-size": "12px" }}>
              {props.tool.toolName}
            </span>
          </span>
          <Show when={props.tool.durationMs}>
            <span class="mono" style={{ "font-size": "10.5px", color: "#71717a", "margin-left": "4px" }}>
              {props.tool.durationMs}ms
            </span>
          </Show>
        </Show>

        {/* Chevron */}
        <SovereignIcon name="chevron-right" size={10} class="chevron-icon" />
      </button>

      {/* 2. Collapsible Drawer Content with physical grid easing */}
      <div class={`drawer ${expanded() ? "open" : ""}`}>
        <div class="drawer-content">
          {/* A. Edit Tool: Diff Viewer with added/deleted lines */}
          <Show when={toolType() === "edit"}>
            <div style={{ background: "#0b0b0e", border: "1px solid #16161a", "border-radius": "6px", overflow: "hidden" }} class="copy-group">
              <div style={{ display: "flex", "align-items": "center", "justify-content": "space-between", padding: "4px 10px", "border-bottom": "1px solid #141417", "font-size": "11px", color: "#71717a", "font-family": "ui-monospace, monospace" }}>
                <span class="truncate">{props.tool.path}</span>
                <div style={{ display: "flex", "align-items": "center", gap: "6px" }}>
                  <button
                    type="button"
                    class="copy-btn"
                    onClick={() => handleCopy(props.tool.path || "")}
                    title="Copiar caminho"
                  >
                    <SovereignIcon name={copied() ? "check" : "copy"} size={11} color={copied() ? "#10b981" : "#71717a"} />
                  </button>
                  <button
                    type="button"
                    class="rollback-btn"
                    onClick={() => handleRollback(props.tool.path || "")}
                    title="Reverter arquivo"
                  >
                    <SovereignIcon name="rollback" size={11} />
                    <span style={{ color: reverted() ? "#f43f5e" : "inherit" }}>
                      {reverted() ? "Revertido" : "Reverter"}
                    </span>
                  </button>
                  <button
                    type="button"
                    class="studio-btn"
                    onClick={() => handleOpenStudio(props.tool.path || "", "edit")}
                    title="Abrir no Zavorth Studio"
                  >
                    Studio
                  </button>
                </div>
              </div>

              {/* Diffs */}
              <div style={{ "font-family": "ui-monospace, monospace", "font-size": "11.5px", "line-height": 1.65, padding: "4px 0", "overflow-x": "auto" }}>
                <Show
                  when={props.tool.diffLines && props.tool.diffLines.length > 0}
                  fallback={
                    <>
                      <div class="flex px-2.5 diff-line-del">
                        <span style={{ width: "24px", "text-align": "right", "padding-right": "8px", color: "#52525b", "font-size": "10px", "user-select": "none" }}>87</span>
                        <span style={{ width: "12px", "font-weight": 600, color: "var(--diff-del-sign)", "user-select": "none" }}>-</span>
                        <span style={{ "white-space": "pre" }}>  <span class="tok-kw">if</span> (ev.code !== <span class="tok-num">1000</span>) <span class="tok-kw">this</span>.reconnect();</span>
                      </div>
                      <div class="flex px-2.5 diff-line-add">
                        <span style={{ width: "24px", "text-align": "right", "padding-right": "8px", color: "#52525b", "font-size": "10px", "user-select": "none" }}>87</span>
                        <span style={{ width: "12px", "font-weight": 600, color: "var(--diff-add-sign)", "user-select": "none" }}>+</span>
                        <span style={{ "white-space": "pre" }}>  <span class="tok-kw">if</span> (ev.code === <span class="tok-num">4001</span>) <span class="tok-kw">await this</span>.auth.<span class="tok-fn">refreshToken</span>();</span>
                      </div>
                      <div class="flex px-2.5 diff-line-add">
                        <span style={{ width: "24px", "text-align": "right", "padding-right": "8px", color: "#52525b", "font-size": "10px", "user-select": "none" }}>88</span>
                        <span style={{ width: "12px", "font-weight": 600, color: "var(--diff-add-sign)", "user-select": "none" }}>+</span>
                        <span style={{ "white-space": "pre" }}>  <span class="tok-kw">this</span>.<span class="tok-fn">scheduleReconnect</span>(backoff(<span class="tok-kw">this</span>.retries));</span>
                      </div>
                    </>
                  }
                >
                  <For each={props.tool.diffLines}>
                    {(line) => (
                      <div class={`flex px-2.5 ${line.type === "del" ? "diff-line-del" : line.type === "add" ? "diff-line-add" : ""}`} style={{ color: line.type === "context" ? "#a1a1aa" : undefined }}>
                        <span style={{ width: "24px", "text-align": "right", "padding-right": "8px", color: "#52525b", "font-size": "10px", "user-select": "none" }}>{line.num}</span>
                        <span style={{ width: "12px", "font-weight": 600, color: line.type === "del" ? "var(--diff-del-sign)" : line.type === "add" ? "var(--diff-add-sign)" : "#52525b", "user-select": "none" }}>
                          {line.type === "del" ? "-" : line.type === "add" ? "+" : " "}
                        </span>
                        <span style={{ "white-space": "pre" }}>{line.code}</span>
                      </div>
                    )}
                  </For>
                </Show>
              </div>
            </div>
          </Show>

          {/* B. Create Tool: File preview with Studio button */}
          <Show when={toolType() === "create"}>
            <div style={{ background: "#0b0b0e", border: "1px solid #16161a", "border-radius": "6px", overflow: "hidden" }}>
              <div style={{ display: "flex", "align-items": "center", "justify-content": "space-between", padding: "4px 10px", "border-bottom": "1px solid #141417", "font-size": "11px", color: "#71717a", "font-family": "ui-monospace, monospace" }}>
                <span class="truncate">{props.tool.path}</span>
                <div style={{ display: "flex", "align-items": "center", gap: "6px" }}>
                  <button
                    type="button"
                    class="copy-btn"
                    onClick={() => handleCopy(props.tool.path || "")}
                    title="Copiar caminho"
                  >
                    <SovereignIcon name={copied() ? "check" : "copy"} size={11} color={copied() ? "#10b981" : "#71717a"} />
                  </button>
                  <button
                    type="button"
                    class="studio-btn"
                    onClick={() => handleOpenStudio(props.tool.path || "", "create", props.tool.content)}
                    title="Abrir no Zavorth Studio"
                  >
                    Studio
                  </button>
                </div>
              </div>
              <div style={{ "font-family": "ui-monospace, monospace", "font-size": "11.5px", "line-height": 1.6, padding: "6px 10px", color: "#a1a1aa", "overflow-x": "auto" }}>
                <div><span style={{ width: "20px", display: "inline-block", color: "#52525b", "font-size": "10px", "user-select": "none" }}>1</span><span class="tok-kw">export function</span> <span class="tok-fn">backoff</span>(attempt: <span class="tok-type">number</span>): <span class="tok-type">number</span> &#123;</div>
                <div><span style={{ width: "20px", display: "inline-block", color: "#52525b", "font-size": "10px", "user-select": "none" }}>2</span>  <span class="tok-kw">const</span> base = Math.min(<span class="tok-num">1000</span> * Math.pow(<span class="tok-num">2</span>, attempt), <span class="tok-num">30000</span>);</div>
                <div><span style={{ width: "20px", display: "inline-block", color: "#52525b", "font-size": "10px", "user-select": "none" }}>3</span>  <span class="tok-kw">return</span> base + Math.floor(Math.random() * <span class="tok-num">500</span>);</div>
                <div><span style={{ width: "20px", display: "inline-block", color: "#52525b", "font-size": "10px", "user-select": "none" }}>4</span>&#125;</div>
              </div>
            </div>
          </Show>

          {/* C. Read Tool: Snippet with Studio button */}
          <Show when={toolType() === "read"}>
            <div style={{ background: "#0b0b0e", border: "1px solid #16161a", "border-radius": "6px", overflow: "hidden" }}>
              <div style={{ display: "flex", "align-items": "center", "justify-content": "space-between", padding: "4px 10px", "border-bottom": "1px solid #141417", "font-size": "11px", color: "#71717a", "font-family": "ui-monospace, monospace" }}>
                <span class="truncate">{props.tool.path}</span>
                <div style={{ display: "flex", "align-items": "center", gap: "6px" }}>
                  <button
                    type="button"
                    class="copy-btn"
                    onClick={() => handleCopy(props.tool.path || "")}
                    title="Copiar"
                  >
                    <SovereignIcon name={copied() ? "check" : "copy"} size={11} color={copied() ? "#10b981" : "#71717a"} />
                  </button>
                  <button
                    type="button"
                    class="studio-btn"
                    onClick={() => handleOpenStudio(props.tool.path || "", "read")}
                    title="Abrir no Zavorth Studio"
                  >
                    Studio
                  </button>
                </div>
              </div>
              <div style={{ "font-family": "ui-monospace, monospace", "font-size": "11.5px", "line-height": 1.65, padding: "6px 10px", color: "#a1a1aa", "overflow-x": "auto" }}>
                <div><span class="tok-kw">export class</span> <span class="tok-fn">WebSocketClient</span> &#123;</div>
                <div>  <span class="tok-kw">private</span> socket: <span class="tok-type">WebSocket | null</span> = <span class="tok-kw">null</span>;</div>
                <div>&#125;</div>
              </div>
            </div>
          </Show>

          {/* D. Execute Tool: Terminal command with exit code and copy */}
          <Show when={toolType() === "execute"}>
            <div style={{ background: "#0b0b0e", border: "1px solid #16161a", "border-radius": "6px", padding: "6px 10px", "font-family": "ui-monospace, monospace", "font-size": "11.5px", display: "flex", "align-items": "center", "justify-content": "space-between", gap: "10px" }} class="copy-group">
              <div class="truncate">
                <span style={{ color: "#52525b", "user-select": "none", "margin-right": "8px" }}>$</span>
                <span style={{ color: "#d4d4d8" }}>{props.tool.fullCommand || props.tool.command}</span>
              </div>
              <div style={{ display: "flex", "align-items": "center", gap: "8px", "flex-shrink": 0 }}>
                <span style={{ "font-size": "10.5px", color: props.tool.exitCode === 0 ? "#10b981" : "#f43f5e", "user-select": "none" }}>
                  exit {props.tool.exitCode ?? 0}
                </span>
                <button
                  type="button"
                  class="copy-btn"
                  onClick={() => handleCopy(props.tool.fullCommand || props.tool.command || "")}
                  title="Copiar comando"
                >
                  <SovereignIcon name={copied() ? "check" : "copy"} size={11} color={copied() ? "#10b981" : "#71717a"} />
                </button>
              </div>
            </div>
          </Show>

          {/* E. Search / Web Search Tool */}
          <Show when={toolType() === "search"}>
            <div style={{ background: "#0b0b0e", border: "1px solid #16161a", "border-radius": "6px", padding: "8px", "font-size": "11.5px", "font-family": "ui-monospace, monospace" }}>
              <div style={{ display: "flex", "align-items": "center", "justify-content": "space-between", color: "#71717a" }}>
                <span>src/net/ws_client.ts:87</span>
                <button
                  type="button"
                  class="copy-btn"
                  onClick={() => handleCopy("src/net/ws_client.ts:87")}
                >
                  <SovereignIcon name={copied() ? "check" : "copy"} size={11} color={copied() ? "#10b981" : "#71717a"} />
                </button>
              </div>
              <div style={{ color: "#e4e4e7", "margin-top": "2px" }}>if (ev.code !== 1000) this.reconnect();</div>
            </div>
          </Show>

          {/* F. MCP Tool Default fallback */}
          <Show when={toolType() === "mcp_tool"}>
            <div style={{ background: "#0b0b0e", border: "1px solid #16161a", "border-radius": "6px", padding: "8px", "font-size": "11.5px", "font-family": "ui-monospace, monospace", color: "#a1a1aa" }}>
              <Show when={props.tool.args}>
                <div style={{ "margin-bottom": "4px", color: "#71717a" }}>
                  Arguments: {typeof props.tool.args === "string" ? props.tool.args : JSON.stringify(props.tool.args)}
                </div>
              </Show>
              <div>Output: {props.tool.output}</div>
            </div>
          </Show>
        </div>
      </div>
    </div>
  );
}
