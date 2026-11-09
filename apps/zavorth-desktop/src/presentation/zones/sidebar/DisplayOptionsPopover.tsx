import React, { useRef, useEffect } from 'react';
import {
  IconChevronRight,
  IconCheck,
} from '@tabler/icons-react';

export interface DisplayOptionsPopoverProps {
  readonly onClose: () => void;
}

export const DisplayOptionsPopover: React.FC<DisplayOptionsPopoverProps> = ({ onClose }) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Display Options"
      className="absolute right-0 top-full mt-1 w-[220px] bg-[#1a1923] border border-[#2c2b3d] rounded-xl shadow-2xl p-1 z-50 flex flex-col gap-0.5 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {/* 1. Group By */}
      <button
        type="button"
        role="menuitem"
        onClick={onClose}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-[#ededef] hover:bg-[#252433] transition-colors cursor-pointer"
      >
        <span>Group By</span>
        <div className="flex items-center gap-1 text-[#8c8998] text-[11px]">
          <span>Project</span>
          <IconChevronRight size={11} />
        </div>
      </button>

      {/* 2. Sort Conversations */}
      <button
        type="button"
        role="menuitem"
        onClick={onClose}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-[#ededef] hover:bg-[#252433] transition-colors cursor-pointer"
      >
        <span>Sort Conversations</span>
        <div className="flex items-center gap-1 text-[#8c8998] text-[11px]">
          <span>Last Updated</span>
          <IconChevronRight size={11} />
        </div>
      </button>

      {/* 3. Sort Projects */}
      <button
        type="button"
        role="menuitem"
        onClick={onClose}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-[#ededef] hover:bg-[#252433] transition-colors cursor-pointer"
      >
        <span>Sort Projects</span>
        <div className="flex items-center gap-1 text-[#8c8998] text-[11px]">
          <span>Custom Order</span>
          <IconChevronRight size={11} />
        </div>
      </button>

      {/* Divider */}
      <div className="border-t border-[#252433] my-0.5" />

      {/* 4. Filter */}
      <button
        type="button"
        role="menuitem"
        onClick={onClose}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-[#ededef] hover:bg-[#252433] transition-colors cursor-pointer"
      >
        <span>Filter</span>
        <IconChevronRight size={11} className="text-[#8c8998]" />
      </button>

      {/* 5. Display */}
      <button
        type="button"
        role="menuitem"
        onClick={onClose}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-[#ededef] hover:bg-[#252433] transition-colors cursor-pointer"
      >
        <span>Display</span>
        <IconChevronRight size={11} className="text-[#8c8998]" />
      </button>

      {/* 6. Auto Pin */}
      <button
        type="button"
        role="menuitem"
        onClick={onClose}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-[#8c8998] hover:text-[#ededef] hover:bg-[#252433] transition-colors cursor-pointer"
      >
        <span>Auto Pin</span>
      </button>

      {/* 7. Archived Only */}
      <button
        type="button"
        role="menuitem"
        onClick={onClose}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-[#8c8998] hover:text-[#ededef] hover:bg-[#252433] transition-colors cursor-pointer"
      >
        <span>Archived Only</span>
      </button>

      {/* Divider */}
      <div className="border-t border-[#252433] my-0.5" />

      {/* 8. Mark All as Read */}
      <button
        type="button"
        role="menuitem"
        onClick={onClose}
        className="flex items-center px-2.5 py-1.5 rounded-lg text-left text-[#ededef] hover:bg-[#252433] transition-colors cursor-pointer"
      >
        <span>Mark All as Read</span>
      </button>
    </div>
  );
};
