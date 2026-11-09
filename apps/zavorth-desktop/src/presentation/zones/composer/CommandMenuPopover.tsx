import React from 'react';
import {
  IconPaperclip,
  IconTarget,
  IconFileText,
  IconClock,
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
    <div className="absolute bottom-full left-0 mb-2 w-[340px] bg-[#1d1c24] border border-[#2d2c3a] rounded-2xl shadow-2xl p-2 z-50 flex flex-col gap-1 text-[12.5px] text-[#f0edf5] select-none">
      {/* Add Section (Image 1 Exact) */}
      <div className="px-2 pt-1 pb-0.5 text-[10.5px] font-semibold text-[#6e6b78] uppercase tracking-wider">
        Add
      </div>

      <button
        onClick={() => {
          onSelectCommand('file');
          onClose();
        }}
        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl hover:bg-[#282734] transition-colors text-left group"
      >
        <IconPaperclip size={14} className="text-[#8e8b9a] group-hover:text-[#f0edf5]" />
        <span className="font-medium text-[#f0edf5]">File</span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/goal');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-[#282734] transition-colors text-left group"
      >
        <div className="flex items-center gap-2.5">
          <IconTarget size={14} className="text-[#8e8b9a] group-hover:text-[#f0edf5]" />
          <span className="font-medium text-[#f0edf5]">Goal</span>
        </div>
        <span className="text-[11px] text-[#6e6b78] truncate max-w-[190px]">
          Set or view the goal for a long-running task
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/plan');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-[#282734] transition-colors text-left group"
      >
        <div className="flex items-center gap-2.5">
          <IconFileText size={14} className="text-[#8e8b9a] group-hover:text-[#f0edf5]" />
          <span className="font-medium text-[#f0edf5]">Plan</span>
        </div>
        <span className="text-[11px] text-[#6e6b78] truncate max-w-[190px]">
          Enter or leave plan mode
        </span>
      </button>

      {/* Commands Section (Image 1 Exact) */}
      <div className="px-2 pt-1.5 pb-0.5 text-[10.5px] font-semibold text-[#6e6b78] uppercase tracking-wider border-t border-[#282734] mt-1">
        Commands
      </div>

      <button
        onClick={() => {
          onSelectCommand('/compact');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-[#282734] transition-colors text-left group"
      >
        <div className="flex items-center gap-2.5">
          <IconClock size={14} className="text-[#8e8b9a] group-hover:text-[#f0edf5]" />
          <span className="font-medium text-[#f0edf5]">Compact</span>
        </div>
        <span className="text-[11px] text-[#6e6b78] truncate max-w-[190px]">
          Compact older conversation history
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/permission');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-[#282734] transition-colors text-left group"
      >
        <div className="flex items-center gap-2.5">
          <IconShieldCheck size={14} className="text-[#8e8b9a] group-hover:text-[#f0edf5]" />
          <span className="font-medium text-[#f0edf5]">Permission</span>
        </div>
        <span className="text-[11px] text-[#6e6b78] truncate max-w-[190px]">
          Switch the permission preset (sandbox mode + a...
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/model');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-[#282734] transition-colors text-left group"
      >
        <div className="flex items-center gap-2.5">
          <IconDatabase size={14} className="text-[#8e8b9a] group-hover:text-[#f0edf5]" />
          <span className="font-medium text-[#f0edf5]">Model</span>
        </div>
        <span className="text-[11px] text-[#6e6b78] truncate max-w-[190px]">
          Select the model for this conversation
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/export');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-[#282734] transition-colors text-left group"
      >
        <div className="flex items-center gap-2.5">
          <IconDownload size={14} className="text-[#8e8b9a] group-hover:text-[#f0edf5]" />
          <span className="font-medium text-[#f0edf5]">Export</span>
        </div>
        <span className="text-[11px] text-[#6e6b78] truncate max-w-[190px]">
          Download this Session log as a ZIP archive
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/preview-select');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-[#282734] transition-colors text-left group"
      >
        <div className="flex items-center gap-2.5">
          <IconCrosshair size={14} className="text-[#8e8b9a] group-hover:text-[#f0edf5]" />
          <span className="font-medium text-[#f0edf5]">preview-select</span>
        </div>
        <span className="text-[11px] text-[#6e6b78] truncate max-w-[190px]">
          Attach the element picked in the Browser pane
        </span>
      </button>

      <button
        onClick={() => {
          onSelectCommand('/connectors');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-[#282734] transition-colors text-left group"
      >
        <div className="flex items-center gap-2.5">
          <IconPlug size={14} className="text-[#8e8b9a] group-hover:text-[#f0edf5]" />
          <span className="font-medium text-[#f0edf5]">Connectors</span>
        </div>
        <span className="text-[11px] text-[#6e6b78] truncate max-w-[190px]">
          Turn MCP connectors on or off for this session
        </span>
      </button>
    </div>
  );
};
