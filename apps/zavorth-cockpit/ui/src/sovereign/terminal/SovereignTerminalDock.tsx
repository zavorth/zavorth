import type { JSX } from "solid-js";
import { createSignal, For, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignGatewayAdapter, type TerminalExecutionResult } from "../gateway/SovereignGatewayAdapter.ts";

export interface TerminalLine {
  id: string;
  type: "command" | "stdout" | "stderr" | "banner";
  content: string;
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

  // Real, standard Windows PowerShell banner
  const [lines, setLines] = createSignal<TerminalLine[]>([
    {
      id: "b-1",
      type: "banner",
      content: "Windows PowerShell\nCopyright (C) Microsoft Corporation. All rights reserved.",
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

    setCommandHistory((prev) => [...prev, rawCmd]);
    setHistoryIndex(-1);
    setCommandInput("");

    // Standard clear command
    if (rawCmd.toLowerCase() === "clear" || rawCmd.toLowerCase() === "cls") {
      setLines([]);
      return;
    }

    // Directory navigation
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
          content: result.stdout.trimEnd(),
        });
      }

      if (result.stderr) {
        newEntries.push({
          id: `stderr-${Date.now()}`,
          type: "stderr",
          content: result.stderr.trimEnd(),
        });
      }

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
        aria-label="Terminal"
      >
        {/* Terminal Header Bar (Monochrome, Minimalist) */}
        <div class="sv-terminal-header">
          <div class="sv-terminal-header-left">
            <span class="sv-terminal-title-text">powershell.exe</span>
            <span class="sv-terminal-sep">·</span>
            <span class="sv-terminal-cwd-text" title={currentCwd()}>
              {currentCwd()}
            </span>
          </div>

          <div class="sv-terminal-header-actions">
            <button
              type="button"
              class="sv-terminal-action-text"
              onClick={handleClear}
              title="Clear (Ctrl+L)"
            >
              Clear
            </button>
            <button
              type="button"
              class="sv-terminal-icon-btn"
              onClick={() => setIsMaximized((prev) => !prev)}
              title={isMaximized() ? "Restore" : "Maximize"}
            >
              <SovereignIcon name={isMaximized() ? "minimize" : "split"} size={12} color="#8b949e" />
            </button>
            <button
              type="button"
              class="sv-terminal-icon-btn"
              onClick={props.onClose}
              title="Close (` or Esc)"
            >
              <SovereignIcon name="close" size={12} color="#8b949e" />
            </button>
          </div>
        </div>

        {/* Real Terminal Body */}
        <div class="sv-terminal-body" ref={bodyRef}>
          <For each={lines()}>
            {(line) => (
              <div class="sv-terminal-line">
                <Show when={line.type === "banner"}>
                  <pre class="sv-terminal-banner">{line.content}</pre>
                </Show>

                <Show when={line.type === "command"}>
                  <div class="sv-terminal-cmd-line">
                    <span class="sv-terminal-prompt">PS {currentCwd()}&gt;</span>
                    <span class="sv-terminal-cmd">{line.content}</span>
                  </div>
                </Show>

                <Show when={line.type === "stdout"}>
                  <pre class="sv-terminal-out">{line.content}</pre>
                </Show>

                <Show when={line.type === "stderr"}>
                  <pre class="sv-terminal-err">{line.content}</pre>
                </Show>
              </div>
            )}
          </For>

          {/* Active Command Input Line */}
          <div class="sv-terminal-input-row">
            <span class="sv-terminal-prompt">PS {currentCwd()}&gt;</span>
            <input
              ref={inputRef}
              type="text"
              class="sv-terminal-input"
              value={commandInput()}
              onInput={(e) => setCommandInput(e.currentTarget.value)}
              onKeyDown={handleKeyDown}
              disabled={isRunning()}
              placeholder=""
              spellcheck={false}
              autocomplete="off"
              autofocus
            />
          </div>
        </div>
      </aside>
    </Show>
  );
}
