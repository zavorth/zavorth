import React from 'react';
import { useTranslator } from '../../i18n';
import {
  type EffortLevel,
  type EffortConfig,
  CANONICAL_EFFORT_CONFIGS,
} from './types';

export interface EffortPanelProps {
  readonly currentLevel: EffortLevel | string;
  readonly onSelectLevel: (level: EffortLevel) => void;
  readonly onClose?: () => void;
  readonly className?: string;
}

export const EffortPanel: React.FC<EffortPanelProps> = ({
  currentLevel,
  onSelectLevel,
  onClose,
  className = '',
}) => {
  const t = useTranslator();
  const activeLevel: EffortLevel =
    currentLevel in CANONICAL_EFFORT_CONFIGS
      ? (currentLevel as EffortLevel)
      : 'standard';

  const selectedConfig = CANONICAL_EFFORT_CONFIGS[activeLevel];

  const levels: readonly EffortLevel[] = ['low', 'standard', 'high', 'ultra-code'];

  return (
    <div
      role="region"
      aria-label={t('effort.panel.title')}
      className={`rounded-2xl border border-zv-line-subtle bg-zv-overlay p-4 shadow-zv-xl text-zv-primary flex flex-col gap-3.5 select-none ${className}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-2 border-b border-zv-line-subtle">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-zv-accent-solid animate-pulse" />
          <h3 className="text-[13px] font-semibold text-zv-primary tracking-wide">
            {t('effort.panel.subtitle')}</h3>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
          >
            {t('action.done')}</button>
        )}
      </div>

      {/* Canonical Level Selector Pills */}
      <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-zv-sunken border border-zv-line-subtle">
        {levels.map((lvl) => {
          const cfg = CANONICAL_EFFORT_CONFIGS[lvl];
          const isSelected = lvl === activeLevel;
          return (
            <button
              key={lvl}
              type="button"
              onClick={() => onSelectLevel(lvl)}
              className={`py-1.5 px-2 rounded-lg text-center transition-all cursor-pointer ${
                isSelected
                  ? 'bg-zv-raised text-zv-primary font-medium shadow-zv-sm border border-zv-line-subtle'
                  : 'text-zv-muted hover:text-zv-secondary hover:bg-zv-hover'
              }`}
            >
              <div className="text-[11.5px] truncate font-medium">{cfg.label.split(' ')[0]}</div>
              <div className="text-[9.5px] text-zv-muted truncate">{cfg.label.split(' ')[1] ?? ''}</div>
            </button>
          );
        })}
      </div>

      {/* Active Level Description */}
      <div className="text-[12px] text-zv-secondary leading-snug px-0.5">
        {selectedConfig.description}
      </div>

      {/* Budget Matrix (Nascido Aqui) */}
      <div className="rounded-xl bg-zv-sunken border border-zv-line-subtle p-3 flex flex-col gap-2">
        <div className="text-[10px] uppercase font-semibold text-zv-muted tracking-wider">
          {t('effort.panel.matrix')}</div>

        <div className="grid grid-cols-2 gap-2 text-[11.5px]">
          <div className="flex items-center justify-between p-1.5 rounded bg-zv-raised/50 border border-zv-line-subtle/50">
            <span className="text-zv-muted">{t('effort.panel.subagentsCap')}</span>
            <span className="font-mono font-medium text-zv-primary">
              {selectedConfig.maxSubagents > 0 ? selectedConfig.maxSubagents : 'Disabled'}
            </span>
          </div>

          <div className="flex items-center justify-between p-1.5 rounded bg-zv-raised/50 border border-zv-line-subtle/50">
            <span className="text-zv-muted">{t('effort.panel.maxToolCalls')}</span>
            <span className="font-mono font-medium text-zv-primary">
              {selectedConfig.maxToolCalls} {t('common.perTurn')}</span>
          </div>

          <div className="flex items-center justify-between p-1.5 rounded bg-zv-raised/50 border border-zv-line-subtle/50">
            <span className="text-zv-muted">{t('effort.panel.contextWindows')}</span>
            <span className="font-mono font-medium text-zv-primary">
              {selectedConfig.maxContextWindows}{t('common.multiple')}</span>
          </div>

          <div className="flex items-center justify-between p-1.5 rounded bg-zv-raised/50 border border-zv-line-subtle/50">
            <span className="text-zv-muted">{t('effort.panel.budgetLimit')}</span>
            <span className="font-mono font-medium text-zv-accent">
              ${(selectedConfig.maxCents / 100).toFixed(2)}
            </span>
          </div>
        </div>
      </div>

      {/* Model Routing & Synthesis */}
      <div className="rounded-xl bg-zv-sunken border border-zv-line-subtle p-3 flex flex-col gap-1.5 text-[11.5px]">
        <div className="flex items-center justify-between">
          <span className="text-zv-muted">{t('effort.panel.workerModel')}</span>
          <span className="font-mono text-zv-secondary font-medium">{selectedConfig.workerModel}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-zv-muted">{t('effort.panel.synthesisModel')}</span>
          <span className="font-mono text-zv-secondary font-medium">{selectedConfig.synthesisModel}</span>
        </div>
        <div className="text-[10.5px] text-zv-muted pt-1 border-t border-zv-line-subtle/40 italic">
          {selectedConfig.routeReason}
        </div>
      </div>
    </div>
  );
};
