import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconWorld,
  IconTerminal2,
  IconCode,
  IconArrowsMaximize,
  IconX,
  IconDots,
  IconFolder,
  IconTerminal,
} from '@tabler/icons-react';
import {
  activeWorkspaceStore,
} from '@/core/session/SessionBus';
import { FilesPane } from './FilesPane';
import { ChangesPane } from './ChangesPane';
import { useTranslator, type MessageKey } from '@zavorth/ui';
import { TerminalPane } from './TerminalPane';
import { $activeRailWidgetId, onOpenWidgetInRail } from '@/core/prism/widgetsStore';
import { DesktopPrismWidgetHost } from './prism/DesktopPrismWidgetHost';
import { ZavorthStudioPane } from '../studio/ZavorthStudioPane';
import { openFileInStudio } from '@/core/studio/StudioStore';
import { SessionDetailsCard } from './SessionDetailsCard';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import type { DevServerCandidate } from '../../../../electron/bridge/IpcContracts';

export type RightRailTab =
  | 'feed'
  | 'browser'
  | 'files'
  | 'changes'
  | 'terminal'
  | 'studio'
  | 'session'
  | 'widget';

export interface DevPreviewPaneProps {
  readonly activeTab?: RightRailTab;
  readonly stackedTab?: RightRailTab | null;
  readonly onTabChange?: (tab: RightRailTab) => void;
  readonly onStackedTabChange?: (tab: RightRailTab | null) => void;
  readonly onClose?: () => void;
  readonly onToggleSplit?: () => void;
  readonly onToggleExpand?: () => void;
  readonly isMaximized?: boolean;
  readonly isDraggingParent?: boolean;
}

function normalizeTab(tab: RightRailTab): 'browser' | 'files' | 'changes' | 'terminal' | 'studio' | 'session' | 'widget' {
  if (tab === 'feed') return 'browser';
  return tab;
}

export const DevPreviewPane: React.FC<DevPreviewPaneProps> = ({
  activeTab = 'files',
  onTabChange,
  onClose,
  isMaximized = false,
}) => {
  const t = useTranslator();
  const [currentPrimaryTab, setCurrentPrimaryTab] = useState<RightRailTab>(activeTab);
  
  const setPrimary = (tab: RightRailTab) => {
    setCurrentPrimaryTab(tab);
    onTabChange?.(tab);
  };

  const normalizedPrimary = normalizeTab(currentPrimaryTab);

  const renderPaneContent = (tab: RightRailTab) => {
    switch (normalizeTab(tab)) {
      case 'files': return <FilesPane onOpenFileInStudio={(f) => { openFileInStudio(f); setPrimary('studio'); }} />;
      case 'browser': return <div className="flex-1 p-4 text-zv-muted">Browser View</div>;
      case 'terminal': return <TerminalPane isVisible={true} />;
      default: return <div className="flex-1 p-4 text-zv-muted">Tab: {tab}</div>;
    }
  };

  return (
    <div className="h-full flex bg-zv-canvas overflow-hidden relative">
      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {/* Top Header */}
        <div className="h-8 px-4 border-b border-zv-line flex items-center justify-between shrink-0">
          <span className="font-medium text-zv-primary capitalize">{normalizedPrimary}</span>
          <div className="flex items-center gap-2">
            <button type="button" className="p-1 hover:text-zv-primary" title="Options">
              <IconDots size={14} />
            </button>
            {onClose && (
              <button type="button" onClick={onClose} className="p-1 hover:text-zv-primary" title="Close">
                <IconX size={14} />
              </button>
            )}
          </div>
        </div>
        {/* Pane */}
        <div className="flex-1 overflow-hidden">{renderPaneContent(normalizedPrimary)}</div>
      </div>

      {/* Right Icon Rail */}
      <div className="w-12 bg-zv-canvas border-l border-zv-line flex flex-col items-center py-4 gap-4 shrink-0">
        <button onClick={() => setPrimary('terminal')} className={`p-2 rounded ${normalizedPrimary === 'terminal' ? 'bg-zv-hover text-zv-accent' : 'text-zv-secondary'}`} title="Terminal">
          <IconTerminal size={20} />
        </button>
        <button onClick={() => setPrimary('browser')} className={`p-2 rounded ${normalizedPrimary === 'browser' ? 'bg-zv-hover text-zv-accent' : 'text-zv-secondary'}`} title="Browser">
          <IconWorld size={20} />
        </button>
        <button onClick={() => setPrimary('files')} className={`p-2 rounded ${normalizedPrimary === 'files' ? 'bg-zv-hover text-zv-accent' : 'text-zv-secondary'}`} title="Files">
          <IconFolder size={20} />
        </button>
      </div>
    </div>
  );
};
