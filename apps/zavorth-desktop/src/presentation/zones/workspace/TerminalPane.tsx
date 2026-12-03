import React, { useEffect, useImperativeHandle, useRef, useState, forwardRef, useCallback } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import {
  IconRefresh,
  IconTrash,
  IconCopy,
  IconCheck,
  IconFolder,
  IconPlus,
  IconX,
  IconTerminal,
  IconActivity,
} from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { ZAVORTH_PALETTE, resolveTokenColor, useTranslator } from '@zavorth/ui';
import {
  activeWorkspaceStore,
  pendingTerminalCwdStore,
} from '@/core/session/SessionBus';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { openRightPaneTab } from '@/core/workspace/workspaceLayoutStorage';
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

function terminalBufferKey(tabId: string): string {
  return tabId === 'term-1' ? TERMINAL_BUFFER_KEY : `${TERMINAL_BUFFER_KEY}.${tabId}`;
}

function readTerminalBuffer(tabId: string): string {
  if (typeof localStorage === 'undefined') return '';
  return localStorage.getItem(terminalBufferKey(tabId)) ?? '';
}

function appendTerminalBuffer(tabId: string, chunk: string): void {
  if (typeof localStorage === 'undefined' || !chunk) return;
  const key = terminalBufferKey(tabId);
  const combined = (localStorage.getItem(key) ?? '') + chunk;
  const trimmed =
    combined.length > MAX_TERMINAL_BUFFER_CHARS
      ? combined.slice(combined.length - MAX_TERMINAL_BUFFER_CHARS)
      : combined;
  localStorage.setItem(key, trimmed);
}

function clearPersistedTerminalBuffer(tabId: string): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(terminalBufferKey(tabId));
  }
}

function resolveGatewayHttpBase(): string {
  const envUrl =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ZAVORTH_GATEWAY_URL) ||
    '';
  if (envUrl) {
    try {
      return new URL(envUrl.replace(/^ws/i, 'http')).origin;
    } catch {
      // ignore invalid URL
    }
  }
  return 'http://127.0.0.1:3000';
}

function resolveGatewayToken(): string {
  if (typeof window !== 'undefined') {
    const w = window as unknown as { __ZAVORTH_SESSION_TOKEN__?: string };
    if (w.__ZAVORTH_SESSION_TOKEN__) return w.__ZAVORTH_SESSION_TOKEN__.trim();
  }
  const envToken =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ZAVORTH_GATEWAY_TOKEN) ||
    '';
  return envToken.trim();
}

interface TerminalTabDescriptor {
  readonly tabId: string;
  readonly index: number;
  readonly shell: string;
  readonly cwd: string;
  readonly isReady: boolean;
  readonly isDegraded: boolean;
  readonly transport: 'pty' | 'pipe';
  readonly statusMessage: string;
}

type TerminalMetaPatch = Partial<
  Pick<
    TerminalTabDescriptor,
    'shell' | 'cwd' | 'isReady' | 'isDegraded' | 'transport' | 'statusMessage'
  >
>;

interface TerminalInstanceHandle {
  clear: () => void;
  copyAll: () => boolean;
  restart: (targetCwd?: string) => Promise<void>;
}

interface TerminalInstanceProps {
  readonly tabId: string;
  readonly isActive: boolean;
  readonly isVisible: boolean;
  readonly workspacePath: string;
  readonly fontFamily: string;
  readonly onMetaChange: (tabId: string, patch: TerminalMetaPatch) => void;
}

const TerminalInstanceView = forwardRef<TerminalInstanceHandle, TerminalInstanceProps>(
  ({ tabId, isActive, isVisible, workspacePath, fontFamily, onMetaChange }, ref) => {
    const t = useTranslator();
    const containerRef = useRef<HTMLDivElement | null>(null);
    const termRef = useRef<Terminal | null>(null);
    const fitAddonRef = useRef<FitAddon | null>(null);
    const ptySessionIdRef = useRef<string | null>(null);
    const eventSourceRef = useRef<EventSource | null>(null);
    const activeTransportRef = useRef<'pty' | 'pipe'>('pty');
    const cleanupListenersRef = useRef<(() => void) | null>(null);
    const mountedRef = useRef(false);
    const generationRef = useRef(0);
    const activeTargetCwdRef = useRef(workspacePath);

    const startRemoteGatewaySession = useCallback(
      (term: Terminal, targetSessionId: string, requestedCwd = workspacePath) => {
        const generation = ++generationRef.current;
        cleanupListenersRef.current?.();
        cleanupListenersRef.current = null;
        eventSourceRef.current?.close();
        eventSourceRef.current = null;
        const base = resolveGatewayHttpBase();
        const token = resolveGatewayToken();
        const params = new URLSearchParams({
          sessionId: targetSessionId,
          cols: String(term.cols || 80),
          rows: String(term.rows || 24),
        });
        if (requestedCwd) {
          params.set('cwd', requestedCwd);
        }
        if (token) {
          params.set('token', token);
        }

        activeTransportRef.current = 'pty';
        onMetaChange(tabId, {
          isReady: false,
          isDegraded: false,
          transport: 'pty',
          shell: 'gateway',
          statusMessage: t('terminal.remoteConnecting'),
        });

        if (typeof EventSource === 'undefined') {
          onMetaChange(tabId, {
            isReady: false,
            isDegraded: false,
            statusMessage: t('statusbar.state.unavailable'),
          });
          return;
        }

        const streamUrl = `${base}/api/system/terminal/stream?${params.toString()}`;
        const es = new EventSource(streamUrl);
        eventSourceRef.current = es;
        ptySessionIdRef.current = targetSessionId;

        es.onmessage = (event) => {
          if (generationRef.current !== generation || !mountedRef.current) return;
          try {
            const payload = JSON.parse(event.data) as {
              type?: string;
              shell?: string;
              cwd?: string;
              chunk?: string;
            };
            if (payload.type === 'session_info') {
              onMetaChange(tabId, {
                isReady: true,
                isDegraded: false,
                transport: 'pty',
                shell: payload.shell || 'shell',
                cwd: payload.cwd || requestedCwd || '',
                statusMessage: t('terminal.remoteConnected'),
              });
            } else if (payload.type === 'output' && typeof payload.chunk === 'string') {
              appendTerminalBuffer(tabId, payload.chunk);
              term.write(payload.chunk);
            }
          } catch {
            // ignore malformed event frames
          }
        };

        es.onerror = () => {
          if (generationRef.current !== generation || !mountedRef.current) return;
          onMetaChange(tabId, {
            isReady: false,
            isDegraded: false,
            statusMessage: t('terminal.remoteDisconnected'),
          });
        };
      },
      [onMetaChange, t, tabId, workspacePath],
    );

    const postRemoteInput = useCallback(
      async (body: Record<string, unknown>) => {
        const base = resolveGatewayHttpBase();
        const token = resolveGatewayToken();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }
        try {
          await fetch(`${base}/api/system/terminal/input`, {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
          });
        } catch {
          // surface handled by SSE error state
        }
      },
      [],
    );

    const startElectronSession = useCallback(
      async (term: Terminal, requestedCwd = workspacePath): Promise<void> => {
        const generation = ++generationRef.current;
        cleanupListenersRef.current?.();
        cleanupListenersRef.current = null;
        activeTransportRef.current = 'pty';
        onMetaChange(tabId, {
          isReady: false,
          isDegraded: false,
          transport: 'pty',
          statusMessage: '',
        });

        try {
          const rawResult = await desktopBridge.terminalStart({
            cwd: requestedCwd || undefined,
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
            onMetaChange(tabId, { isReady: false, isDegraded: false });
            return;
          }

          const details = readTerminalStartDetails(rawResult);
          ptySessionIdRef.current = details.sessionId;
          activeTransportRef.current = details.transport;
          onMetaChange(tabId, {
            shell: details.shell,
            cwd: details.cwd,
            isReady: true,
            isDegraded: details.degraded,
            transport: details.transport,
            statusMessage: '',
          });

          const unsubData = desktopBridge.onTerminalData(details.sessionId, (data) => {
            if (generationRef.current !== generation || !mountedRef.current) return;
            appendTerminalBuffer(tabId, data);
            term.write(data);
          });
          const unsubExit = desktopBridge.onTerminalExit(details.sessionId, (code) => {
            if (generationRef.current !== generation || !mountedRef.current) return;
            term.writeln(`\r\n\x1b[90m[Process exited with code ${code}]\x1b[0m\r\n`);
            if (ptySessionIdRef.current === details.sessionId) {
              ptySessionIdRef.current = null;
            }
            onMetaChange(tabId, { isReady: false, isDegraded: false });
          });
          cleanupListenersRef.current = () => {
            unsubData();
            unsubExit();
          };

          if (details.degraded) {
            term.writeln(
              '\r\n\x1b[33m[Degraded pipe mode: native PTY unavailable; resize disabled]\x1b[0m\r\n',
            );
          }
          requestAnimationFrame(() => {
            if (generationRef.current !== generation || !mountedRef.current) return;
            try {
              fitAddonRef.current?.fit();
            } catch {
              // Ignore measure timing errors during initial reveal.
            }
          });
        } catch (err) {
          if (generationRef.current !== generation || !mountedRef.current || termRef.current !== term) {
            return;
          }
          term.writeln(`\r\n\x1b[31mFailed to start terminal PTY: ${String(err)}\x1b[0m\r\n`);
          onMetaChange(tabId, { isReady: false, isDegraded: false });
        }
      },
      [onMetaChange, tabId, workspacePath],
    );

    useEffect(() => {
      if (!containerRef.current) return;
      mountedRef.current = true;
      activeTargetCwdRef.current = workspacePath;

      const term = new Terminal({
        cursorBlink: true,
        fontSize: 12,
        fontFamily,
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
        // container may start hidden
      }

      termRef.current = term;
      fitAddonRef.current = fitAddon;

      const savedBuffer = readTerminalBuffer(tabId);
      if (savedBuffer) term.write(savedBuffer);

      if (desktopBridge.isElectron) {
        void startElectronSession(term);
      } else {
        const remoteId = `web_term_${tabId}`;
        startRemoteGatewaySession(term, remoteId);
      }

      const dataDisposable = term.onData((data) => {
        const sid = ptySessionIdRef.current;
        if (!sid) return;
        if (desktopBridge.isElectron) {
          void desktopBridge.terminalWrite({ sessionId: sid, data });
        } else {
          void postRemoteInput({ sessionId: sid, data });
        }
      });

      const resizeObserver = new ResizeObserver(() => {
        if (!containerRef.current || containerRef.current.clientWidth === 0 || containerRef.current.clientHeight === 0) {
          return;
        }
        try {
          fitAddon.fit();
          const sid = ptySessionIdRef.current;
          if (!sid) return;
          if (desktopBridge.isElectron) {
            if (activeTransportRef.current === 'pty') {
              void desktopBridge.terminalResize({ sessionId: sid, cols: term.cols, rows: term.rows });
            }
          } else {
            void postRemoteInput({ sessionId: sid, action: 'resize', cols: term.cols, rows: term.rows });
          }
        } catch {
          // ignore transient resize error
        }
      });

      resizeObserver.observe(containerRef.current);

      return () => {
        mountedRef.current = false;
        generationRef.current += 1;
        resizeObserver.disconnect();
        dataDisposable?.dispose();
        cleanupListenersRef.current?.();
        cleanupListenersRef.current = null;
        if (eventSourceRef.current) {
          eventSourceRef.current.close();
          eventSourceRef.current = null;
        }
        const sid = ptySessionIdRef.current;
        if (sid) {
          if (desktopBridge.isElectron) {
            void desktopBridge.terminalClose({ sessionId: sid });
          } else {
            void postRemoteInput({ sessionId: sid, action: 'terminate' });
          }
          ptySessionIdRef.current = null;
        }
        activeTransportRef.current = 'pty';
        term.dispose();
        termRef.current = null;
        fitAddonRef.current = null;
      };
    }, [postRemoteInput, startElectronSession, startRemoteGatewaySession, tabId]);

    useEffect(() => {
      const term = termRef.current;
      if (!term || term.options.fontFamily === fontFamily) return;
      term.options.fontFamily = fontFamily;
      try {
        fitAddonRef.current?.fit();
      } catch {
        // Keep the new font even if the host cannot be measured yet.
      }
    }, [fontFamily]);

    useEffect(() => {
      if (isActive && isVisible && fitAddonRef.current && containerRef.current) {
        if (containerRef.current.clientWidth > 0 && containerRef.current.clientHeight > 0) {
          try {
            fitAddonRef.current.fit();
          } catch {
            // ignore
          }
        }
      }
    }, [isActive, isVisible]);

    useImperativeHandle(ref, () => ({
      clear: () => {
        clearPersistedTerminalBuffer(tabId);
        termRef.current?.clear();
      },
      copyAll: () => {
        const term = termRef.current;
        if (!term) return false;
        term.selectAll();
        const selection = term.getSelection();
        term.clearSelection();
        if (selection) {
          void navigator.clipboard.writeText(selection);
          return true;
        }
        return false;
      },
      restart: async (targetCwd?: string) => {
        const term = termRef.current;
        if (!term) return;
        const nextCwd = targetCwd ?? activeTargetCwdRef.current ?? workspacePath;
        activeTargetCwdRef.current = nextCwd;
        generationRef.current += 1;
        cleanupListenersRef.current?.();
        cleanupListenersRef.current = null;
        const sid = ptySessionIdRef.current;
        if (sid) {
          if (desktopBridge.isElectron) {
            void desktopBridge.terminalClose({ sessionId: sid });
          } else {
            void postRemoteInput({ sessionId: sid, action: 'terminate' });
            eventSourceRef.current?.close();
            eventSourceRef.current = null;
          }
          ptySessionIdRef.current = null;
        }
        clearPersistedTerminalBuffer(tabId);
        term.clear();
        if (desktopBridge.isElectron) {
          await startElectronSession(term, nextCwd);
        } else {
          startRemoteGatewaySession(term, `web_term_${tabId}_${Date.now()}`, nextCwd);
        }
      },
    }));

    return (
      <div
        className={isActive ? 'w-full h-full overflow-hidden select-text' : 'hidden'}
        ref={containerRef}
        data-testid={`terminal-instance-${tabId}`}
      />
    );
  },
);

TerminalInstanceView.displayName = 'TerminalInstanceView';

export interface TerminalPaneProps {
  readonly isVisible?: boolean;
}

export const TerminalPane: React.FC<TerminalPaneProps> = ({ isVisible = true }) => {
  const t = useTranslator();
  const activeWorkspace = useStore(activeWorkspaceStore);
  const pendingTerminalCwd = useStore(pendingTerminalCwdStore);
  const terminalFontPreference = useStore(terminalFontFamilyStore);
  const terminalFontFamily = resolveTerminalFontFamily(terminalFontPreference);
  const nextIndexRef = useRef(2);
  const instanceRefs = useRef<Map<string, TerminalInstanceHandle>>(new Map());
  const previousWorkspacePathRef = useRef(activeWorkspace.path);

  const [tabs, setTabs] = useState<readonly TerminalTabDescriptor[]>(() => [
    {
      tabId: 'term-1',
      index: 1,
      shell: desktopBridge.isElectron ? 'powershell' : 'gateway',
      cwd: pendingTerminalCwd ?? activeWorkspace.path ?? '',
      isReady: false,
      isDegraded: false,
      transport: 'pty',
      statusMessage: '',
    },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('term-1');
  const [isCopied, setIsCopied] = useState(false);

  const handleMetaChange = useCallback((tabId: string, patch: TerminalMetaPatch) => {
    setTabs((prev) => prev.map((tab) => (tab.tabId === tabId ? { ...tab, ...patch } : tab)));
  }, []);

  useEffect(() => {
    if (!pendingTerminalCwd) return;
    const targetCwd = pendingTerminalCwd;
    pendingTerminalCwdStore.set(null);
    setTabs((prev) =>
      prev.map((tab) =>
        tab.tabId === activeTabId && tab.cwd !== targetCwd
          ? { ...tab, cwd: targetCwd, isReady: false, isDegraded: false, statusMessage: '' }
          : tab,
      ),
    );
  }, [activeTabId, pendingTerminalCwd]);

  useEffect(() => {
    const nextCwd = activeWorkspace.path || '';
    if (previousWorkspacePathRef.current === nextCwd) return;
    previousWorkspacePathRef.current = nextCwd;
    setTabs((prev) =>
      prev.map((tab) =>
        tab.tabId === activeTabId
          ? { ...tab, cwd: nextCwd, isReady: false, isDegraded: false, statusMessage: '' }
          : tab,
      ),
    );
  }, [activeTabId, activeWorkspace.path]);

  const handleAddTab = () => {
    const idx = nextIndexRef.current++;
    const newId = `term-${idx}-${Date.now().toString(36)}`;
    const newTab: TerminalTabDescriptor = {
      tabId: newId,
      index: idx,
      shell: desktopBridge.isElectron ? 'powershell' : 'gateway',
      cwd: activeWorkspace.path || '',
      isReady: false,
      isDegraded: false,
      transport: 'pty',
      statusMessage: '',
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newId);
  };

  const handleCloseTab = (targetId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setTabs((prev) => {
      const remaining = prev.filter((item) => item.tabId !== targetId);
      if (remaining.length === 0) {
        const idx = nextIndexRef.current++;
        const freshId = `term-${idx}-${Date.now().toString(36)}`;
        const freshTab: TerminalTabDescriptor = {
          tabId: freshId,
          index: idx,
          shell: desktopBridge.isElectron ? 'powershell' : 'gateway',
          cwd: activeWorkspace.path || '',
          isReady: false,
          isDegraded: false,
          transport: 'pty',
          statusMessage: '',
        };
        setActiveTabId(freshId);
        return [freshTab];
      }
      if (activeTabId === targetId) {
        setActiveTabId(remaining[remaining.length - 1]!.tabId);
      }
      return remaining;
    });
  };

  const activeTab = tabs.find((tab) => tab.tabId === activeTabId) ?? tabs[0];
  const shortCwd = (activeTab?.cwd || '').split(/[\\/]/).filter(Boolean).slice(-2).join('/');

  const handleCopyAll = () => {
    const handle = instanceRefs.current.get(activeTabId);
    if (handle?.copyAll()) {
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  const handleClear = () => {
    instanceRefs.current.get(activeTabId)?.clear();
  };

  const handleRestart = () => {
    void instanceRefs.current.get(activeTabId)?.restart();
  };

  return (
    <div className="flex-1 flex flex-col bg-zv-canvas overflow-hidden select-none h-full">
      {/* Multi-Tab Strip */}
      <div className="h-9 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center justify-between gap-2 shrink-0 overflow-hidden">
        <div className="flex items-center gap-1 min-w-0 flex-1">
          <div className="flex items-center gap-1 min-w-0 overflow-x-auto scrollbar-none">
            {tabs.map((tab) => {
              const isTabActive = tab.tabId === activeTabId;
              return (
                <div
                  key={tab.tabId}
                  data-testid={`terminal-tab-${tab.tabId}`}
                  onClick={() => setActiveTabId(tab.tabId)}
                  title={tab.statusMessage || tab.cwd || tab.shell}
                  className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors shrink-0 ${
                    isTabActive
                      ? 'bg-zv-raised text-zv-primary'
                      : 'bg-transparent text-zv-muted hover:bg-zv-hover/70 hover:text-zv-primary'
                  }`}
                >
                  {tab.isReady ? (
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        tab.isDegraded ? 'bg-zv-warning-solid' : 'bg-zv-success-solid'
                      }`}
                    />
                  ) : (
                    <IconTerminal size={12} stroke={1.4} className="text-zv-muted shrink-0" />
                  )}
                  <span className="text-[11px] truncate">
                    {t('common.terminal')} {tab.index}
                  </span>
                  {tab.isReady && tab.isDegraded && (
                    <span
                      data-testid={
                        tab.tabId === activeTabId
                          ? 'terminal-transport-badge'
                          : `terminal-transport-badge-${tab.tabId}`
                      }
                      className="px-1 rounded bg-zv-warning-soft text-zv-warning text-[9px] uppercase"
                    >
                      {tab.transport}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => handleCloseTab(tab.tabId, e)}
                    className="p-0.5 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    title={t('terminal.closeTab')}
                    aria-label={t('terminal.closeTab')}
                  >
                    <IconX size={10} stroke={1.4} />
                  </button>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="terminal-new-tab-btn"
            onClick={handleAddTab}
            className="p-1 rounded-md hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer shrink-0"
            title={t('terminal.newTab')}
            aria-label={t('terminal.newTab')}
          >
            <IconPlus size={14} stroke={1.5} />
          </button>
        </div>

        {/* Right: Minimalist Icon Actions */}
        <div className="flex items-center gap-0.5 shrink-0">
          {shortCwd && (
            <div className="hidden xl:flex items-center gap-1 text-zv-muted/80 text-[10px] font-mono mr-1.5">
              <IconFolder size={11} stroke={1.5} className="shrink-0" />
              <span className="truncate max-w-[100px]" title={activeTab?.cwd}>
                {shortCwd}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => openRightPaneTab('watches')}
            data-testid="terminal-open-watches-btn"
            className="flex items-center gap-1 px-1.5 py-1 rounded-md hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer text-[11px]"
            title={t('terminal.openWatches')}
            aria-label={t('terminal.openWatches')}
          >
            <IconActivity size={13} stroke={1.5} />
            <span className="hidden sm:inline">{t('terminal.autoRunLabel')}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyAll}
            className="p-1 rounded-md hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
            title={isCopied ? t('action.copied') : t('action.copy')}
            aria-label={t('action.copy')}
          >
            {isCopied ? <IconCheck size={14} stroke={1.5} className="text-zv-success" /> : <IconCopy size={14} stroke={1.5} />}
          </button>

          <button
            type="button"
            data-testid="terminal-clear-btn"
            onClick={handleClear}
            className="p-1 rounded-md hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
            title={t('action.cancel')}
            aria-label={t('onboarding.shell.clearSearchLabel')}
          >
            <IconTrash size={14} stroke={1.5} />
          </button>

          <button
            type="button"
            data-testid="terminal-restart-btn"
            onClick={handleRestart}
            className="p-1 rounded-md hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
            title={t('action.reload')}
            aria-label={t('action.reload')}
          >
            <IconRefresh size={14} stroke={1.5} />
          </button>
        </div>
      </div>

      {/* Real XTerm Instances Container (keeps all tab buffers alive) */}
      <div className="flex-1 min-h-0 p-2 overflow-hidden bg-zv-canvas relative">
        {activeTab?.statusMessage && !activeTab.isReady && (
          <div
            data-testid="terminal-status"
            className="absolute inset-0 z-10 flex items-center justify-center bg-zv-canvas text-[12px] text-zv-muted"
          >
            {activeTab.statusMessage}
          </div>
        )}
        {tabs.map((tab) => (
          <TerminalInstanceView
            key={tab.tabId}
            tabId={tab.tabId}
            isActive={tab.tabId === activeTabId}
            isVisible={isVisible}
            workspacePath={tab.cwd}
            fontFamily={terminalFontFamily}
            onMetaChange={handleMetaChange}
            ref={(instance) => {
              if (instance) {
                instanceRefs.current.set(tab.tabId, instance);
              } else {
                instanceRefs.current.delete(tab.tabId);
              }
            }}
          />
        ))}
      </div>
    </div>
  );
};
