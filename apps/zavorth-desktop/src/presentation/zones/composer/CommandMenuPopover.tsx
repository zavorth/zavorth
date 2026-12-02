import React from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconPaperclip,
  IconDownload,
  IconCrosshair,
  IconPlug,
} from '@tabler/icons-react';

export interface CommandMenuPopoverProps {
  readonly onSelectCommand: (cmd: string) => void;
  readonly onClose: () => void;
}

export const CommandMenuPopover: React.FC<CommandMenuPopoverProps> = ({
  onSelectCommand,
  onClose,
}) => {
  const t = useTranslator();
  return (
    <div
      data-testid="composer-attach-menu"
      className="absolute bottom-full left-0 mb-2 w-[212px] bg-zv-surface/95 backdrop-blur-xl border border-zv-line/80 rounded-xl shadow-zv-xl p-1 z-50 flex flex-col gap-0.5 text-[12px] text-zv-primary select-none motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-150"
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
