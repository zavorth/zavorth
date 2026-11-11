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
import { activeWorkspaceStore } from '@/core/session/SessionBus';
import { desktopBridge } from '@/core/bridge/DesktopBridge';

export const TerminalPane: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);

  const activeWorkspace = useStore(activeWorkspaceStore);
  const [shellName, setShellName] = useState<string>('powershell');
  const [currentCwd, setCurrentCwd] = useState<string>(activeWorkspace.path || 'c:\\DEV WORKSPACE');
  const [isCopied, setIsCopied] = useState(false);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;

    // Initialize xterm instance
    const term = new Terminal({
      cursorBlink: true,
      fontSize: 12,
      fontFamily: "'Cascadia Code', 'Fira Code', 'Consolas', 'Menlo', monospace",
      lineHeight: 1.35,
      convertEol: true,
      theme: {
        background: '#141318',
        foreground: '#ededef',
        cursor: '#388bfd',
        selectionBackground: 'rgba(56, 139, 253, 0.35)',
        black: '#21202e',
        red: '#f87171',
        green: '#4ade80',
        yellow: '#facc15',
        blue: '#60a5fa',
        magenta: '#c084fc',
        cyan: '#38bdf8',
        white: '#ededef',
        brightBlack: '#4b4860',
        brightRed: '#fca5a5',
        brightGreen: '#86efac',
        brightYellow: '#fde047',
        brightBlue: '#93c5fd',
        brightMagenta: '#d8b4fe',
        brightCyan: '#7dd3fc',
        brightWhite: '#ffffff',
      },
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    fitAddon.fit();

    termRef.current = term;
    fitAddonRef.current = fitAddon;

    let cleanupData: (() => void) | null = null;
    let cleanupExit: (() => void) | null = null;

    const startSession = async () => {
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
          // Browser preview mode fallback
          term.writeln('\x1b[38;2;56;139;253mZavorth Sovereign Terminal (Preview Mode)\x1b[0m');
          term.writeln(`\x1b[90mWorkspace: ${currentCwd}\x1b[0m\r\n`);
          term.write('PS > ');
          setIsReady(true);
        }
      } catch (err) {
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
    termRef.current?.clear();
  };

  const handleRestart = async () => {
    if (activeSessionIdRef.current) {
      await desktopBridge.terminalClose({ sessionId: activeSessionIdRef.current });
      activeSessionIdRef.current = null;
    }
    termRef.current?.clear();
    setIsReady(false);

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
                isReady ? 'bg-zv-success-solid shadow-[0_0_6px_#4ade80]' : 'bg-zv-warning-solid'
              }`}
            />
            <IconTerminal2 size={11} className="text-zv-accent" />
            <span className="font-semibold uppercase tracking-wider">{shellName}</span>
          </div>

          <div className="flex items-center gap-1 text-zv-muted truncate text-[10.5px] font-mono">
            <IconFolder size={11} className="shrink-0" />
            <span className="truncate" title={currentCwd}>
              {shortCwd || currentCwd}
            </span>
          </div>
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
            <span>{isCopied ? 'Copied' : 'Copy'}</span>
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

      {/* Real XTerm Canvas Container */}
      <div className="flex-1 min-h-0 p-2 overflow-hidden bg-zv-canvas">
        <div ref={containerRef} className="w-full h-full overflow-hidden select-text" />
      </div>
    </div>
  );
};
