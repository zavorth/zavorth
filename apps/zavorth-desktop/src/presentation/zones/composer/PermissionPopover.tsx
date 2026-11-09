import React from 'react';
import { IconCheck } from '@tabler/icons-react';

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
    { id: 'Auto', title: 'Auto', isRecommended: true },
    { id: 'Manual', title: 'Manual', isRecommended: false },
    { id: 'Accept edits', title: 'Accept edits', isRecommended: false },
    { id: 'Plan', title: 'Plan', isRecommended: false },
    { id: 'Bypass permissions', title: 'Bypass permissions', isRecommended: false },
  ];

  return (
    <div className="absolute bottom-full left-0 mb-2 w-[220px] bg-[#1a1921] border border-[#2c2a38] rounded-xl shadow-2xl p-1 z-50 flex flex-col gap-0.5 text-[12.5px] select-none animate-in fade-in zoom-in-95 duration-100">
      <div className="px-2.5 pt-1.5 pb-1 text-[10px] font-semibold text-[#656372] uppercase tracking-wider">
        Permissions
      </div>

      {modes.map((m) => {
        const isSelected = currentMode === m.id || (currentMode === 'Workspace Write' && m.id === 'Auto') || (currentMode === 'Full Access' && m.id === 'Bypass permissions');
        return (
          <button
            key={m.id}
            onClick={() => {
              onSelectMode(m.id);
              onClose();
            }}
            className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
              isSelected
                ? 'bg-[#272534] text-[#ededef] font-medium'
                : 'text-[#8c8998] hover:bg-[#201f29] hover:text-[#ededef]'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span>{m.title}</span>
              {m.isRecommended && (
                <span className="text-[9.5px] font-medium px-1.5 py-0.2 rounded bg-[#2b253b] text-[#c084fc] border border-[#3b3252]">
                  Rec
                </span>
              )}
            </div>
            {isSelected && <IconCheck size={13} className="text-[#388bfd]" />}
          </button>
        );
      })}
    </div>
  );
};
