import React from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconDeviceDesktop,
  IconFolder,
  IconGitBranch,
  IconFileDiff,
  IconArrowsMaximize,
  IconX,
} from '@tabler/icons-react';

export interface SessionDetailsCardProps {
  readonly onClose?: () => void;
}

export const SessionDetailsCard: React.FC<SessionDetailsCardProps> = ({ onClose }) => {
  const t = useTranslator();
  return (
    <div className="h-full bg-zv-canvas border-t border-zv-line flex flex-col select-none text-[12px] overflow-hidden">
      {/* Pane header */}
      <div className="h-8 px-3.5 border-b border-zv-line flex items-center justify-between shrink-0 bg-zv-canvas">
        <span className="font-medium text-zv-primary text-[12px]">{t('common.session')}</span>
        <div className="flex items-center gap-1 text-zv-muted">
          <button
            className="p-1 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors"
            title={t('action.expand')}
          >
            <IconArrowsMaximize size={12} />
          </button>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors"
              title={t('action.close')}
            >
              <IconX size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Pane Scrollable Content */}
      <div className="flex-1 p-3 flex flex-col gap-2.5 overflow-y-auto scrollbar-none">
        {/* Card 1: Environment */}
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

        {/* Card 2: Changes */}
        <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-canvas">
          <div className="font-medium text-zv-primary text-[12px]">Changes</div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[11.5px]">
              <IconFileDiff size={14} className="text-zv-muted" />
              <span className="text-zv-success font-mono font-medium">+4</span>
              <span className="text-zv-danger font-mono font-medium">−2</span>
              <span className="text-zv-secondary">3 files</span>
            </div>
            <button className="px-2.5 py-0.5 rounded-md border border-zv-line bg-zv-raised hover:bg-zv-hover text-zv-primary text-[11px] font-medium transition-colors">
              {t('common.review')}</button>
          </div>
        </div>

        {/* Card 3: Usage */}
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

        {/* Card 4: Background tasks */}
        <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-1.5 bg-zv-canvas">
          <div className="font-medium text-zv-primary text-[12px]">{t('workspace.backgroundTasks')}</div>
          <div className="text-[11px] text-zv-muted py-0.5">
            {t('workspace.backgroundEmpty')}</div>
        </div>
      </div>
    </div>
  );
};
