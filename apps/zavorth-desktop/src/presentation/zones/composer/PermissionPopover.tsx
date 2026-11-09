import React from 'react';
import { IconShieldCheck, IconLock, IconBolt, IconCheck } from '@tabler/icons-react';

export interface PermissionPopoverProps {
  readonly currentMode: string;
  readonly onSelectMode: (mode: string) => void;
  readonly onClose: () => void;
}

export const PermissionPopover: React.FC<PermissionPopoverProps> = ({
  currentMode,
  onSelectMode,
  onClose,
}) => {
  const modes = [
    {
      id: 'Workspace Write',
      title: 'Workspace Write',
      description: 'Read and edit files inside workspace, run audited terminal commands',
      icon: IconShieldCheck,
    },
    {
      id: 'Workspace Read',
      title: 'Workspace Read',
      description: 'Strict read-only sandbox. Agent cannot write files or execute scripts',
      icon: IconLock,
    },
    {
      id: 'Full Access',
      title: 'Full Access',
      description: 'Unrestricted execution on host environment with full network capability',
      icon: IconBolt,
    },
  ];

  return (
    <div className="absolute bottom-full left-0 mb-2 w-[280px] bg-[#1a1921] border border-[#2c2b38] rounded-xl shadow-2xl p-1.5 z-50 flex flex-col gap-1 text-[12px] text-[#ededef] select-none animate-in fade-in zoom-in-95 duration-100">
      <div className="px-2 pt-1 pb-0.5 text-[10px] font-semibold text-[#6c6978] uppercase tracking-wider">
        Permission Preset
      </div>

      {modes.map((m) => {
        const isSelected = currentMode === m.id;
        const IconComponent = m.icon;
        return (
          <button
            key={m.id}
            onClick={() => {
              onSelectMode(m.id);
              onClose();
            }}
            className={`flex items-start gap-2.5 p-2 rounded-lg text-left transition-colors cursor-pointer ${
              isSelected ? 'bg-[#252432] text-white' : 'hover:bg-[#201f2a] text-[#c4c1d2]'
            }`}
          >
            <IconComponent size={15} className={`mt-0.5 shrink-0 ${isSelected ? 'text-[#388bfd]' : 'text-[#8e8b9d]'}`} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[12px]">{m.title}</span>
                {isSelected && <IconCheck size={13} className="text-[#388bfd]" />}
              </div>
              <p className="text-[10.5px] text-[#6c6978] leading-tight mt-0.5">{m.description}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
};
