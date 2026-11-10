import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconWorld,
  IconTerminal2,
  IconCode,
  IconLayoutSidebar,
  IconArrowLeft,
  IconArrowRight,
  IconRefresh,
  IconExternalLink,
  IconArrowsMaximize,
  IconX,
  IconPlus,
  IconLayoutColumns,
  IconCrosshair,
  IconDots,
  IconCheck,
  IconRotate2,
  IconFileDiff,
  IconDeviceDesktop,
  IconFolder,
  IconGitBranch,
} from '@tabler/icons-react';
import {
  attachPickedElement,
  pickedElementStore,
  type PickedElement,
  executeTerminalCommand,
  activeWorkspaceStore,
} from '@/core/session/SessionBus';
import {
  studioStateStore,
  rollbackFileChange,
} from '@/core/studio/StudioGateway';
import { FilesPane } from './FilesPane';
import { ChangesPane } from './ChangesPane';

export type RightRailTab = 'feed' | 'files' | 'changes' | 'terminal' | 'studio' | 'session';

export interface DevPreviewPaneProps {
  readonly activeTab?: RightRailTab;
  readonly onTabChange?: (tab: RightRailTab) => void;
  readonly onClose?: () => void;
  readonly onToggleSplit?: () => void;
  readonly onToggleExpand?: () => void;
  readonly isMaximized?: boolean;
}

interface FeedRow {
  readonly id: string;
  readonly symbol: string;
  readonly price: string;
  readonly change: string;
  readonly isPositive: boolean;
  readonly volume: string;
}

const INITIAL_FEED_DATA: readonly FeedRow[] = [
  { id: 'winfut', symbol: 'WINFUT', price: '170.720', change: '+0.84%', isPositive: true, volume: '1.2B' },
  { id: 'wdofut', symbol: 'WDOFUT', price: '5.529', change: '-0.32%', isPositive: false, volume: '850M' },
  { id: 'petr4', symbol: 'PETR4', price: '45,36', change: '+1.15%', isPositive: true, volume: '620M' },
  { id: 'vale3', symbol: 'VALE3', price: '64,04', change: '-0.45%', isPositive: false, volume: '410M' },
  { id: 'itub4', symbol: 'ITUB4', price: '36,80', change: '+0.22%', isPositive: true, volume: '330M' },
  { id: 'bbas3', symbol: 'BBAS3', price: '28,45', change: '+0.60%', isPositive: true, volume: '290M' },
];

export const DevPreviewPane: React.FC<DevPreviewPaneProps> = ({
  activeTab = 'files',
  onTabChange,
  onClose,
  onToggleSplit,
  onToggleExpand,
  isMaximized = false,
}) => {
  const [currentTab, setCurrentTab] = useState<RightRailTab>(activeTab);

  React.useEffect(() => {
    setCurrentTab(activeTab);
  }, [activeTab]);
  const [url, setUrl] = useState('http://localhost:5174/feed');
  const [isPicking, setIsPicking] = useState(false);
  const [hoveredElement, setHoveredElement] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Terminal state
  const activeWorkspace = useStore(activeWorkspaceStore);
  const [terminalHistory, setTerminalHistory] = useState<string[]>([
    'Zavorth Sovereign Console [PowerShell Host Execution]',
    `Directory: ${activeWorkspace.path || 'C:\\DEV WORKSPACE'}`,
    'Ready. Type any shell command (e.g. dir, git status, git diff, npm test)...',
  ]);
  const [terminalInput, setTerminalInput] = useState('');

  // Studio state
  const studioState = useStore(studioStateStore);
  const [isRollingBack, setIsRollingBack] = useState(false);

  const setTab = (tab: RightRailTab) => {
    setCurrentTab(tab);
    onTabChange?.(tab);
  };

  const handlePick = (row: FeedRow) => {
    if (!isPicking) return;
    const element: PickedElement = {
      id: row.id,
      selector: `tr#${row.id}.feed-row`,
      tag: 'tr',
      text: `${row.symbol} · ${row.price} (${row.change})`,
      summary: `Feed Quantitativo > ${row.symbol}`,
    };
    attachPickedElement(element);
    setIsPicking(false);
    setHoveredElement(null);
    setToastMessage(`Element picked: ${element.selector}`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleTerminalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = terminalInput.trim();
    if (!cmd) return;

    if (cmd === 'clear' || cmd === 'cls') {
      setTerminalHistory([]);
      setTerminalInput('');
      return;
    }

    const promptLine = `PS ${activeWorkspace.path || 'C:\\DEV WORKSPACE'}> ${cmd}`;
    setTerminalHistory((prev) => [...prev, promptLine]);
    setTerminalInput('');

    const res = await executeTerminalCommand(cmd, activeWorkspace.path);
    setTerminalHistory((prev) => {
      const outputLines: string[] = [];
      if (res.stdout) {
        outputLines.push(...res.stdout.trimEnd().split('\n'));
      }
      if (res.stderr) {
        outputLines.push(...res.stderr.trimEnd().split('\n'));
      }
      if (outputLines.length === 0 && res.exitCode === 0) {
        outputLines.push('');
      } else if (res.exitCode !== 0 && !res.stderr) {
        outputLines.push(`[Process failed with exit code ${res.exitCode}]`);
      }
      return [...prev, ...outputLines];
    });
  };

  const handleRollback = async () => {
    if (!studioState.activeFile) return;
    setIsRollingBack(true);
    await rollbackFileChange(studioState.activeFile);
    setIsRollingBack(false);
    setToastMessage(`Changes rolled back for ${studioState.activeFile}`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  return (
    <div className="h-full flex flex-col bg-[#161519] select-none text-[12px] overflow-hidden relative">
      {/* Toast Notification (Refined Minimalist Dark Charcoal Pill) */}
      {toastMessage && (
        <div className="absolute top-10 right-4 z-50 px-3 py-1.5 rounded-full bg-[#18171f]/95 backdrop-blur-md border border-[#2b2a38] text-[#e0deeb] text-[11px] shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-top-2 duration-200">
          <IconCheck size={12} className="text-[#a09dae]" />
          <span className="font-medium">{toastMessage}</span>
        </div>
      )}

      {/* Top Tab Bar (Harness Studio app-dark.png Exact) */}
      <div className="h-8 px-2 bg-[#141316] border-b border-[#23222a] flex items-center justify-between shrink-0">
        {/* Tab Group */}
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
          {/* Tab 1: Files */}
          <button
            type="button"
            onClick={() => setTab('files')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'files'
                ? 'bg-[#1e1d24] text-[#ededef] border-t border-x border-[#2c2b36]'
                : 'text-[#8e8b9d] hover:bg-[#191820] hover:text-[#ededef]'
            }`}
          >
            <IconFolder size={12} className={currentTab === 'files' ? 'text-[#388bfd]' : 'text-[#6c6978]'} />
            <span>Files</span>
          </button>

          {/* Tab 2: Changes */}
          <button
            type="button"
            onClick={() => setTab('changes')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'changes'
                ? 'bg-[#1e1d24] text-[#ededef] border-t border-x border-[#2c2b36]'
                : 'text-[#8e8b9d] hover:bg-[#191820] hover:text-[#ededef]'
            }`}
          >
            <IconGitBranch size={12} className={currentTab === 'changes' ? 'text-[#388bfd]' : 'text-[#6c6978]'} />
            <span>Changes</span>
          </button>

          {/* Tab 3: Browser */}
          <button
            type="button"
            onClick={() => setTab('feed')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'feed'
                ? 'bg-[#1e1d24] text-[#ededef] border-t border-x border-[#2c2b36]'
                : 'text-[#8e8b9d] hover:bg-[#191820] hover:text-[#ededef]'
            }`}
          >
            <IconWorld size={12} className={currentTab === 'feed' ? 'text-[#388bfd]' : 'text-[#6c6978]'} />
            <span>Browser</span>
          </button>

          {/* Tab 4: Terminal */}
          <button
            type="button"
            onClick={() => setTab('terminal')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'terminal'
                ? 'bg-[#1e1d24] text-[#ededef] border-t border-x border-[#2c2b36]'
                : 'text-[#8e8b9d] hover:bg-[#191820] hover:text-[#ededef]'
            }`}
          >
            <IconTerminal2 size={12} className={currentTab === 'terminal' ? 'text-[#388bfd]' : 'text-[#6c6978]'} />
            <span>Terminal</span>
          </button>

          {/* Tab 5: Zavorth Studio */}
          <button
            type="button"
            onClick={() => setTab('studio')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'studio'
                ? 'bg-[#1e1d24] text-[#ededef] border-t border-x border-[#2c2b36]'
                : 'text-[#8e8b9d] hover:bg-[#191820] hover:text-[#ededef]'
            }`}
          >
            <IconCode size={12} className={currentTab === 'studio' ? 'text-[#388bfd]' : 'text-[#6c6978]'} />
            <span>Studio</span>
          </button>

          {/* Tab 6: Session */}
          <button
            type="button"
            onClick={() => setTab('session')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'session'
                ? 'bg-[#1e1d24] text-[#ededef] border-t border-x border-[#2c2b36]'
                : 'text-[#8e8b9d] hover:bg-[#191820] hover:text-[#ededef]'
            }`}
          >
            <IconLayoutSidebar size={12} className={currentTab === 'session' ? 'text-[#388bfd]' : 'text-[#6c6978]'} />
            <span>Session</span>
          </button>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-0.5 text-[#6c6978]">
          <button
            type="button"
            onClick={onToggleSplit}
            className="p-1 hover:text-[#ededef] hover:bg-[#1e1d24] rounded cursor-pointer"
            title="Split pane"
          >
            <IconLayoutColumns size={12} />
          </button>
          <button
            type="button"
            className="p-1 hover:text-[#ededef] hover:bg-[#1e1d24] rounded cursor-pointer"
            title="More options"
          >
            <IconDots size={12} />
          </button>
          <button
            type="button"
            onClick={onToggleExpand}
            className={`p-1 hover:text-[#ededef] hover:bg-[#1e1d24] rounded cursor-pointer ${
              isMaximized ? 'text-[#388bfd]' : ''
            }`}
            title={isMaximized ? 'Restore width' : 'Maximize width'}
          >
            <IconArrowsMaximize size={12} />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 hover:text-[#ededef] hover:bg-[#1e1d24] rounded cursor-pointer"
              title="Close panel"
            >
              <IconX size={12} />
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB: FILES (Workspace File Explorer & Code Viewer)                   */}
      {/* ===================================================================== */}
      {currentTab === 'files' && <FilesPane />}

      {/* ===================================================================== */}
      {/* TAB: CHANGES (Git Changes & Unified Diff Viewer)                      */}
      {/* ===================================================================== */}
      {currentTab === 'changes' && <ChangesPane />}

      {/* ===================================================================== */}
      {/* TAB: FEED QUANTITATIVO (DevPreview Browser + Element Picker)          */}
      {/* ===================================================================== */}
      {currentTab === 'feed' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Navigation URL Bar */}
          <div className="h-8 px-2.5 bg-[#18171d] border-b border-[#23222a] flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-0.5 text-[#6c6978]">
              <button type="button" className="p-1 hover:text-[#ededef] rounded transition-colors" title="Back">
                <IconArrowLeft size={12} />
              </button>
              <button type="button" className="p-1 hover:text-[#ededef] rounded transition-colors" title="Forward">
                <IconArrowRight size={12} />
              </button>
              <button type="button" className="p-1 hover:text-[#ededef] rounded transition-colors" title="Reload">
                <IconRefresh size={12} />
              </button>
            </div>

            {/* URL Input */}
            <div className="flex-1 h-6 bg-[#141317] border border-[#262530] rounded-md px-2 flex items-center justify-between text-[#ededef]">
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full bg-transparent border-0 outline-none font-mono text-[11px] text-[#c4c1d2] placeholder-[#646174]"
              />
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="text-[#6c6978] hover:text-[#ededef] p-0.5 ml-1 shrink-0"
                title="Open in external browser"
              >
                <IconExternalLink size={11} />
              </a>
            </div>

            {/* Element Picker (Harness Studio DevPreview Exact) */}
            <button
              type="button"
              onClick={() => setIsPicking(!isPicking)}
              className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                isPicking
                  ? 'bg-[#388bfd] text-white border-transparent shadow-md ring-2 ring-[#388bfd]/30'
                  : 'bg-[#1f1e26] text-[#8e8b9d] border-[#2c2b36] hover:text-[#ededef]'
              }`}
              title={isPicking ? 'Click an element to pick' : 'Pick an element on page for agent'}
            >
              <IconCrosshair size={11} />
              <span>{isPicking ? 'Picking...' : 'Pick'}</span>
            </button>
          </div>

          {/* Browser Viewport Canvas with Authentic Interactive Feed Table */}
          <div className="flex-1 bg-[#100f13] relative overflow-hidden flex flex-col p-3">
            <div className="w-full h-full rounded-lg border border-[#23222a] bg-[#141318] overflow-hidden flex flex-col shadow-inner">
              {/* Browser Internal Tab Header */}
              <div className="h-6 px-3 bg-[#18171d] border-b border-[#23222a] flex items-center justify-between text-[10.5px] text-[#6c6978]">
                <span className="font-mono text-[#a09da8]">localhost:5174/feed</span>
                <span className="text-[#a09dae] font-mono">● Connected · 200 OK</span>
              </div>

              {/* Feed Content */}
              <div className="flex-1 p-3 overflow-y-auto">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#23222a]">
                  <h3 className="text-[12px] font-semibold text-[#ededef]">Quantitative Market Feed</h3>
                  <span className="text-[10px] text-[#71717a] font-mono">Realtime</span>
                </div>

                <div className="flex flex-col gap-1">
                  {INITIAL_FEED_DATA.map((row) => {
                    const isHovered = hoveredElement === row.id && isPicking;
                    return (
                      <div
                        key={row.id}
                        onMouseEnter={() => isPicking && setHoveredElement(row.id)}
                        onMouseLeave={() => isPicking && setHoveredElement(null)}
                        onClick={() => handlePick(row)}
                        className={`px-2.5 py-1.5 rounded flex items-center justify-between transition-all ${
                          isPicking ? 'cursor-crosshair' : 'cursor-default'
                        } ${
                          isHovered
                            ? 'ring-1 ring-[#5e5b6e] bg-[#22212c] shadow-sm'
                            : 'hover:bg-[#1b1a22]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-medium text-[#ededef] text-[12px]">{row.symbol}</span>
                          <span className="text-[10px] text-[#71717a] font-mono">Vol {row.volume}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-[#f4f4f5] text-[12px]">{row.price}</span>
                          <span
                            className={`font-mono text-[11px] px-1.5 py-0.5 rounded ${
                              row.isPositive
                                ? 'text-[#a3e635] bg-[#a3e635]/10'
                                : 'text-[#f87171] bg-[#f87171]/10'
                            }`}
                          >
                            {row.change}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Floating Picker Tip */}
                {isPicking && (
                  <div className="mt-4 p-2 rounded-lg bg-[#16151c] border border-[#272635] text-[11px] text-[#9c99aa] flex items-center gap-2 animate-in fade-in duration-150">
                    <IconCrosshair size={13} className="text-[#ededef] shrink-0" />
                    <span>Click any element to attach it as context in composer.</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: TERMINAL (Authentic Host PowerShell / Shell Console) */}
      {/* ===================================================================== */}
      {currentTab === 'terminal' && (
        <div className="flex-1 flex flex-col bg-[#0e0d13] p-3 font-mono text-[11px] overflow-hidden select-text">
          <div className="flex-1 overflow-y-auto flex flex-col gap-0.5 text-[#b3b0c2] scrollbar-none pb-2 whitespace-pre-wrap">
            {terminalHistory.map((line, idx) => {
              const isPrompt = line.startsWith('PS ') || line.startsWith('$');
              const isError = line.toLowerCase().includes('error') || line.toLowerCase().includes('fatal:') || line.includes('failed with exit code');
              return (
                <div
                  key={idx}
                  className={`leading-relaxed ${
                    isPrompt
                      ? 'text-[#f4f4f6] font-semibold pt-1'
                      : isError
                      ? 'text-[#f87171]'
                      : 'text-[#9c99ad]'
                  }`}
                >
                  {line}
                </div>
              );
            })}
          </div>

          {/* Interactive Shell Prompt */}
          <form onSubmit={handleTerminalSubmit} className="pt-2 border-t border-[#212028] flex items-center gap-2">
            <span className="text-[#656376] font-semibold shrink-0 select-none">
              PS &gt;
            </span>
            <input
              type="text"
              value={terminalInput}
              onChange={(e) => setTerminalInput(e.target.value)}
              placeholder="Run command (e.g. dir, git status, git diff, node -v)..."
              className="flex-1 bg-transparent border-0 outline-none text-[#ededef] font-mono text-[11px] placeholder-[#4f4d5e]"
            />
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: ZAVORTH STUDIO (Code Viewer, Diffs & Rollbacks) */}
      {/* ===================================================================== */}
      {currentTab === 'studio' && (
        <div className="flex-1 flex flex-col bg-[#141318] overflow-hidden">
          {/* File Header */}
          <div className="h-8 px-3 bg-[#18171d] border-b border-[#23222a] flex items-center justify-between text-[11.5px]">
            <div className="flex items-center gap-1.5 truncate">
              <IconCode size={13} className="text-[#8e8b9d]" />
              <span className="font-mono text-[#ededef] truncate">
                {studioState.activeFile || 'apps/zavorth-desktop/electron/bridge/SystemBridge.ts'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleRollback}
              disabled={isRollingBack}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#2c1c24] border border-[#4c2830] text-[#f87171] hover:bg-[#3d222e] text-[10.5px] transition-colors cursor-pointer"
              title="Rollback this file's changes"
            >
              <IconRotate2 size={11} />
              <span>{isRollingBack ? 'Reverting...' : 'Rollback'}</span>
            </button>
          </div>

          {/* Code Viewer with Diffs */}
          <div className="flex-1 p-3 overflow-y-auto font-mono text-[11px] leading-relaxed text-[#c4c1d2] bg-[#0f0e13]">
            <div className="text-[#646174] pb-1">// Zavorth Studio · Live File Inspection & Diffs</div>
            <div className="flex flex-col gap-0.5">
              <div className="flex gap-3">
                <span className="text-[#4b5563] select-none w-6 text-right">1</span>
                <span className="text-[#818cf8]">import</span> {'{ ipcMain, BrowserWindow, dialog, shell }'} <span className="text-[#818cf8]">from</span> <span className="text-[#34d399]">&apos;electron&apos;</span>;
              </div>
              <div className="flex gap-3">
                <span className="text-[#4b5563] select-none w-6 text-right">2</span>
                <span className="text-[#818cf8]">import</span> {'{ IPC_CHANNELS }'} <span className="text-[#818cf8]">from</span> <span className="text-[#34d399]">&apos;./IpcContracts.js&apos;</span>;
              </div>
              <div className="flex gap-3 bg-[#132a1e] text-[#4ade80] -mx-3 px-3 py-0.5">
                <span className="text-[#22c55e] select-none w-6 text-right font-bold">+</span>
                <span>+ ipcMain.handle(IPC_CHANNELS.RUNTIME_SET_MODEL, handleSetModel);</span>
              </div>
              <div className="flex gap-3 bg-[#132a1e] text-[#4ade80] -mx-3 px-3 py-0.5">
                <span className="text-[#22c55e] select-none w-6 text-right font-bold">+</span>
                <span>+ ipcMain.handle(IPC_CHANNELS.RUNTIME_SET_EFFORT, handleSetEffort);</span>
              </div>
              <div className="flex gap-3">
                <span className="text-[#4b5563] select-none w-6 text-right">5</span>
                <span>export function registerSystemBridge(window: BrowserWindow) {'{'}</span>
              </div>
              <div className="flex gap-3">
                <span className="text-[#4b5563] select-none w-6 text-right">6</span>
                <span className="pl-4">return () =&gt; {'{ ... }'};</span>
              </div>
              <div className="flex gap-3">
                <span className="text-[#4b5563] select-none w-6 text-right">7</span>
                <span>{'}'}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: SESSION TELEMETRY (Harness Studio session-usage.png Exact) */}
      {/* ===================================================================== */}
      {currentTab === 'session' && (
        <div className="flex-1 p-3 flex flex-col gap-2.5 overflow-y-auto scrollbar-none">
          {/* Environment */}
          <div className="border border-[#262530] rounded-xl p-3 flex flex-col gap-2 bg-[#18171d]">
            <div className="font-medium text-[#ededef] text-[12px]">Environment</div>
            <div className="flex items-center gap-2 text-[#b0adc0] text-[11.5px]">
              <IconDeviceDesktop size={13} className="text-[#6c6978] shrink-0" />
              <span>This computer</span>
            </div>
            <div className="flex items-center gap-2 text-[#b0adc0] text-[11.5px] truncate">
              <IconFolder size={13} className="text-[#6c6978] shrink-0" />
              <span className="truncate">zavorth-workspace <span className="text-[#646174]">· ~/DEV WORKSPACE/Projetos/Zavorth</span></span>
            </div>
            <div className="flex items-center gap-2 text-[#b0adc0] text-[11.5px]">
              <IconGitBranch size={13} className="text-[#6c6978] shrink-0" />
              <span className="font-mono text-[11px] text-[#9a97a8]">feat/zavorth-desktop-sovereign-cleanroom</span>
            </div>
          </div>

          {/* Changes */}
          <div className="border border-[#262530] rounded-xl p-3 flex flex-col gap-2 bg-[#18171d]">
            <div className="font-medium text-[#ededef] text-[12px]">Changes</div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[11.5px]">
                <IconFileDiff size={14} className="text-[#6c6978]" />
                <span className="text-[#4ade80] font-mono font-medium">+4</span>
                <span className="text-[#f87171] font-mono font-medium">−2</span>
                <span className="text-[#8e8b9d]">3 files</span>
              </div>
              <button
                type="button"
                onClick={() => setTab('studio')}
                className="px-2.5 py-0.5 rounded-md border border-[#302f3c] bg-[#1f1e26] hover:bg-[#282733] text-[#ededef] text-[11px] font-medium transition-colors cursor-pointer"
              >
                Review
              </button>
            </div>
          </div>

          {/* Usage Telemetry */}
          <div className="border border-[#262530] rounded-xl p-3 flex flex-col gap-2 bg-[#18171d]">
            <div className="font-medium text-[#ededef] text-[12px]">Usage</div>
            <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-[11px]">
              <div className="flex justify-between items-baseline">
                <span className="text-[#6c6978]">Turns:</span>
                <span className="font-mono text-[#ededef] tabular-nums">2</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-[#6c6978]">Steps:</span>
                <span className="font-mono text-[#ededef] tabular-nums">21</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-[#6c6978]">Speed:</span>
                <span className="font-mono text-[#ededef] tabular-nums">219 tok/s</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-[#6c6978]">Tokens:</span>
                <span className="font-mono text-[#ededef] tabular-nums">915K</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-[#6c6978]">Cache hit:</span>
                <span className="font-mono text-[#ededef] tabular-nums">94%</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-[#6c6978]">Context used:</span>
                <span className="font-mono text-[#ededef] tabular-nums">12%</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
