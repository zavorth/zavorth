import React, { useState } from 'react';
import {
  IconSearch,
  IconDeviceDesktop,
  IconUser,
  IconCloud,
  IconCheck,
  IconPlus,
} from '@tabler/icons-react';

export interface EnvironmentPopoverProps {
  readonly currentEnv: string;
  readonly onSelectEnv: (env: string) => void;
  readonly onClose: () => void;
}

export const EnvironmentPopover: React.FC<EnvironmentPopoverProps> = ({
  currentEnv,
  onSelectEnv,
  onClose,
}) => {
  const [search, setSearch] = useState('');

  return (
    <div className="absolute bottom-full left-0 mb-2 w-[320px] bg-[#1e1d24] border border-[#2e2d38] rounded-2xl shadow-2xl p-2 z-50 flex flex-col gap-1 text-[12.5px] text-[#f0edf5] select-none">
      {/* Search Bar */}
      <div className="h-8 px-2.5 rounded-lg bg-[#25242d] border border-[#302f3a] flex items-center gap-2 mb-1">
        <IconSearch size={13} className="text-[#787584]" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search environments..."
          className="bg-transparent border-0 outline-none text-[12px] text-[#f0edf5] placeholder-[#787584] w-full"
          autoFocus
        />
      </div>

      {/* Starred Section */}
      <div className="px-2 pt-1 pb-0.5 text-[10.5px] font-semibold text-[#6e6b78] uppercase tracking-wider">
        Starred
      </div>
      <button
        onClick={() => {
          onSelectEnv('This computer');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#282732] transition-colors text-left"
      >
        <div className="flex items-center gap-2 text-[#f0edf5]">
          <IconDeviceDesktop size={14} className="text-[#8c8998]" />
          <span>This computer</span>
        </div>
        {currentEnv === 'This computer' && (
          <IconCheck size={14} className="text-[#388bfd]" />
        )}
      </button>

      {/* Local Section */}
      <div className="px-2 pt-1.5 pb-0.5 text-[10.5px] font-semibold text-[#6e6b78] uppercase tracking-wider border-t border-[#282732] mt-1">
        Local
      </div>
      <button
        onClick={() => {
          onSelectEnv('programeai');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#282732] transition-colors text-left"
      >
        <div className="flex items-center gap-2 text-[#f0edf5]">
          <IconUser size={14} className="text-[#8c8998]" />
          <span>programeai</span>
        </div>
        {currentEnv === 'programeai' && (
          <IconCheck size={14} className="text-[#388bfd]" />
        )}
      </button>

      <button
        onClick={() => {
          onSelectEnv('quantbrasil');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#282732] transition-colors text-left"
      >
        <div className="flex items-center gap-2 text-[#f0edf5]">
          <IconUser size={14} className="text-[#8c8998]" />
          <span>quantbrasil</span>
        </div>
        {currentEnv === 'quantbrasil' && (
          <IconCheck size={14} className="text-[#388bfd]" />
        )}
      </button>

      {/* Cloud Section */}
      <div className="px-2 pt-1.5 pb-0.5 text-[10.5px] font-semibold text-[#6e6b78] uppercase tracking-wider border-t border-[#282732] mt-1">
        Cloud
      </div>
      <button
        onClick={() => {
          onSelectEnv('Auto');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#282732] transition-colors text-left"
      >
        <div className="flex flex-col text-left">
          <span className="text-[#f0edf5]">Auto</span>
          <span className="text-[10.5px] text-[#6e6b78]">Will use Default</span>
        </div>
      </button>

      <button
        onClick={() => {
          onSelectEnv('Default');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#282732] transition-colors text-left"
      >
        <div className="flex items-center gap-2 text-[#f0edf5]">
          <IconCloud size={14} className="text-[#8c8998]" />
          <span>Default</span>
        </div>
      </button>

      <button
        onClick={() => {
          onSelectEnv('bambu-printer-mcp');
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[#282732] transition-colors text-left"
      >
        <div className="flex items-center gap-2 text-[#f0edf5]">
          <IconCloud size={14} className="text-[#8c8998]" />
          <span>bambu-printer-mcp</span>
        </div>
      </button>

      {/* Footer: + New Environment */}
      <div className="pt-1 border-t border-[#282732] mt-1">
        <button className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#282732] text-[#8c8998] hover:text-[#f0edf5] transition-colors text-left">
          <IconPlus size={14} />
          <span>New environment</span>
        </button>
      </div>
    </div>
  );
};
