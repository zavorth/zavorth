import React, { useRef, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconChevronRight,
  IconCheck,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  groupByStore,
  sortOrderStore,
  autoPinStore,
  showArchivedOnlyStore,
  toggleGroupBy,
  toggleSortOrder,
  toggleAutoPin,
  toggleArchivedOnly,
  markAllSessionsAsRead,
} from '@/core/session/SessionBus';

export interface DisplayOptionsPopoverProps {
  readonly top?: number;
  readonly onClose: () => void;
}

export const DisplayOptionsPopover: React.FC<DisplayOptionsPopoverProps> = ({ top = 120, onClose }) => {
  const t = useTranslator();
  const menuRef = useRef<HTMLDivElement>(null);
  const groupBy = useStore(groupByStore);
  const sortOrder = useStore(sortOrderStore);
  const autoPin = useStore(autoPinStore);
  const archivedOnly = useStore(showArchivedOnlyStore);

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
      aria-label={t('display.options')}
      style={{ top: `${top}px`, left: '254px' }}
      className="fixed w-[220px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1 z-50 flex flex-col gap-0.5 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {/* 1. Group By */}
      <button
        type="button"
        role="menuitem"
        onClick={() => toggleGroupBy()}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span>{t('display.groupBy')}</span>
        <div className="flex items-center gap-1.5 text-zv-secondary text-[11px]">
          <span>{groupBy === 'project' ? 'Project' : 'None'}</span>
          <IconChevronRight size={11} />
        </div>
      </button>

      {/* 2. Sort Conversations */}
      <button
        type="button"
        role="menuitem"
        onClick={() => toggleSortOrder()}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span>{t('display.sortConversations')}</span>
        <div className="flex items-center gap-1.5 text-zv-secondary text-[11px]">
          <span>{sortOrder === 'updated' ? 'Last Updated' : 'Title'}</span>
          <IconChevronRight size={11} />
        </div>
      </button>

      {/* 3. Sort Projects */}
      <button
        type="button"
        role="menuitem"
        onClick={onClose}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span>{t('display.sortProjects')}</span>
        <div className="flex items-center gap-1.5 text-zv-secondary text-[11px]">
          <span>{t('display.customOrder')}</span>
          <IconChevronRight size={11} />
        </div>
      </button>

      {/* Divider */}
      <div className="border-t border-zv-line my-0.5" />

      {/* 4. Filter */}
      <button
        type="button"
        role="menuitem"
        onClick={onClose}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span>{t('display.filter')}</span>
        <IconChevronRight size={11} className="text-zv-secondary" />
      </button>

      {/* 5. Display */}
      <button
        type="button"
        role="menuitem"
        onClick={onClose}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span>{t('display.display')}</span>
        <IconChevronRight size={11} className="text-zv-secondary" />
      </button>

      {/* 6. Auto Pin */}
      <button
        type="button"
        role="menuitem"
        onClick={() => toggleAutoPin()}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span>{t('display.autoPin')}</span>
        {autoPin && <IconCheck size={12} className="text-zv-primary" />}
      </button>

      {/* 7. Archived Only */}
      <button
        type="button"
        role="menuitem"
        onClick={() => toggleArchivedOnly()}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span>{t('display.archivedOnly')}</span>
        {archivedOnly && <IconCheck size={12} className="text-zv-primary" />}
      </button>

      {/* Divider */}
      <div className="border-t border-zv-line my-0.5" />

      {/* 8. Mark All as Read */}
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          markAllSessionsAsRead();
          onClose();
        }}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span>{t('display.markAllRead')}</span>
      </button>
    </div>
  );
};
