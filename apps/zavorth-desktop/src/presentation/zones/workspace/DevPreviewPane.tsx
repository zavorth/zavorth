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
  IconRotate2,
  IconFileDiff,
  IconDeviceDesktop,
  IconFolder,
  IconGitBranch,
  IconPuzzle,
  IconUsers,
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
import { useToast, useTranslator, ProceduralAvatar } from '@zavorth/ui';
import { TerminalPane } from './TerminalPane';
import { $activeRailWidgetId, onOpenWidgetInRail } from '@/core/prism/widgetsStore';
import { DesktopPrismWidgetHost } from './prism/DesktopPrismWidgetHost';

export type RightRailTab = 'feed' | 'files' | 'changes' | 'terminal' | 'studio' | 'session' | 'widget';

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
  const t = useTranslator();
  const toast = useToast();
  const [currentTab, setCurrentTab] = useState<RightRailTab>(activeTab);
  const activeRailWidgetId = useStore($activeRailWidgetId);

  React.useEffect(() => {
    setCurrentTab(activeTab);
  }, [activeTab]);

  React.useEffect(() => {
    return onOpenWidgetInRail(() => {
      setTab('widget');
    });
  }, []);
  const [url, setUrl] = useState('http://localhost:5174/feed');
  const [isPicking, setIsPicking] = useState(false);
  const [hoveredElement, setHoveredElement] = useState<string | null>(null);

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
    toast.success(t('toast.success.elementPicked'), { description: element.selector });
  };

  const handleRollback = async () => {
    if (!studioState.activeFile) return;
    setIsRollingBack(true);
    await rollbackFileChange(studioState.activeFile);
    setIsRollingBack(false);
    toast.success(t('toast.success.fileRolledBack'), {
      description: studioState.activeFile,
      action: { label: t('toast.success.fileRolledBackAction'), onClick: () => { /* TODO: implement undo */ } },
    });
  };

  return (
    <div className="h-full flex flex-col bg-zv-canvas select-none text-[12px] overflow-hidden relative">

      {/* Top tab bar */}
      <div className="h-8 px-2 bg-zv-canvas border-b border-zv-line flex items-center justify-between shrink-0">
        {/* Tab Group */}
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
          {/* Tab 1: Files */}
          <button
            type="button"
            onClick={() => setTab('files')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'files'
                ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconFolder size={12} className={currentTab === 'files' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span>{t('common.files')}</span>
          </button>

          {/* Tab 2: Changes */}
          <button
            type="button"
            onClick={() => setTab('changes')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'changes'
                ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconGitBranch size={12} className={currentTab === 'changes' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span>Changes</span>
          </button>

          {/* Tab 3: Browser */}
          <button
            type="button"
            onClick={() => setTab('feed')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'feed'
                ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconWorld size={12} className={currentTab === 'feed' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span>Browser</span>
          </button>

          {/* Tab 4: Terminal */}
          <button
            type="button"
            onClick={() => setTab('terminal')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'terminal'
                ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconTerminal2 size={12} className={currentTab === 'terminal' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span>{t('common.terminal')}</span>
          </button>

          {/* Tab 5: Zavorth Studio */}
          <button
            type="button"
            onClick={() => setTab('studio')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'studio'
                ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconCode size={12} className={currentTab === 'studio' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span>{t('common.studio')}</span>
          </button>

          {/* Tab 6: Session */}
          <button
            type="button"
            onClick={() => setTab('session')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'session'
                ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconLayoutSidebar size={12} className={currentTab === 'session' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span>{t('common.session')}</span>
          </button>

          {/* Tab 7: Living Surface / Widget */}
          {(activeRailWidgetId || currentTab === 'widget') && (
            <button
              type="button"
              onClick={() => setTab('widget')}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
                currentTab === 'widget'
                  ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                  : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
              }`}
            >
              <IconPuzzle size={12} className={currentTab === 'widget' ? 'text-zv-accent' : 'text-zv-muted'} />
              <span>Living Surface</span>
            </button>
          )}
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-0.5 text-zv-muted">
          <button
            type="button"
            onClick={onToggleSplit}
            className="p-1 hover:text-zv-primary hover:bg-zv-hover rounded cursor-pointer"
            title={t('workspace.splitPane')}
          >
            <IconLayoutColumns size={12} />
          </button>
          <button
            type="button"
            className="p-1 hover:text-zv-primary hover:bg-zv-hover rounded cursor-pointer"
            title={t('workspace.moreOptions')}
          >
            <IconDots size={12} />
          </button>
          <button
            type="button"
            onClick={onToggleExpand}
            className={`p-1 hover:text-zv-primary hover:bg-zv-hover rounded cursor-pointer ${
              isMaximized ? 'text-zv-accent' : ''
            }`}
            title={isMaximized ? 'Restore width' : 'Maximize width'}
          >
            <IconArrowsMaximize size={12} />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 hover:text-zv-primary hover:bg-zv-hover rounded cursor-pointer"
              title={t('workspace.closePanel')}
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
          <div className="h-8 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-0.5 text-zv-muted">
              <button type="button" className="p-1 hover:text-zv-primary rounded transition-colors" title={t('action.back')}>
                <IconArrowLeft size={12} />
              </button>
              <button type="button" className="p-1 hover:text-zv-primary rounded transition-colors" title={t('action.forward')}>
                <IconArrowRight size={12} />
              </button>
              <button type="button" className="p-1 hover:text-zv-primary rounded transition-colors" title={t('action.reload')}>
                <IconRefresh size={12} />
              </button>
            </div>

            {/* URL Input */}
            <div className="flex-1 h-6 bg-zv-canvas border border-zv-line rounded-md px-2 flex items-center justify-between text-zv-primary">
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full bg-transparent border-0 outline-none font-mono text-[11px] text-zv-secondary placeholder-zv-muted"
              />
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="text-zv-muted hover:text-zv-primary p-0.5 ml-1 shrink-0"
                title={t('workspace.openInExternalBrowser')}
              >
                <IconExternalLink size={11} />
              </a>
            </div>

            {/* Element picker */}
            <button
              type="button"
              onClick={() => setIsPicking(!isPicking)}
              className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                isPicking
                  ? 'bg-zv-accent-solid text-zv-accent-contrast border-transparent shadow-zv-md ring-2 ring-zv-focus'
                  : 'bg-zv-raised text-zv-secondary border-zv-line hover:text-zv-primary'
              }`}
              title={isPicking ? 'Click an element to pick' : 'Pick an element on page for agent'}
            >
              <IconCrosshair size={11} />
              <span>{isPicking ? 'Picking...' : 'Pick'}</span>
            </button>
          </div>

          {/* Browser Viewport Canvas with Authentic Interactive Feed Table */}
          <div className="flex-1 bg-zv-code relative overflow-hidden flex flex-col p-3">
            <div className="w-full h-full rounded-lg border border-zv-line bg-zv-canvas overflow-hidden flex flex-col shadow-inner">
              {/* Browser Internal Tab Header */}
              <div className="h-6 px-3 bg-zv-canvas border-b border-zv-line flex items-center justify-between text-[10.5px] text-zv-muted">
                <span className="font-mono text-zv-secondary">localhost:5174/feed</span>
                <span className="text-zv-secondary font-mono">● Connected · 200 OK</span>
              </div>

              {/* Feed Content */}
              <div className="flex-1 p-3 overflow-y-auto">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-zv-line">
                  <h3 className="text-[12px] font-semibold text-zv-primary">Quantitative Market Feed</h3>
                  <span className="text-[10px] text-zv-muted font-mono">Realtime</span>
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
                            ? 'ring-1 ring-zv-focus bg-zv-raised shadow-zv-sm'
                            : 'hover:bg-zv-hover'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-medium text-zv-primary text-[12px]">{row.symbol}</span>
                          <span className="text-[10px] text-zv-muted font-mono">Vol {row.volume}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-zv-primary text-[12px]">{row.price}</span>
                          <span
                            className={`font-mono text-[11px] px-1.5 py-0.5 rounded ${
                              row.isPositive
                                ? 'text-zv-success bg-zv-success-soft'
                                : 'text-zv-danger bg-zv-danger-soft'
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
                  <div className="mt-4 p-2 rounded-lg bg-zv-canvas border border-zv-line text-[11px] text-zv-secondary flex items-center gap-2 animate-in fade-in duration-150">
                    <IconCrosshair size={13} className="text-zv-primary shrink-0" />
                    <span>{t('workspace.inspectHint')}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: TERMINAL (Real Interactive XTerm & PTY Shell Console)         */}
      {/* ===================================================================== */}
      {currentTab === 'terminal' && <TerminalPane />}

      {/* ===================================================================== */}
      {/* TAB 3: ZAVORTH STUDIO (Code Viewer, Diffs & Rollbacks) */}
      {/* ===================================================================== */}
      {currentTab === 'studio' && (
        <div className="flex-1 flex flex-col bg-zv-canvas overflow-hidden">
          {/* File Header */}
          <div className="h-8 px-3 bg-zv-canvas border-b border-zv-line flex items-center justify-between text-[11.5px]">
            <div className="flex items-center gap-1.5 truncate">
              <IconCode size={13} className="text-zv-secondary" />
              <span className="font-mono text-zv-primary truncate">
                {studioState.activeFile || 'apps/zavorth-desktop/electron/bridge/SystemBridge.ts'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleRollback}
              disabled={isRollingBack}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-zv-danger-soft border border-zv-line-danger text-zv-danger hover:bg-zv-danger-solid/15 text-[10.5px] transition-colors cursor-pointer"
              title={t('workspace.rollbackFile')}
            >
              <IconRotate2 size={11} />
              <span>{isRollingBack ? 'Reverting...' : 'Rollback'}</span>
            </button>
          </div>

          {/* Code Viewer with Diffs */}
          <div className="flex-1 p-3 overflow-y-auto font-mono text-[11px] leading-relaxed text-zv-secondary bg-zv-code">
            <div className="text-zv-muted pb-1">// Zavorth Studio · Live File Inspection & Diffs</div>
            <div className="flex flex-col gap-0.5">
              <div className="flex gap-3">
                <span className="text-zv-disabled select-none w-6 text-right">1</span>
                <span className="text-zv-violet">import</span> {'{ ipcMain, BrowserWindow, dialog, shell }'} <span className="text-zv-violet">from</span> <span className="text-zv-success">&apos;electron&apos;</span>;
              </div>
              <div className="flex gap-3">
                <span className="text-zv-disabled select-none w-6 text-right">2</span>
                <span className="text-zv-violet">import</span> {'{ IPC_CHANNELS }'} <span className="text-zv-violet">from</span> <span className="text-zv-success">&apos;./IpcContracts.js&apos;</span>;
              </div>
              <div className="flex gap-3 bg-zv-success-soft text-zv-success -mx-3 px-3 py-0.5">
                <span className="text-zv-success select-none w-6 text-right font-bold">+</span>
                <span>+ ipcMain.handle(IPC_CHANNELS.RUNTIME_SET_MODEL, handleSetModel);</span>
              </div>
              <div className="flex gap-3 bg-zv-success-soft text-zv-success -mx-3 px-3 py-0.5">
                <span className="text-zv-success select-none w-6 text-right font-bold">+</span>
                <span>+ ipcMain.handle(IPC_CHANNELS.RUNTIME_SET_EFFORT, handleSetEffort);</span>
              </div>
              <div className="flex gap-3">
                <span className="text-zv-disabled select-none w-6 text-right">5</span>
                <span>export function registerSystemBridge(window: BrowserWindow) {'{'}</span>
              </div>
              <div className="flex gap-3">
                <span className="text-zv-disabled select-none w-6 text-right">6</span>
                <span className="pl-4">return () =&gt; {'{ ... }'};</span>
              </div>
              <div className="flex gap-3">
                <span className="text-zv-disabled select-none w-6 text-right">7</span>
                <span>{'}'}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: SESSION TELEMETRY */}
      {/* ===================================================================== */}
      {currentTab === 'session' && (
        <div className="flex-1 p-3 flex flex-col gap-2.5 overflow-y-auto scrollbar-none">
          {/* Environment */}
          <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-canvas">
            <div className="font-medium text-zv-primary text-[12px]">{t('common.environment')}</div>
            <div className="flex items-center gap-2 text-zv-secondary text-[11.5px]">
              <IconDeviceDesktop size={13} className="text-zv-muted shrink-0" />
              <span>{t('common.thisComputer')}</span>
            </div>
            <div className="flex items-center gap-2 text-zv-secondary text-[11.5px] truncate">
              <IconFolder size={13} className="text-zv-muted shrink-0" />
              <span className="truncate">zavorth-workspace <span className="text-zv-muted">· ~/DEV WORKSPACE/Projetos/Zavorth</span></span>
            </div>
            <div className="flex items-center gap-2 text-zv-secondary text-[11.5px]">
              <IconGitBranch size={13} className="text-zv-muted shrink-0" />
              <span className="font-mono text-[11px] text-zv-secondary">feat/zavorth-desktop-sovereign-cleanroom</span>
            </div>
          </div>

          {/* Changes */}
          <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-canvas">
            <div className="font-medium text-zv-primary text-[12px]">Changes</div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[11.5px]">
                <IconFileDiff size={14} className="text-zv-muted" />
                <span className="text-zv-success font-mono font-medium">+4</span>
                <span className="text-zv-danger font-mono font-medium">−2</span>
                <span className="text-zv-secondary">3 files</span>
              </div>
              <button
                type="button"
                onClick={() => setTab('studio')}
                className="px-2.5 py-0.5 rounded-md border border-zv-line bg-zv-raised hover:bg-zv-hover text-zv-primary text-[11px] font-medium transition-colors cursor-pointer"
              >
                {t('common.review')}</button>
            </div>
          </div>

          {/* Usage Telemetry */}
          <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-canvas">
            <div className="font-medium text-zv-primary text-[12px]">{t('common.usage')}</div>
            <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-[11px]">
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">{t('common.turnsLabel')}</span>
                <span className="font-mono text-zv-primary tabular-nums">2</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">{t('common.steps')}</span>
                <span className="font-mono text-zv-primary tabular-nums">21</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">{t('common.speed')}</span>
                <span className="font-mono text-zv-primary tabular-nums">219 tok/s</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">{t('common.tokenCount')}</span>
                <span className="font-mono text-zv-primary tabular-nums">915K</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">{t('common.cacheHit')}</span>
                <span className="font-mono text-zv-primary tabular-nums">94%</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">{t('common.contextUsed')}</span>
                <span className="font-mono text-zv-primary tabular-nums">12%</span>
              </div>
            </div>
          </div>

          {/* Autonomous Multi-Agent Coordination & Subagents Telemetry */}
          <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2.5 bg-zv-canvas">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-medium text-zv-primary text-[12px]">
                <IconUsers size={13} className="text-zv-accent" />
                <span>Multi-Agent Coordination</span>
              </div>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                2 subagents completed
              </span>
            </div>

            <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-[11px] border-b border-zv-line pb-2">
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">Execution Duration</span>
                <span className="font-mono text-zv-primary tabular-nums">2.4s</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">Total Agent Turns</span>
                <span className="font-mono text-zv-primary tabular-nums">4 msgs</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">Active Pod Size</span>
                <span className="font-mono text-zv-primary tabular-nums">3 agents</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">Subagent Success</span>
                <span className="font-mono text-emerald-400 font-semibold tabular-nums">100%</span>
              </div>
            </div>

            {/* Active Teammates Roster */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-zv-muted">Pod Roster</span>
              {[
                { name: 'Atlas', role: 'Team Lead', color: '#f36c21', status: 'Coordinator (Active)' },
                { name: 'Pulse', role: 'Signals & Market', color: '#7b61ff', status: 'Subagent (Done)' },
                { name: 'Scout', role: 'Competitive Scout', color: '#007aff', status: 'Subagent (Done)' },
              ].map((member) => (
                <div key={member.name} className="flex items-center justify-between py-1 px-2 rounded-lg bg-zv-raised/60 border border-zv-line text-[11px]">
                  <div className="flex items-center gap-2">
                    <ProceduralAvatar name={member.name} color={member.color} size={18} />
                    <span className="font-medium text-zv-primary">{member.name}</span>
                    <span className="text-[10px] text-zv-muted">({member.role})</span>
                  </div>
                  <span className="text-[10px] font-mono text-zv-secondary">{member.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB: PRISM LIVING SURFACE / WIDGET                                    */}
      {/* ===================================================================== */}
      {currentTab === 'widget' && (
        <div className="flex-1 h-full overflow-hidden p-3 bg-zv-canvas">
          {activeRailWidgetId ? (
            <DesktopPrismWidgetHost widgetId={activeRailWidgetId} fullView={true} />
          ) : (
            <div className="h-full flex items-center justify-center text-zv-muted text-[12px]">
              No living surface selected
            </div>
          )}
        </div>
      )}
    </div>
  );
};
