import React from 'react';
import { useTranslator, type MessageKey } from '@zavorth/ui';
import { IconCheck, IconShieldLock } from '@tabler/icons-react';

export interface PermissionMode {
  readonly id: string;
  readonly titleKey: MessageKey;
  readonly descriptionKey: MessageKey;
  readonly isRecommended?: boolean;
}

export interface PermissionPopoverProps {
  readonly currentMode: string;
  readonly onSelectMode: (modeId: string) => void;
  readonly onClose: () => void;
}

/**
 * Authentic Zavorth execution modes mapped to session-permission-exec-mode.ts contracts:
 * - workspace -> ExecMode: "auto"
 * - guarded -> ExecMode: "ask"
 * - read-only -> ExecMode: "deny"
 * - plan -> Plan Mode
 * - full -> ExecMode: "full"
 */
export const ZAVORTH_PERMISSION_MODES: readonly PermissionMode[] = [
  {
    id: 'Workspace Auto',
    titleKey: 'statusbar.approvalMode.workspaceAuto',
    descriptionKey: 'composer.permission.mode.workspaceAuto.description',
    isRecommended: true,
  },
  {
    id: 'Guarded',
    titleKey: 'composer.permission.mode.guarded.title',
    descriptionKey: 'composer.permission.mode.guarded.description',
  },
  {
    id: 'Read-only',
    titleKey: 'composer.permission.mode.readOnly.title',
    descriptionKey: 'composer.permission.mode.readOnly.description',
  },
  {
    id: 'Plan Mode',
    titleKey: 'composer.permission.mode.plan.title',
    descriptionKey: 'composer.permission.mode.plan.description',
  },
  {
    id: 'Full Access',
    titleKey: 'composer.permission.mode.fullAccess.title',
    descriptionKey: 'composer.permission.mode.fullAccess.description',
  },
];

export const PermissionPopover: React.FC<PermissionPopoverProps> = ({
  currentMode,
  onSelectMode,
  onClose,
}) => {
  const t = useTranslator();
  return (
    <div
      role="dialog"
      aria-label={t('composer.permission.title')}
      className="absolute bottom-full left-0 mb-2 w-[320px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1.5 z-50 flex flex-col gap-1 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      <div className="flex items-center justify-between px-2.5 pt-1.5 pb-1 border-b border-zv-line">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold text-zv-muted uppercase tracking-wider">
          <IconShieldLock size={12} className="text-zv-secondary" />
          <span>{t('composer.permission.policy')}</span>
        </div>
        <span className="text-[10px] text-zv-muted font-mono">{t('composer.permission.sandbox')}</span>
      </div>

      <div className="flex flex-col gap-1 pt-1">
        {ZAVORTH_PERMISSION_MODES.map((mode) => {
          const isSelected =
            currentMode === mode.id ||
            (currentMode === 'Auto' && mode.id === 'Workspace Auto') ||
            (currentMode === 'Workspace Write' && mode.id === 'Workspace Auto') ||
            (currentMode === 'Plan' && mode.id === 'Plan Mode');

          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => {
                onSelectMode(mode.id);
                onClose();
              }}
              className={`flex flex-col gap-0.5 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-zv-raised text-zv-primary'
                  : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-[12.5px] text-zv-primary">
                    {t(mode.titleKey)}
                  </span>
                  {mode.isRecommended && (
                    <span className="text-[9.5px] font-medium px-1.5 py-0.5 rounded bg-zv-raised text-zv-secondary border border-zv-line-strong">
                      {t('composer.permission.recommended')}</span>
                  )}
                </div>
                {isSelected && <IconCheck size={14} className="text-zv-accent shrink-0" />}
              </div>
              <p className="text-[11px] text-zv-muted leading-tight font-normal">
                {t(mode.descriptionKey)}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
};
