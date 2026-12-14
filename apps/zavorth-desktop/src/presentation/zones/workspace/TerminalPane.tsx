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
  IconLock,
  IconLockOpen,
  IconUpload,
} from '@tabler/icons-react';
import { atom } from 'nanostores';
import { useStore } from '@nanostores/react';

export const $terminalHumanOnlyLocked = atom<boolean>(false);
export const pendingTerminalCommandStore = atom<string | null>(null);
import { ZAVORTH_PALETTE, resolveTokenColor, useTranslator } from '@zavorth/ui';
import { activeWorkspaceStore, pendingTerminalCwdStore } from '@/core/session/SessionBus';
import {
  resolveTerminalFontFamily,
  terminalFontFamilyStore,
} from '@/core/settings/DomainRuntimeConsumers';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { middleClickHandlers } from '@/core/input/middleClick';
import {
  resolveGatewayAuthToken,
  resolveGatewayHttpOrigin,
} from '@/core/gateway/gatewayHttpClient';
import { openRightPaneTab } from '@/core/workspace/workspaceLayoutStorage';
import {
  appendTerminalScrollback,
  clearTerminalScrollback,
  flushTerminalScrollback,
  readTerminalScrollback,
} from '@/core/workspace/terminalScrollbackStore';
import { TerminalFailureBanner } from './TerminalFailureBanner';
import { reportTerminalFailure } from '@/core/workspace/terminalFailureStore';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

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

interface TerminalTabDescriptor {
  readonly tabId: string;
  readonly index: number;
  readonly shell: string;
  readonly cwd: string;
  readonly isReady: boolean;
  readonly statusMessage: string;
  readonly transport?: 'pty' | 'pipe';
  readonly degraded?: boolean;
}

/** Safely quotes dropped file paths for PowerShell or POSIX shells. */
export function formatDroppedPathsForShell(
  paths: readonly string[],
  shellHint = '',
): string {
  const isPowerShell = shellHint.toLowerCase().includes('powershell') || shellHint.toLowerCase().includes('pwsh');
  return paths
    .map((raw) => raw.trim())
    .filter((item) => item.length > 0)
    .map((item) => {
      if (!/[\s'"`$&|;<>(){}[\]*?!#]/.test(item)) {
        return item;
      }
      if (isPowerShell) {
        return `'${item.replace(/'/g, "''")}'`;
      }
      return `'${item.replace(/'/g, "'\\''")}'`;
    })
    .join(' ');
}

interface TerminalInstanceHandle {
  clear: () => void;
  copyAll: () => boolean;
  restart: () => Promise<void>;
  writeInput: (data: string) => void;
}

interface TerminalInstanceProps {
  readonly tabId: string;
  readonly isActive: boolean;
  readonly isVisible: boolean;
  readonly workspacePath: string;
  readonly onMetaChange: (
    tabId: string,
    patch: Partial<Pick<TerminalTabDescriptor, 'shell' | 'cwd' | 'isReady' | 'statusMessage' | 'transport' | 'degraded'>>,
  ) => void;
}

const TerminalInstanceView = forwardRef<TerminalInstanceHandle, TerminalInstanceProps>(
  ({ tabId, isActive, isVisible, workspacePath, onMetaChange }, ref) => {
    const t = useTranslator();
    const containerRef = useRef<HTMLDivElement | null>(null);
    const termRef = useRef<Terminal | null>(null);
    const fitAddonRef = useRef<FitAddon | null>(null);
    const ptySessionIdRef = useRef<string | null>(null);
    const eventSourceRef = useRef<EventSource | null>(null);
    const startSeqRef = useRef(0);
    const unmountedRef = useRef(false);
    const cleanupListenersRef = useRef<(() => void) | null>(null);
    const latestWorkspacePathRef = useRef(workspacePath);
    latestWorkspacePathRef.current = workspacePath;

    const startRemoteGatewaySession = useCallback(
      (term: Terminal, targetSessionId: string) => {
        const base = resolveGatewayHttpOrigin();
        const token = resolveGatewayAuthToken();
        const params = new URLSearchParams({
          sessionId: targetSessionId,
          cols: String(term.cols || 80),
          rows: String(term.rows || 24),
        });
        if (latestWorkspacePathRef.current) {
          params.set('cwd', latestWorkspacePathRef.current);
        }
        if (token) {
          params.set('token', token);
        }

        onMetaChange(tabId, {
          isReady: false,
          shell: 'gateway',
          statusMessage: t('terminal.remoteConnecting'),
        });

        const restoredRemote = readTerminalScrollback(tabId);
        if (restoredRemote) {
          term.write(restoredRemote);
        }

        const streamUrl = `${base}/api/system/terminal/stream?${params.toString()}`;
        const es = new EventSource(streamUrl);
        eventSourceRef.current = es;
        ptySessionIdRef.current = targetSessionId;

        es.onmessage = (event) => {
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
                shell: payload.shell || 'shell',
                cwd: payload.cwd || latestWorkspacePathRef.current || '',
                statusMessage: t('terminal.remoteConnected'),
              });
            } else if (payload.type === 'output' && typeof payload.chunk === 'string') {
              appendTerminalScrollback(tabId, payload.chunk);
              term.write(payload.chunk);
            }
          } catch (error) { rendererLogger.debug('ignore malformed event frames', error); }
        };

        es.onerror = () => {
          onMetaChange(tabId, {
            isReady: false,
            statusMessage: t('terminal.remoteDisconnected'),
          });
        };
      },
      [onMetaChange, t, tabId],
    );

    const postRemoteInput = useCallback(
      async (body: Record<string, unknown>) => {
        const base = resolveGatewayHttpOrigin();
        const token = resolveGatewayAuthToken();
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
        } catch (error) { rendererLogger.debug('surface handled by SSE error state', error); }
      },
      [],
    );

    const closeActiveElectronSession = useCallback(() => {
      cleanupListenersRef.current?.();
      cleanupListenersRef.current = null;
      const sid = ptySessionIdRef.current;
      if (sid) {
        ptySessionIdRef.current = null;
        void desktopBridge.terminalClose({ sessionId: sid });
      }
    }, []);

    const startElectronSession = useCallback(
      async (term: Terminal, cwdOverride?: string) => {
        const seq = ++startSeqRef.current;
        closeActiveElectronSession();
        const targetCwd = cwdOverride !== undefined ? cwdOverride : latestWorkspacePathRef.current;
        try {
          const result = await desktopBridge.terminalStart({
            cwd: targetCwd || undefined,
            cols: term.cols || 80,
            rows: term.rows || 24,
          });
          if (!result?.sessionId) {
            return;
          }
          if (unmountedRef.current || seq !== startSeqRef.current) {
            void desktopBridge.terminalClose({ sessionId: result.sessionId });
            return;
          }
          ptySessionIdRef.current = result.sessionId;
          onMetaChange(tabId, {
            shell: result.shell,
            cwd: result.cwd,
            isReady: true,
            transport: result.transport,
            degraded: result.degraded,
            statusMessage: '',
          });

          const unsubData = desktopBridge.onTerminalData(result.sessionId, (data) => {
            appendTerminalScrollback(tabId, data);
            term.write(data);
          });
          const unsubExit = desktopBridge.onTerminalExit(result.sessionId, (code) => {
            term.writeln(`\r\n\x1b[90m[Process exited with code ${code}]\x1b[0m\r\n`);
            if (code !== 0) {
              reportTerminalFailure({
                exitCode: code,
                excerpt: readTerminalScrollback(tabId).slice(-1500),
                cwd: result.cwd,
              });
            }
            onMetaChange(tabId, { isReady: false });
          });

          cleanupListenersRef.current = () => {
            unsubData();
            unsubExit();
          };

          // Flush anything the shell printed before these listeners mounted.
          void desktopBridge.terminalAttach(result.sessionId).catch(() => undefined);
        } catch (err) {
          if (unmountedRef.current || seq !== startSeqRef.current) return;
          rendererLogger.debug('Terminal PTY startup failed:', err);
          term.writeln('\r\n\x1b[31mCould not start terminal session.\x1b[0m\r\n');
          onMetaChange(tabId, { isReady: false });
        }
      },
      [closeActiveElectronSession, onMetaChange, tabId],
    );

      const terminalFontPreference = useStore(terminalFontFamilyStore);
      const terminalFontFamily = resolveTerminalFontFamily(terminalFontPreference);
      const initialFontFamilyRef = useRef(terminalFontFamily);

      useEffect(() => {
        if (!termRef.current) return;
        if (termRef.current.options.fontFamily !== terminalFontFamily) {
          termRef.current.options.fontFamily = terminalFontFamily;
          try {
            fitAddonRef.current?.fit();
          } catch (error) { rendererLogger.debug('ignore fit error when hidden', error); }
        }
      }, [terminalFontFamily]);

      useEffect(() => {
        if (!containerRef.current) return;
        unmountedRef.current = false;

        const term = new Terminal({
          cursorBlink: true,
          fontSize: 12,
          fontFamily: initialFontFamilyRef.current,
          lineHeight: 1.35,
          convertEol: true,
          theme: buildTerminalTheme(),
        });

      const fitAddon = new FitAddon();
      term.loadAddon(fitAddon);
      term.open(containerRef.current);
      try {
        fitAddon.fit();
      } catch (error) { rendererLogger.debug('container may start hidden', error); }

      termRef.current = term;
      fitAddonRef.current = fitAddon;

      const restoredScrollback = readTerminalScrollback(tabId);
      if (restoredScrollback) {
        term.write(restoredScrollback);
      }

      if (desktopBridge.isElectron) {
        void startElectronSession(term, latestWorkspacePathRef.current);
      } else {
        startRemoteGatewaySession(term, tabId);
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
            void desktopBridge.terminalResize({ sessionId: sid, cols: term.cols, rows: term.rows });
          } else {
            void postRemoteInput({ sessionId: sid, action: 'resize', cols: term.cols, rows: term.rows });
          }
        } catch (error) { rendererLogger.debug('ignore transient resize error', error); }
      });

      resizeObserver.observe(containerRef.current);

      return () => {
        unmountedRef.current = true;
        startSeqRef.current += 1;
        flushTerminalScrollback(tabId);
        resizeObserver.disconnect();
        dataDisposable?.dispose?.();
        closeActiveElectronSession();
        if (eventSourceRef.current) {
          eventSourceRef.current.close();
          eventSourceRef.current = null;
        }
        term.dispose();
        termRef.current = null;
        fitAddonRef.current = null;
      };
    }, [closeActiveElectronSession, postRemoteInput, startElectronSession, startRemoteGatewaySession, tabId]);

    const prevStartedCwdRef = useRef(workspacePath);
    useEffect(() => {
      if (prevStartedCwdRef.current === workspacePath) return;
      prevStartedCwdRef.current = workspacePath;
      if (!termRef.current) return;
      if (desktopBridge.isElectron) {
        void startElectronSession(termRef.current, workspacePath);
      } else {
        startRemoteGatewaySession(termRef.current, tabId);
      }
    }, [startElectronSession, startRemoteGatewaySession, tabId, workspacePath]);

    useEffect(() => {
      if (isActive && isVisible && fitAddonRef.current && containerRef.current) {
        if (containerRef.current.clientWidth > 0 && containerRef.current.clientHeight > 0) {
          try {
            fitAddonRef.current.fit();
          } catch (error) { rendererLogger.debug('ignore', error); }
        }
      }
    }, [isActive, isVisible]);

    useImperativeHandle(ref, () => ({
      clear: () => {
        clearTerminalScrollback(tabId);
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
      restart: async () => {
        const term = termRef.current;
        if (!term) return;
        term.clear();
        if (desktopBridge.isElectron) {
          await startElectronSession(term, latestWorkspacePathRef.current);
        } else {
          const sid = ptySessionIdRef.current;
          if (sid) {
            await postRemoteInput({ sessionId: sid, action: 'terminate' });
            eventSourceRef.current?.close();
            eventSourceRef.current = null;
            ptySessionIdRef.current = null;
          }
          startRemoteGatewaySession(term, `web_term_${tabId}_${Date.now()}`);
        }
      },
      writeInput: (data: string) => {
        const sid = ptySessionIdRef.current;
        if (!sid || !data) return;
        if (desktopBridge.isElectron) {
          void desktopBridge.terminalWrite({ sessionId: sid, data });
        } else {
          void postRemoteInput({ sessionId: sid, data });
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
  readonly hideHeader?: boolean;
}

export const TerminalPane: React.FC<TerminalPaneProps> = ({ isVisible = true, hideHeader = false }) => {
  const t = useTranslator();
  const activeWorkspace = useStore(activeWorkspaceStore);
  const pendingCwd = useStore(pendingTerminalCwdStore);
  const pendingCommand = useStore(pendingTerminalCommandStore);
  const isHumanOnlyLocked = useStore($terminalHumanOnlyLocked);
  const nextIndexRef = useRef(2);
  const instanceRefs = useRef<Map<string, TerminalInstanceHandle>>(new Map());
  const workspacePath = activeWorkspace?.path || '';
  const prevWorkspacePathRef = useRef(workspacePath);

  const [targetCwd, setTargetCwd] = useState<string>(() => {
    const queued = pendingTerminalCwdStore.get();
    if (queued) {
      pendingTerminalCwdStore.set(null);
      return queued;
    }
    return workspacePath;
  });

  useEffect(() => {
    if (!pendingCwd) return;
    pendingTerminalCwdStore.set(null);
    setTargetCwd(pendingCwd);
  }, [pendingCwd]);

  useEffect(() => {
    if (prevWorkspacePathRef.current === workspacePath) return;
    prevWorkspacePathRef.current = workspacePath;
    if (workspacePath) {
      setTargetCwd(workspacePath);
    }
  }, [workspacePath]);

  const [tabs, setTabs] = useState<readonly TerminalTabDescriptor[]>(() => [
    {
      tabId: 'term-1',
      index: 1,
      shell: desktopBridge.isElectron ? 'powershell' : 'gateway',
      cwd: targetCwd,
      isReady: false,
      statusMessage: '',
    },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('term-1');
  const [isCopied, setIsCopied] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    if (!pendingCommand) return;
    pendingTerminalCommandStore.set(null);
    instanceRefs.current.get(activeTabId)?.writeInput(`${pendingCommand}\r`);
  }, [activeTabId, pendingCommand]);

  const handleMetaChange = useCallback(
    (
      tabId: string,
      patch: Partial<Pick<TerminalTabDescriptor, 'shell' | 'cwd' | 'isReady' | 'statusMessage' | 'transport' | 'degraded'>>,
    ) => {
      setTabs((prev) => prev.map((tab) => (tab.tabId === tabId ? { ...tab, ...patch } : tab)));
    },
    [],
  );

  const handleAddTab = () => {
    const idx = nextIndexRef.current++;
    const newId = `term-${idx}-${Date.now().toString(36)}`;
    const newTab: TerminalTabDescriptor = {
      tabId: newId,
      index: idx,
      shell: desktopBridge.isElectron ? 'powershell' : 'gateway',
      cwd: targetCwd,
      isReady: false,
      statusMessage: '',
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newId);
  };

  const handleCloseTab = (targetId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setTabs((prev) => {
      const remaining = prev.filter((item) => item.tabId !== targetId);
      if (remaining.length === 0) {
        const idx = nextIndexRef.current++;
        const freshId = `term-${idx}-${Date.now().toString(36)}`;
        const freshTab: TerminalTabDescriptor = {
          tabId: freshId,
          index: idx,
          shell: desktopBridge.isElectron ? 'powershell' : 'gateway',
          cwd: targetCwd,
          isReady: false,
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

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setIsDragOver(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length === 0) return;
    const rawPaths = files.map((file) => {
      const electronFile = file as File & { readonly path?: string };
      return electronFile.path && electronFile.path.length > 0 ? electronFile.path : file.name;
    });
    const formatted = formatDroppedPathsForShell(rawPaths, activeTab?.shell);
    if (!formatted) return;
    instanceRefs.current.get(activeTabId)?.writeInput(`${formatted} `);
  };

  return (
    <div className="flex-1 flex flex-col bg-[#141414] overflow-hidden select-none h-full">
      {/* Multi-Tab Strip */}
      {!hideHeader && (
      <div className="h-9 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center justify-between gap-2 shrink-0 overflow-hidden">
        <div className="flex items-center gap-1 min-w-0 flex-1">
          <div className="flex items-center gap-1 min-w-0 overflow-x-auto scrollbar-none">
            {tabs.map((tab) => {
              const isTabActive = tab.tabId === activeTabId;
              return (
                <div
                  key={tab.tabId}
                  data-testid={`terminal-tab-${tab.tabId}`}
                  {...middleClickHandlers(() => handleCloseTab(tab.tabId))}
                  onClick={() => setActiveTabId(tab.tabId)}
                  title={tab.statusMessage || tab.cwd || tab.shell}
                  className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors shrink-0 ${
                    isTabActive
                      ? 'bg-zv-raised text-zv-primary'
                      : 'bg-transparent text-zv-muted hover:bg-zv-hover/70 hover:text-zv-primary'
                  }`}
                >
                  {tab.isReady ? (
                    <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-zv-success-solid" />
                  ) : (
                    <IconTerminal size={12} stroke={1.4} className="text-zv-muted shrink-0" />
                  )}
                  <span className="text-[11px] truncate">
                    {t('common.terminal')} {tab.index}
                  </span>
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
          {activeTab?.transport && (activeTab.degraded || activeTab.transport === 'pipe') && (
            <span
              data-testid="terminal-transport-badge"
              className="px-1.5 py-0.5 rounded bg-zv-raised border border-zv-line text-[10px] font-mono text-zv-muted mr-1"
            >
              {activeTab.transport}
            </span>
          )}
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
            onClick={() => $terminalHumanOnlyLocked.set(!$terminalHumanOnlyLocked.get())}
            data-testid="terminal-human-only-toggle"
            className={`flex items-center gap-1 px-1.5 py-1 rounded-md border transition-colors cursor-pointer text-[11px] ${
              isHumanOnlyLocked
                ? 'bg-zv-accent-soft text-zv-accent border-zv-line-accent'
                : 'border-transparent hover:bg-zv-hover text-zv-muted hover:text-zv-primary'
            }`}
            title={t('terminal.humanOnlyLabel')}
            aria-label={t('terminal.humanOnlyLabel')}
          >
            {isHumanOnlyLocked ? (
              <IconLock size={13} stroke={1.6} />
            ) : (
              <IconLockOpen size={13} stroke={1.5} />
            )}
            <span className="hidden md:inline">{t('terminal.humanOnlyShort')}</span>
          </button>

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
      )}

      <TerminalFailureBanner />

      {/* Real XTerm Instances Container (keeps all tab buffers alive) */}
      {desktopBridge.isElectron ? (
        <div
          className="flex-1 min-h-0 p-2 overflow-hidden bg-[#141414] relative"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          data-testid="terminal-drop-zone"
        >
          {tabs.map((tab) => (
            <TerminalInstanceView
              key={tab.tabId}
              tabId={tab.tabId}
              isActive={tab.tabId === activeTabId}
              isVisible={isVisible}
              workspacePath={targetCwd}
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

          {isDragOver && (
            <div
              data-testid="terminal-drop-overlay"
              className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-zv-accent bg-zv-canvas/90 backdrop-blur-xs text-center p-4"
            >
              <IconUpload size={22} className="text-zv-accent" />
              <p className="m-0 text-xs font-semibold text-zv-primary">
                {t('terminal.dropFilesTitle')}
              </p>
              <p className="m-0 text-[11px] text-zv-muted">
                {t('terminal.dropFilesSub')}
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-zv-muted">
          <IconTerminal size={36} className="text-zv-disabled mb-2" />
          <p className="text-[12px] font-medium text-zv-secondary">{t('common.terminal')}</p>
          <p className="text-[11px] text-zv-disabled mt-0.5">{t('statusbar.state.unavailable')}</p>
        </div>
      )}
    </div>
  );
};
