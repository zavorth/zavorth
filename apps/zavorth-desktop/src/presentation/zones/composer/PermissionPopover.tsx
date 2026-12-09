import React, { useEffect } from 'react';
import { useTranslator, type MessageKey } from '@zavorth/ui';
import {
  IconBolt,
  IconCheck,
  IconCompass,
  IconEye,
  IconFlame,
  IconShieldCheck,
} from '@tabler/icons-react';

export interface PermissionMode {
  readonly id: string;
  readonly titleKey: MessageKey;
  readonly descriptionKey: MessageKey;
  readonly icon: 'bolt' | 'shield' | 'eye' | 'compass' | 'flame';
  readonly isRecommended?: boolean;
}

export interface PermissionPopoverProps {
  readonly currentMode: string;
  readonly onSelectMode: (modeId: string) => void;
  readonly onClose: () => void;
}

export const ZAVORTH_PERMISSION_MODES: readonly PermissionMode[] = [
  {
    id: 'Workspace Auto',
    titleKey: 'statusbar.approvalMode.workspaceAuto',
    descriptionKey: 'composer.permission.mode.workspaceAuto.description',
    icon: 'bolt',
    isRecommended: true,
  },
  {
    id: 'Guarded',
    titleKey: 'composer.permission.mode.guarded.title',
    descriptionKey: 'composer.permission.mode.guarded.description',
    icon: 'shield',
  },
  {
    id: 'Read-only',
    titleKey: 'composer.permission.mode.readOnly.title',
    descriptionKey: 'composer.permission.mode.readOnly.description',
    icon: 'eye',
  },
  {
    id: 'Plan Mode',
    titleKey: 'composer.permission.mode.plan.title',
    descriptionKey: 'composer.permission.mode.plan.description',
    icon: 'compass',
  },
  {
    id: 'Full Access',
    titleKey: 'composer.permission.mode.fullAccess.title',
    descriptionKey: 'composer.permission.mode.fullAccess.description',
    icon: 'flame',
  },
];

function renderModeIcon(kind: PermissionMode['icon'], active: boolean): React.ReactNode {
  const cls = active ? 'text-zv-accent shrink-0' : 'text-zv-muted shrink-0';
  switch (kind) {
    case 'bolt':
      return <IconBolt size={14} stroke={1.8} className={cls} aria-hidden="true" />;
    case 'shield':
      return <IconShieldCheck size={14} stroke={1.8} className={cls} aria-hidden="true" />;
    case 'eye':
      return <IconEye size={14} stroke={1.8} className={cls} aria-hidden="true" />;
    case 'compass':
      return <IconCompass size={14} stroke={1.8} className={cls} aria-hidden="true" />;
    case 'flame':
      return <IconFlame size={14} stroke={1.8} className={cls} aria-hidden="true" />;
  }
}

export const PermissionPopover: React.FC<PermissionPopoverProps> = ({
  currentMode,
  onSelectMode,
  onClose,
}) => {
  const t = useTranslator();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-label={t('composer.permission.title')}
      data-testid="permission-popover"
      className="absolute bottom-full left-0 mb-2 w-[256px] bg-zv-overlay/95 backdrop-blur-md border border-zv-line rounded-xl shadow-zv-lg p-1 z-50 flex flex-col gap-0.5 text-[12px] select-none motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-100"
    >
      {ZAVORTH_PERMISSION_MODES.map((m) => {
        const isSelected = currentMode.toLowerCase() === m.id.toLowerCase();
        return (
          <button
            key={m.id}
            type="button"
            title={t(m.descriptionKey)}
            onClick={() => {
              onSelectMode(m.id);
              onClose();
            }}
            className={`group flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
              isSelected
                ? 'bg-zv-raised text-zv-primary'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            {renderModeIcon(m.icon, isSelected)}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-medium text-[12px] leading-tight truncate text-zv-primary">
                  {t(m.titleKey)}
                </span>
              </div>
              <p className="text-[10.5px] text-zv-muted truncate leading-tight mt-0.5">
                {t(m.descriptionKey)}
              </p>
            </div>
            {isSelected && <IconCheck size={13} stroke={2.2} className="text-zv-accent shrink-0" />}
          </button>
        );
      })}
    </div>
  );
};
