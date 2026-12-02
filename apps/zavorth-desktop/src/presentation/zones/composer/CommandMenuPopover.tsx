import React from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconPaperclip,
  IconShieldCheck,
  IconDatabase,
  IconDownload,
  IconCrosshair,
  IconPlug,
  IconLayoutColumns,
  IconChartBar,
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
    <div className="absolute bottom-full left-0 mb-2 w-[272px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1.5 z-50 flex flex-col gap-0.5 text-[12px] text-zv-primary select-none motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-150">
      {/* Add Section */}
      <div className="px-2 pt-1 pb-0.5 text-[10px] font-semibold text-zv-muted uppercase tracking-wider">
        {t('action.add')}
      </div>

      <button
        onClick={() => {
          onSelectCommand('file');
          onClose();
        }}
        className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <IconPaperclip size={13} className="text-zv-secondary group-hover:text-zv-primary" />
        <span className="font-medium text-zv-primary">{t('composer.commandMenu.file')}</span>
      </button>

      {/* Commands Section */}
      <div className="px-2 pt-1 pb-0.5 text-[10px] font-semibold text-zv-muted uppercase tracking-wider border-t border-zv-line mt-0.5">
        {t('composer.commandMenu.commands')}
      </div>

      <button
        onClick={() => {
          onSelectCommand('/permission');
          onClose();
        }}
        className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <IconShieldCheck size={13} className="text-zv-secondary group-hover:text-zv-primary" />
          <span className="font-medium text-zv-primary">{t('composer.commandMenu.permission')}</span>
        </div>
        <span className="text-[10.5px] text-zv-muted truncate max-w-[120px]">
          {t('composer.commandMenu.sandbox')}
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/model');
          onClose();
        }}
        className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <IconDatabase size={13} className="text-zv-secondary group-hover:text-zv-primary" />
          <span className="font-medium text-zv-primary">{t('composer.commandMenu.model')}</span>
        </div>
        <span className="text-[10.5px] text-zv-muted truncate max-w-[120px]">
          {t('composer.commandMenu.engine')}
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/export');
          onClose();
        }}
        className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <IconDownload size={13} className="text-zv-secondary group-hover:text-zv-primary" />
          <span className="font-medium text-zv-primary">{t('composer.commandMenu.export')}</span>
        </div>
        <span className="text-[10.5px] text-zv-muted truncate max-w-[120px]">
          {t('composer.commandMenu.exportZip')}
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/preview-select');
          onClose();
        }}
        className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <IconCrosshair size={13} className="text-zv-secondary group-hover:text-zv-primary" />
          <span className="font-medium text-zv-primary">preview-select</span>
        </div>
        <span className="text-[10.5px] text-zv-muted truncate max-w-[120px]">
          {t('composer.commandMenu.attachElement')}
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/connectors');
          onClose();
        }}
        className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <IconPlug size={13} className="text-zv-secondary group-hover:text-zv-primary" />
          <span className="font-medium text-zv-primary">{t('composer.commandMenu.connectors')}</span>
        </div>
        <span className="text-[10.5px] text-zv-muted truncate max-w-[120px]">
          {t('composer.commandMenu.mcpTools')}
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/split');
          onClose();
        }}
        className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <IconLayoutColumns size={13} className="text-zv-secondary group-hover:text-zv-primary" />
          <span className="font-medium text-zv-primary">/split</span>
        </div>
        <span className="text-[10.5px] text-zv-muted truncate max-w-[120px]">
          {t('commandPalette.action.toggleSplit')}
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/usage');
          onClose();
        }}
        className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <IconChartBar size={13} className="text-zv-secondary group-hover:text-zv-primary" />
          <span className="font-medium text-zv-primary">/usage</span>
        </div>
        <span className="text-[10.5px] text-zv-muted truncate max-w-[120px]">
          {t('blocoC.usage.title')}
        </span>
      </button>
    </div>
  );
};
