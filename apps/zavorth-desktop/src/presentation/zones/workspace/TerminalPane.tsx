import React, { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import {
  IconTerminal2,
  IconRefresh,
  IconTrash,
  IconCopy,
  IconCheck,
  IconFolder,
} from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { ZAVORTH_PALETTE, resolveTokenColor } from '@zavorth/ui';
import { activeWorkspaceStore } from '@/core/session/SessionBus';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { useTranslator } from '@zavorth/ui';

/**
 * The terminal's ANSI palette.
 *
 * A terminal emulator cannot use CSS variables: the sixteen ANSI slots are a
 * fixed contract that programs address by number. The slots are therefore
 * built from the shared palette, one family per slot, while the terminal's
 * own chrome — background, foreground, cursor, selection — follows the theme.
 */
const TERMINAL_ANSI = {
  black: ZAVORTH_PALETTE.neutral[1000],
  red: ZAVORTH_PALETTE.danger[400],
  green: ZAVORTH_PALETTE.success[400],
  yellow: ZAVORTH_PALETTE.warning[400],
  blue: ZAVORTH_PALETTE.accent[400],
  magenta: ZAVORTH_PALETTE.violet[400],
  cyan: ZAVORTH_PALETTE.info[400],
  white: ZAVORTH_PALETTE.neutral[300],
  brightBlack: ZAVORTH_PALETTE.neutral[600],
  brightRed: ZAVORTH_PALETTE.danger[300],
  brightGreen: ZAVORTH_PALETTE.success[300],
  brightYellow: ZAVORTH_PALETTE.warning[300],
  brightBlue: ZAVORTH_PALETTE.accent[300],
  brightMagenta: ZAVORTH_PALETTE.violet[300],
  brightCyan: ZAVORTH_PALETTE.info[300],
  brightWhite: ZAVORTH_PALETTE.neutral[100],
} as const;

function buildTerminalTheme() {
  return {
    background: resolveTokenColor('--zv-alias-surface-code', 'backgroundColor'),
    foreground: resolveTokenColor('--zv-alias-text-primary'),
    cursor: resolveTokenColor('--zv-alias-text-accent'),
    selectionBackground: resolveTokenColor('--zv-alias-selection-background', 'backgroundColor'),
    ...TERMINAL_ANSI,
  };
}

const TERMINAL_BUFFER_KEY = 'zavorth.presentation.terminal_buffer';
const MAX_TERMINAL_BUFFER_CHARS = 65536;

function readTerminalBuffer(): string {
  if (typeof localStorage === 'undefined') return '';
  return localStorage.getItem(TERMINAL_BUFFER_KEY) ?? '';
}

function appendTerminalBuffer(chunk: string): void {
  if (typeof localStorage === 'undefined' || !chunk) return;
  const combined = readTerminalBuffer() + chunk;
  const trimmed =
    combined.length > MAX_TERMINAL_BUFFER_CHARS
      ? combined.slice(combined.length - MAX_TERMINAL_BUFFER_CHARS)
      : combined;
  localStorage.setItem(TERMINAL_BUFFER_KEY, trimmed);
}

function clearPersistedTerminalBuffer(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(TERMINAL_BUFFER_KEY);
  }
}

export const TerminalPane: React.FC = () => {
  const t = useTranslator();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);

  const activeWorkspace = useStore(activeWorkspaceStore);
  const [shellName, setShellName] = useState<string>('terminal');
  const [currentCwd, setCurrentCwd] = useState<string>(activeWorkspace.path || '');
  const [isCopied, setIsCopied] = useState(false);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    if (!desktopBridge.isElectron) {
      setIsReady(false);
      return;
    }
    if (!containerRef.current) return;

    // Initialize xterm instance
    const term = new Terminal({
      cursorBlink: true,
      fontSize: 12,
      fontFamily: "'Cascadia Code', 'Fira Code', 'Consolas', 'Menlo', monospace",
      lineHeight: 1.35,
      convertEol: true,
      theme: buildTerminalTheme(),
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    fitAddon.fit();

    termRef.current = term;
    fitAddonRef.current = fitAddon;
    const savedBuffer = readTerminalBuffer();
    if (savedBuffer) {
      term.write(savedBuffer);
    }

    let cleanupData: (() => void) | null = null;
    let cleanupExit: (() => void) | null = null;

    const startSession = async () => {
      if (!desktopBridge.isElectron) {
        setIsReady(false);
        return;
      }
      try {
        const result = await desktopBridge.terminalStart({
          cwd: activeWorkspace.path || undefined,
          cols: term.cols,
          rows: term.rows,
        });

        if (result?.sessionId) {
          activeSessionIdRef.current = result.sessionId;
          setShellName(result.shell);
          setCurrentCwd(result.cwd);
          setIsReady(true);

          cleanupData = desktopBridge.onTerminalData(result.sessionId, (data) => {
            appendTerminalBuffer(data);
            term.write(data);
          });

          cleanupExit = desktopBridge.onTerminalExit(result.sessionId, (code) => {
            term.writeln(`\r\n\x1b[90m[Process exited with code ${code}]\x1b[0m\r\n`);
            setIsReady(false);
          });

          // Send terminal input
          term.onData((data) => {
            if (activeSessionIdRef.current) {
              void desktopBridge.terminalWrite({
                sessionId: activeSessionIdRef.current,
                data,
              });
            }
          });
        } else {
          setIsReady(false);
        }
      } catch (err) {
        setIsReady(false);
        term.writeln(`\r\n\x1b[31mFailed to start terminal PTY: ${String(err)}\x1b[0m\r\n`);
      }
    };

    void startSession();

    // Resize observer
    const resizeObserver = new ResizeObserver(() => {
      try {
        fitAddon.fit();
        if (activeSessionIdRef.current) {
          void desktopBridge.terminalResize({
            sessionId: activeSessionIdRef.current,
            cols: term.cols,
            rows: term.rows,
          });
        }
      } catch {}
    });

    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      if (cleanupData) cleanupData();
      if (cleanupExit) cleanupExit();
      if (activeSessionIdRef.current) {
        void desktopBridge.terminalClose({ sessionId: activeSessionIdRef.current });
        activeSessionIdRef.current = null;
      }
      term.dispose();
      termRef.current = null;
      fitAddonRef.current = null;
    };
  }, [activeWorkspace.path]);

  const handleClear = () => {
    clearPersistedTerminalBuffer();
    termRef.current?.clear();
  };

  const handleRestart = async () => {
    if (activeSessionIdRef.current) {
      await desktopBridge.terminalClose({ sessionId: activeSessionIdRef.current });
      activeSessionIdRef.current = null;
    }
    clearPersistedTerminalBuffer();
    termRef.current?.clear();
    setIsReady(false);

    if (!desktopBridge.isElectron) {
      return;
    }

    try {
      const result = await desktopBridge.terminalStart({
        cwd: activeWorkspace.path || undefined,
        cols: termRef.current?.cols || 80,
        rows: termRef.current?.rows || 24,
      });

      if (result?.sessionId) {
        activeSessionIdRef.current = result.sessionId;
        setShellName(result.shell);
        setCurrentCwd(result.cwd);
        setIsReady(true);

        desktopBridge.onTerminalData(result.sessionId, (data) => {
          appendTerminalBuffer(data);
          termRef.current?.write(data);
        });
      }
    } catch {}
  };

  const handleCopyAll = () => {
    const term = termRef.current;
    if (!term) return;
    term.selectAll();
    const selection = term.getSelection();
    term.clearSelection();
    if (selection) {
      void navigator.clipboard.writeText(selection);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  const shortCwd = currentCwd.split(/[\\/]/).filter(Boolean).slice(-2).join('/');

  return (
    <div className="flex-1 flex flex-col bg-zv-canvas overflow-hidden select-none">
      {/* Subheader Toolbar matching Harness Studio */}
      <div className="h-7 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center justify-between text-[11px] shrink-0 text-zv-muted">
        {/* Left: Shell Info & CWD */}
        <div className="flex items-center gap-2 truncate">
          <div className="flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-zv-canvas border border-zv-line text-zv-primary font-mono text-[10.5px]">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isReady
                  ? 'bg-zv-success-solid shadow-[0_0_6px_var(--zv-alias-glow-success-strong)]'
                  : 'bg-zv-warning-solid'
              }`}
            />
            <IconTerminal2 size={11} className="text-zv-accent" />
            <span className="font-semibold uppercase tracking-wider">{shellName}</span>
          </div>

          {currentCwd ? (
            <div className="flex items-center gap-1 text-zv-muted truncate text-[10.5px] font-mono">
              <IconFolder size={11} className="shrink-0" />
              <span className="truncate" title={currentCwd}>
                {shortCwd || currentCwd}
              </span>
            </div>
          ) : null}
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleCopyAll}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer text-[10.5px]"
            title="Copy terminal buffer"
          >
            {isCopied ? <IconCheck size={11} className="text-zv-success" /> : <IconCopy size={11} />}
            <span>{isCopied ? t('action.copied') : t('action.copy')}</span>
          </button>

          <button
            type="button"
            onClick={handleClear}
            className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
            title="Clear terminal buffer"
          >
            <IconTrash size={12} />
          </button>

          <button
            type="button"
            onClick={handleRestart}
            className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
            title="Restart shell process"
          >
            <IconRefresh size={12} />
          </button>
        </div>
      </div>

      {/* Real XTerm Canvas Container or Honest Empty State */}
      <div className={`flex-1 min-h-0 p-2 overflow-hidden bg-zv-canvas ${!desktopBridge.isElectron || (!isReady && !activeSessionIdRef.current) ? 'hidden' : ''}`}>
        <div ref={containerRef} className="w-full h-full overflow-hidden select-text" />
      </div>
      {(!desktopBridge.isElectron || (!isReady && !activeSessionIdRef.current)) && (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-zv-muted">
          <IconTerminal2 size={36} className="text-zv-disabled mb-2" />
          <p className="text-[12px] font-medium text-zv-secondary">{t('common.terminal')}</p>
          <p className="text-[11px] text-zv-disabled mt-0.5">{t('statusbar.state.unavailable')}</p>
        </div>
      )}
    </div>
  );
};
