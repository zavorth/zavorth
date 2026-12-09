import React from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconCamera,
  IconPaperclip,
  IconDownload,
  IconCrosshair,
  IconPlug,
  IconWorld,
} from '@tabler/icons-react';

export interface CommandMenuPopoverProps {
  readonly webSearchEnabled?: boolean;
  readonly onToggleWebSearch?: () => void;
  readonly onSelectCommand: (cmd: string) => void;
  readonly onClose: () => void;
}

export const CommandMenuPopover: React.FC<CommandMenuPopoverProps> = ({
  webSearchEnabled = false,
  onToggleWebSearch,
  onSelectCommand,
  onClose,
}) => {
  const t = useTranslator();
  return (
    <div
      data-testid="composer-attach-menu"
      className="zv-popover-enter absolute bottom-full left-0 mb-2 w-[236px] bg-zv-surface/95 backdrop-blur-xl border border-zv-line/80 rounded-xl shadow-zv-xl p-1 z-50 flex flex-col gap-0.5 text-[12px] text-zv-primary select-none"
    >
      <button
        type="button"
        onClick={() => {
          onSelectCommand('file');
          onClose();
        }}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <IconPaperclip size={13} className="text-zv-muted group-hover:text-zv-primary shrink-0" />
        <span className="font-medium text-zv-primary truncate">{t('composer.commandMenu.file')}</span>
      </button>

      <button
        type="button"
        data-testid="composer-camera-option"
        onClick={() => {
          onSelectCommand('camera');
          onClose();
        }}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <IconCamera size={13} className="text-zv-muted group-hover:text-zv-primary shrink-0" />
        <span className="font-medium text-zv-primary truncate">Camera snapshot</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onSelectCommand('/preview-select');
          onClose();
        }}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <IconCrosshair size={13} className="text-zv-muted group-hover:text-zv-primary shrink-0" />
        <span className="font-medium text-zv-primary truncate">{t('composer.commandMenu.attachElement')}</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onSelectCommand('/connectors');
          onClose();
        }}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <IconPlug size={13} className="text-zv-muted group-hover:text-zv-primary shrink-0" />
        <span className="font-medium text-zv-primary truncate">{t('composer.commandMenu.connectors')}</span>
      </button>

      {onToggleWebSearch && (
        <button
          type="button"
          role="switch"
          aria-checked={webSearchEnabled}
          data-testid="composer-web-search-toggle"
          onClick={() => {
            onToggleWebSearch();
          }}
          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <IconWorld
              size={13}
              className={webSearchEnabled ? 'text-zv-accent shrink-0' : 'text-zv-muted group-hover:text-zv-primary shrink-0'}
            />
            <span className="font-medium text-zv-primary truncate">
              {t('composer.webSearch.title')}
            </span>
          </span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold shrink-0 ${
              webSearchEnabled
                ? 'bg-zv-accent-soft text-zv-accent'
                : 'bg-zv-sunken text-zv-muted'
            }`}
          >
            {webSearchEnabled
              ? t('settings.haptics.state.enabled')
              : t('settings.haptics.state.disabled')}
          </span>
        </button>
      )}

      <div className="my-0.5 border-t border-zv-line/50" />

      <button
        type="button"
        onClick={() => {
          onSelectCommand('/export');
          onClose();
        }}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <IconDownload size={13} className="text-zv-muted group-hover:text-zv-primary shrink-0" />
        <span className="font-medium text-zv-primary truncate">{t('composer.commandMenu.export')}</span>
      </button>
    </div>
  );
};
