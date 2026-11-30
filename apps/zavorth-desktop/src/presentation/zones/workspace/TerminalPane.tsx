import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { ZAVORTH_PALETTE, resolveTokenColor, useTranslator } from '@zavorth/ui';
import {
  activeWorkspaceStore,
  pendingTerminalCwdStore,
} from '@/core/session/SessionBus';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import {
  resolveTerminalFontFamily,
  terminalFontFamilyStore,
} from '@/core/settings/DomainRuntimeConsumers';
import type { TerminalStartResult } from '../../../../electron/bridge/IpcContracts.js';

interface TerminalStartRuntimeDetails {
  readonly sessionId: string;
  readonly shell: string;
  readonly cwd: string;
  readonly degraded: boolean;
  readonly transport: 'pty' | 'pipe';
  readonly degradedReason?: string;
}

function readTerminalStartDetails(result: TerminalStartResult): TerminalStartRuntimeDetails {
  const extended = result as TerminalStartResult & {
    readonly degraded?: boolean;
    readonly transport?: 'pty' | 'pipe';
    readonly degradedReason?: string;
  };
  const transport: 'pty' | 'pipe' = extended.transport === 'pipe' ? 'pipe' : 'pty';
  return {
    sessionId: result.sessionId,
    shell: result.shell,
    cwd: result.cwd,
    degraded: Boolean(extended.degraded) || transport === 'pipe',
    transport,
    degradedReason: extended.degradedReason,
  };
}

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
  const activeTransportRef = useRef<'pty' | 'pipe'>('pty');
  const cleanupDataRef = useRef<(() => void) | null>(null);
  const cleanupExitRef = useRef<(() => void) | null>(null);
  const termInputDisposableRef = useRef<{ dispose: () => void } | null>(null);
  const mountedRef = useRef(false);
  const generationRef = useRef(0);
  const lastStartedWorkspaceRef = useRef<string | null>(null);
  const activeTargetCwdRef = useRef<string | undefined>(undefined);

  const activeWorkspace = useStore(activeWorkspaceStore);
  const pendingTerminalCwd = useStore(pendingTerminalCwdStore);
  const terminalFontPreference = useStore(terminalFontFamilyStore);
  const terminalFontFamily = resolveTerminalFontFamily(terminalFontPreference);
  const [shellName, setShellName] = useState<string>('terminal');
  const [currentCwd, setCurrentCwd] = useState<string>(pendingTerminalCwd || activeWorkspace?.path || '');
  const [isCopied, setIsCopied] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [isDegraded, setIsDegraded] = useState(false);

  const teardownActiveSession = useCallback((): void => {
    cleanupDataRef.current?.();
    cleanupDataRef.current = null;
    cleanupExitRef.current?.();
    cleanupExitRef.current = null;
    termInputDisposableRef.current?.dispose();
    termInputDisposableRef.current = null;
    if (activeSessionIdRef.current) {
      const closingId = activeSessionIdRef.current;
      activeSessionIdRef.current = null;
      void desktopBridge.terminalClose({ sessionId: closingId });
    }
    activeTransportRef.current = 'pty';
  }, []);

  const attachSessionListeners = useCallback(
    (sessionId: string, term: Terminal, transport: 'pty' | 'pipe') => {
      cleanupDataRef.current?.();
      cleanupExitRef.current?.();
      termInputDisposableRef.current?.dispose();

      cleanupDataRef.current = desktopBridge.onTerminalData(sessionId, (data) => {
        appendTerminalBuffer(data);
        term.write(data);
      });
      cleanupExitRef.current = desktopBridge.onTerminalExit(sessionId, (code) => {
        term.writeln(`\r\n\x1b[90m[Process exited with code ${code}]\x1b[0m\r\n`);
        if (activeSessionIdRef.current === sessionId) {
          activeSessionIdRef.current = null;
          setIsReady(false);
          setIsDegraded(false);
        }
      });
      termInputDisposableRef.current = term.onData((data) => {
        if (activeSessionIdRef.current === sessionId) {
          void desktopBridge.terminalWrite({
            sessionId,
            data,
          });
        }
      });
      activeTransportRef.current = transport;
    },
    [],
  );

  const startSessionForCwd = useCallback(
    async (requestedCwd: string | undefined, options?: { readonly clearBuffer?: boolean }): Promise<void> => {
      const generation = ++generationRef.current;
      teardownActiveSession();
      activeTargetCwdRef.current = requestedCwd;
      setIsReady(false);
      setIsDegraded(false);

      if (options?.clearBuffer) {
        clearPersistedTerminalBuffer();
        termRef.current?.clear();
      }

      if (!desktopBridge.isElectron || !mountedRef.current || !termRef.current) {
        return;
      }

      const term = termRef.current;
      const fitAddon = fitAddonRef.current;

      try {
        const rawResult = await desktopBridge.terminalStart({
          cwd: requestedCwd,
          cols: term.cols || 80,
          rows: term.rows || 24,
        });

        const isStale =
          generationRef.current !== generation || !mountedRef.current || termRef.current !== term;
        if (isStale) {
          if (rawResult?.sessionId) {
            void desktopBridge.terminalClose({ sessionId: rawResult.sessionId });
          }
          return;
        }

        if (!rawResult?.sessionId) {
          setIsReady(false);
          setIsDegraded(false);
          return;
        }

        const details = readTerminalStartDetails(rawResult);
        activeSessionIdRef.current = details.sessionId;
        setShellName(details.shell);
        setCurrentCwd(details.cwd);
        setIsReady(true);
        setIsDegraded(details.degraded);
        attachSessionListeners(details.sessionId, term, details.transport);

        if (details.degraded) {
          term.writeln(
            '\r\n\x1b[33m[Degraded pipe mode: native PTY unavailable; resize disabled]\x1b[0m\r\n',
          );
        }

        requestAnimationFrame(() => {
          if (generationRef.current !== generation || !mountedRef.current) return;
          try {
            fitAddon?.fit();
          } catch {
            // Ignore measure timing errors during initial reveal.
          }
        });
      } catch (err) {
        if (generationRef.current !== generation || !mountedRef.current || termRef.current !== term) {
          return;
        }
        setIsReady(false);
        setIsDegraded(false);
        term.writeln(`\r\n\x1b[31mFailed to start terminal PTY: ${String(err)}\x1b[0m\r\n`);
      }
    },
    [attachSessionListeners, teardownActiveSession],
  );

  // Mount-owned xterm instance and ResizeObserver.
  useEffect(() => {
    mountedRef.current = true;
    lastStartedWorkspaceRef.current = null;

    if (!desktopBridge.isElectron || !containerRef.current) {
      setIsReady(false);
      return () => {
        mountedRef.current = false;
        generationRef.current += 1;
        lastStartedWorkspaceRef.current = null;
        teardownActiveSession();
      };
    }

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 12,
      fontFamily: terminalFontFamily,
      lineHeight: 1.35,
      convertEol: true,
      theme: buildTerminalTheme(),
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    try {
      fitAddon.fit();
    } catch {
      // Initial container dimensions may be zero in headless/test DOMs.
    }

    termRef.current = term;
    fitAddonRef.current = fitAddon;

    const savedBuffer = readTerminalBuffer();
    if (savedBuffer) {
      term.write(savedBuffer);
    }

    const resizeObserver = new ResizeObserver(() => {
      try {
        fitAddon.fit();
        if (activeSessionIdRef.current && activeTransportRef.current === 'pty') {
          void desktopBridge.terminalResize({
            sessionId: activeSessionIdRef.current,
            cols: term.cols,
            rows: term.rows,
          });
        }
      } catch {
        // Ignore transient ResizeObserver errors while hidden.
      }
    });

    resizeObserver.observe(containerRef.current);

    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
      lastStartedWorkspaceRef.current = null;
      resizeObserver.disconnect();
      teardownActiveSession();
      term.dispose();
      termRef.current = null;
      fitAddonRef.current = null;
    };
  }, [teardownActiveSession]);

  // Single generation-owned start lifecycle for workspace switches and openProjectInTerminal.
  useEffect(() => {
    if (!desktopBridge.isElectron || !termRef.current) {
      generationRef.current += 1;
      teardownActiveSession();
      setIsReady(false);
      return;
    }

    const pendingCwd = pendingTerminalCwdStore.get();
    const workspaceKey = activeWorkspace?.path ?? '';

    if (pendingCwd) {
      pendingTerminalCwdStore.set(null);
      lastStartedWorkspaceRef.current = workspaceKey;
      void startSessionForCwd(pendingCwd);
      return;
    }

    if (lastStartedWorkspaceRef.current === workspaceKey) {
      return;
    }

    lastStartedWorkspaceRef.current = workspaceKey;
    void startSessionForCwd(activeWorkspace?.path || undefined);
  }, [activeWorkspace?.path, pendingTerminalCwd, startSessionForCwd, teardownActiveSession]);

  useEffect(() => {
    const term = termRef.current;
    if (!term || term.options.fontFamily === terminalFontFamily) return;
    term.options.fontFamily = terminalFontFamily;
    try {
      fitAddonRef.current?.fit();
    } catch {
      // The terminal keeps the new font even if its host cannot be measured yet.
    }
  }, [terminalFontFamily]);

  const handleClear = (): void => {
    clearPersistedTerminalBuffer();
    termRef.current?.clear();
  };

  const handleRestart = async (): Promise<void> => {
    const targetCwd = activeTargetCwdRef.current || activeWorkspace?.path || undefined;
    await startSessionForCwd(targetCwd, { clearBuffer: true });
  };

  const handleCopyAll = (): void => {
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
                  ? isDegraded
                    ? 'bg-zv-warning-solid'
                    : 'bg-zv-success-solid shadow-[0_0_6px_var(--zv-alias-glow-success-strong)]'
                  : 'bg-zv-warning-solid'
              }`}
            />
            <IconTerminal2 size={11} className="text-zv-accent" />
            <span className="font-semibold uppercase tracking-wider">{shellName}</span>
            {isReady && isDegraded ? (
              <span
                data-testid="terminal-transport-badge"
                className="px-1 rounded bg-zv-warning-soft text-zv-warning text-[9.5px] uppercase"
              >
                pipe
              </span>
            ) : null}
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
            data-testid="terminal-clear-btn"
            onClick={handleClear}
            className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
            title="Clear terminal buffer"
          >
            <IconTrash size={12} />
          </button>

          <button
            type="button"
            data-testid="terminal-restart-btn"
            onClick={() => void handleRestart()}
            className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
            title="Restart shell process"
          >
            <IconRefresh size={12} />
          </button>
        </div>
      </div>

      {/* Real XTerm Canvas Container or Honest Empty State */}
      <div
        className={`flex-1 min-h-0 p-2 overflow-hidden bg-zv-canvas ${
          !desktopBridge.isElectron || (!isReady && !activeSessionIdRef.current) ? 'hidden' : ''
        }`}
      >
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
