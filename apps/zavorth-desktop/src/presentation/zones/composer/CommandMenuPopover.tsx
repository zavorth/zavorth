import React from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconAt,
  IconCamera,
  IconLink,
  IconPaperclip,
  IconPlug,
  IconSlash,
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
      className="zv-popover-enter absolute bottom-full left-0 mb-2 w-[224px] bg-zv-surface/95 backdrop-blur-xl border border-zv-line/80 rounded-xl shadow-zv-xl p-1.5 z-50 flex flex-col gap-0.5 text-[12.5px] text-zv-primary select-none"
    >
      <div className="px-2.5 pt-1 pb-1.5 text-[11px] font-medium text-zv-muted">
        {t('composer.addContext')}
      </div>

      <button
        type="button"
        data-testid="composer-menu-files"
        onClick={() => {
          onSelectCommand('file');
          onClose();
        }}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <IconPaperclip size={14} className="text-zv-muted group-hover:text-zv-primary shrink-0" />
        <span className="font-medium text-zv-primary truncate">{t('composer.commandMenu.file')}</span>
      </button>

      <button
        type="button"
        data-testid="composer-menu-mentions"
        onClick={() => {
          onSelectCommand('@');
          onClose();
        }}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <IconAt size={14} className="text-zv-muted group-hover:text-zv-primary shrink-0" />
        <span className="font-medium text-zv-primary truncate">{t('composer.commandMenu.mentions')}</span>
      </button>

      <button
        type="button"
        data-testid="composer-menu-url"
        onClick={() => {
          onSelectCommand('url');
          onClose();
        }}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <IconLink size={14} className="text-zv-muted group-hover:text-zv-primary shrink-0" />
        <span className="font-medium text-zv-primary truncate">{t('codex.addSource.labelUrl')}</span>
      </button>

      <button
        type="button"
        data-testid="composer-menu-screenshot"
        onClick={() => {
          onSelectCommand('screenshot');
          onClose();
        }}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <IconCamera size={14} className="text-zv-muted group-hover:text-zv-primary shrink-0" />
        <span className="font-medium text-zv-primary truncate">{t('composer.quickScreenshot')}</span>
      </button>

      <button
        type="button"
        data-testid="composer-menu-actions"
        onClick={() => {
          onSelectCommand('/');
          onClose();
        }}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <IconSlash size={14} className="text-zv-muted group-hover:text-zv-primary shrink-0" />
        <span className="font-medium text-zv-primary truncate">{t('composer.commandMenu.actions')}</span>
      </button>

      <button
        type="button"
        data-testid="composer-menu-connectors"
        onClick={() => {
          onSelectCommand('/connectors');
          onClose();
        }}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <IconPlug size={14} className="text-zv-muted group-hover:text-zv-primary shrink-0" />
        <span className="font-medium text-zv-primary truncate">{t('composer.commandMenu.connectors')}</span>
      </button>

      {onToggleWebSearch && (
        <>
          <div className="my-1 border-t border-zv-line/50" />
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
                size={14}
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
        </>
      )}
    </div>
  );
};
