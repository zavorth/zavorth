import React from 'react';
import {
  IconPaperclip,
  IconShieldCheck,
  IconDatabase,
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
  return (
    <div className="absolute bottom-full left-0 mb-2 w-[260px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1.5 z-50 flex flex-col gap-0.5 text-[12px] text-zv-primary select-none">
      {/* Add Section */}
      <div className="px-2 pt-1 pb-0.5 text-[10px] font-semibold text-zv-muted uppercase tracking-wider">
        Add
      </div>

      <button
        onClick={() => {
          onSelectCommand('file');
          onClose();
        }}
        className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group"
      >
        <IconPaperclip size={13} className="text-zv-secondary group-hover:text-zv-primary" />
        <span className="font-medium text-zv-primary">File</span>
      </button>

      {/* Commands Section */}
      <div className="px-2 pt-1 pb-0.5 text-[10px] font-semibold text-zv-muted uppercase tracking-wider border-t border-zv-line mt-0.5">
        Commands
      </div>

      <button
        onClick={() => {
          onSelectCommand('/permission');
          onClose();
        }}
        className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group"
      >
        <div className="flex items-center gap-2">
          <IconShieldCheck size={13} className="text-zv-secondary group-hover:text-zv-primary" />
          <span className="font-medium text-zv-primary">Permission</span>
        </div>
        <span className="text-[10.5px] text-zv-muted truncate max-w-[120px]">
          Sandbox presets
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/model');
          onClose();
        }}
        className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group"
      >
        <div className="flex items-center gap-2">
          <IconDatabase size={13} className="text-zv-secondary group-hover:text-zv-primary" />
          <span className="font-medium text-zv-primary">Model</span>
        </div>
        <span className="text-[10.5px] text-zv-muted truncate max-w-[120px]">
          Switch engine
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/export');
          onClose();
        }}
        className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group"
      >
        <div className="flex items-center gap-2">
          <IconDownload size={13} className="text-zv-secondary group-hover:text-zv-primary" />
          <span className="font-medium text-zv-primary">Export</span>
        </div>
        <span className="text-[10.5px] text-zv-muted truncate max-w-[120px]">
          ZIP archive
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/preview-select');
          onClose();
        }}
        className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group"
      >
        <div className="flex items-center gap-2">
          <IconCrosshair size={13} className="text-zv-secondary group-hover:text-zv-primary" />
          <span className="font-medium text-zv-primary">preview-select</span>
        </div>
        <span className="text-[10.5px] text-zv-muted truncate max-w-[120px]">
          Attach element
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/connectors');
          onClose();
        }}
        className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-zv-hover transition-colors text-left group"
      >
        <div className="flex items-center gap-2">
          <IconPlug size={13} className="text-zv-secondary group-hover:text-zv-primary" />
          <span className="font-medium text-zv-primary">Connectors</span>
        </div>
        <span className="text-[10.5px] text-zv-muted truncate max-w-[120px]">
          MCP tools
        </span>
      </button>
    </div>
  );
};
