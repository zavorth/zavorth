import type { JSX } from "solid-js";
import { createSignal, createMemo, For, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignGatewayAdapter, type TerminalExecutionResult } from "../gateway/SovereignGatewayAdapter.ts";

export interface TerminalLine {
  id: string;
  type: "command" | "stdout" | "stderr" | "system" | "meta";
  content: string;
  exitCode?: number;
  durationMs?: number;
}

export interface SovereignTerminalDockProps {
  isOpen: boolean;
  onClose: () => void;
  cwd?: string;
}

export function SovereignTerminalDock(props: SovereignTerminalDockProps): JSX.Element {
  const [currentCwd, setCurrentCwd] = createSignal(props.cwd || "C:\\DEV WORKSPACE");
  const [commandInput, setCommandInput] = createSignal("");
  const [isRunning, setIsRunning] = createSignal(false);
  const [isMaximized, setIsMaximized] = createSignal(false);
  const [commandHistory, setCommandHistory] = createSignal<string[]>([]);
  const [historyIndex, setHistoryIndex] = createSignal<number>(-1);

  let inputRef: HTMLInputElement | undefined;
  let bodyRef: HTMLDivElement | undefined;

  const [lines, setLines] = createSignal<TerminalLine[]>([
    {
      id: "sys-1",
      type: "system",
      content: "Windows PowerShell 5.1 · Zavorth Sovereign PTY Session",
    },
    {
      id: "sys-2",
      type: "system",
      content: "Connected to live workspace at " + (props.cwd || "C:\\DEV WORKSPACE"),
    },
  ]);

  const scrollToBottom = () => {
    setTimeout(() => {
      if (bodyRef) {
        bodyRef.scrollTop = bodyRef.scrollHeight;
      }
    }, 20);
  };

  const handleClear = () => {
    setLines([]);
    if (inputRef) inputRef.focus();
  };

  const handleExecute = async () => {
    const rawCmd = commandInput().trim();
    if (!rawCmd || isRunning()) return;

    // History record
    setCommandHistory((prev) => [...prev, rawCmd]);
    setHistoryIndex(-1);
    setCommandInput("");

    // Handle local clear/cls
    if (rawCmd.toLowerCase() === "clear" || rawCmd.toLowerCase() === "cls") {
      setLines([]);
      return;
    }

    // Handle cd command
    if (rawCmd.toLowerCase().startsWith("cd ")) {
      const target = rawCmd.substring(3).trim();
      if (target === ".." || target === "../") {
        const parts = currentCwd().split("\\").filter(Boolean);
        if (parts.length > 1) {
          parts.pop();
          const newPath = parts.join("\\");
          setCurrentCwd(newPath.includes(":") && !newPath.endsWith("\\") && parts.length === 1 ? newPath + "\\" : newPath);
        }
      } else if (target.startsWith("c:\\") || target.startsWith("C:\\")) {
        setCurrentCwd(target);
      } else {
        setCurrentCwd((prev) => `${prev.replace(/\\+$/, "")}\\${target}`);
      }
      setLines((prev) => [
        ...prev,
        {
          id: `cmd-${Date.now()}`,
          type: "command",
          content: rawCmd,
        },
      ]);
      scrollToBottom();
      return;
    }

    // Append command invocation line
    const cmdLineId = `cmd-${Date.now()}`;
    setLines((prev) => [
      ...prev,
      {
        id: cmdLineId,
        type: "command",
        content: rawCmd,
      },
    ]);
    scrollToBottom();

    setIsRunning(true);
    try {
      const result: TerminalExecutionResult = await SovereignGatewayAdapter.executeTerminalCommand(
        rawCmd,
        currentCwd(),
      );

      const newEntries: TerminalLine[] = [];

      if (result.stdout) {
        newEntries.push({
          id: `stdout-${Date.now()}`,
          type: "stdout",
          content: result.stdout,
        });
      }

      if (result.stderr) {
        newEntries.push({
          id: `stderr-${Date.now()}`,
          type: "stderr",
          content: result.stderr,
        });
      }

      newEntries.push({
        id: `meta-${Date.now()}`,
        type: "meta",
        content: `Exit code: ${result.exitCode} · Took ${result.durationMs}ms`,
        exitCode: result.exitCode,
        durationMs: result.durationMs,
      });

      setLines((prev) => [...prev, ...newEntries]);
    } catch (err) {
      setLines((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          type: "stderr",
          content: err instanceof Error ? err.message : String(err),
        },
      ]);
    } finally {
      setIsRunning(false);
      scrollToBottom();
      if (inputRef) inputRef.focus();
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleExecute();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const history = commandHistory();
      if (history.length === 0) return;
      const nextIdx = historyIndex() === -1 ? history.length - 1 : Math.max(0, historyIndex() - 1);
      setHistoryIndex(nextIdx);
      setCommandInput(history[nextIdx]);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const history = commandHistory();
      if (history.length === 0 || historyIndex() === -1) return;
      const nextIdx = historyIndex() + 1;
      if (nextIdx >= history.length) {
        setHistoryIndex(-1);
        setCommandInput("");
      } else {
        setHistoryIndex(nextIdx);
        setCommandInput(history[nextIdx]);
      }
    } else if (e.key === "Escape") {
      props.onClose();
    }
  };

  return (
    <Show when={props.isOpen}>
      <aside
        class={`sv-terminal-dock ${isMaximized() ? "sv-terminal-maximized" : ""}`}
        aria-label="Integrated Terminal"
      >
        {/* Terminal Header Bar */}
        <div class="sv-terminal-header">
          <div class="sv-terminal-header-left">
            <span class="sv-terminal-badge-shell">
              <SovereignIcon name="terminal" size={12} color="#58a6ff" />
              <span>powershell.exe</span>
            </span>
            <span class="sv-terminal-cwd-badge" title={currentCwd()}>
              {currentCwd()}
            </span>
            <Show when={isRunning()}>
              <span class="sv-terminal-running-spinner">Executing...</span>
            </Show>
          </div>

          <div class="sv-terminal-header-actions">
            <button
              type="button"
              class="sv-terminal-header-btn"
              onClick={handleClear}
              title="Clear Terminal Output (Ctrl+L)"
            >
              Clear
            </button>
            <button
              type="button"
              class="sv-terminal-header-btn"
              onClick={() => setIsMaximized((prev) => !prev)}
              title={isMaximized() ? "Restore Size" : "Maximize Terminal"}
            >
              <SovereignIcon name={isMaximized() ? "minimize" : "split"} size={12} />
            </button>
            <button
              type="button"
              class="sv-terminal-header-btn sv-terminal-close-btn"
              onClick={props.onClose}
              title="Close Terminal Dock (` or Esc)"
            >
              <SovereignIcon name="close" size={12} />
            </button>
          </div>
        </div>

        {/* Terminal Transcript Output Body */}
        <div class="sv-terminal-body" ref={bodyRef}>
          <For each={lines()}>
            {(line) => (
              <div class={`sv-terminal-line sv-line-${line.type}`}>
                <Show when={line.type === "command"}>
                  <div class="sv-term-cmd-row">
                    <span class="sv-term-prompt-prefix">PS {currentCwd()}&gt;</span>
                    <span class="sv-term-cmd-text">{line.content}</span>
                  </div>
                </Show>

                <Show when={line.type === "stdout"}>
                  <pre class="sv-term-pre sv-term-stdout">{line.content}</pre>
                </Show>

                <Show when={line.type === "stderr"}>
                  <pre class="sv-term-pre sv-term-stderr">{line.content}</pre>
                </Show>

                <Show when={line.type === "system"}>
                  <div class="sv-term-system-text">{line.content}</div>
                </Show>

                <Show when={line.type === "meta"}>
                  <div
                    class={`sv-term-meta-tag ${line.exitCode === 0 ? "sv-meta-success" : "sv-meta-fail"}`}
                  >
                    {line.content}
                  </div>
                </Show>
              </div>
            )}
          </For>

          {/* Active Command Input Line */}
          <div class="sv-terminal-input-row">
            <span class="sv-term-prompt-prefix">PS {currentCwd()}&gt;</span>
            <input
              ref={inputRef}
              type="text"
              class="sv-terminal-input"
              value={commandInput()}
              onInput={(e) => setCommandInput(e.currentTarget.value)}
              onKeyDown={handleKeyDown}
              disabled={isRunning()}
              placeholder={isRunning() ? "Running..." : "Type command and press Enter..."}
              spellcheck={false}
              autocomplete="off"
            />
          </div>
        </div>
      </aside>
    </Show>
  );
}
