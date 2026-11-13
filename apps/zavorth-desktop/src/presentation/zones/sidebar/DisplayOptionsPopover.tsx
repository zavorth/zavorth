import React, { useRef, useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconChevronRight,
  IconCheck,
} from '@tabler/icons-react';
import { ThemePicker, useTheme, useTranslator } from '@zavorth/ui';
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
  const themePanelRef = useRef<HTMLDivElement>(null);
  const groupBy = useStore(groupByStore);
  const sortOrder = useStore(sortOrderStore);
  const autoPin = useStore(autoPinStore);
  const archivedOnly = useStore(showArchivedOnlyStore);
  const theme = useTheme();
  const [isThemeOpen, setIsThemeOpen] = useState(false);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      const insideMenu = menuRef.current?.contains(target) ?? false;
      const insideThemePanel = themePanelRef.current?.contains(target) ?? false;

      if (!insideMenu && !insideThemePanel) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [onClose]);

  return (
    <>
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

        {/* Divider */}
        <div className="border-t border-zv-line my-0.5" />

        {/* 3. Auto Pin */}
        <button
          type="button"
          role="menuitem"
          onClick={() => toggleAutoPin()}
          className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
        >
          <span>{t('display.autoPin')}</span>
          {autoPin && <IconCheck size={12} className="text-zv-primary" />}
        </button>

        {/* 4. Archived Only */}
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

        {/* 5. Mark All as Read */}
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

        {/* Divider */}
        <div className="border-t border-zv-line my-0.5" />

        {/* 6. Theme */}
        <button
          type="button"
          role="menuitem"
          aria-expanded={isThemeOpen}
          aria-controls="zv-theme-panel"
          onClick={() => setIsThemeOpen((open) => !open)}
          className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
        >
          <span>{t('display.theme')}</span>
          <div className="flex items-center gap-1.5 text-zv-secondary text-[11px]">
            <span>{t(theme.committedSkin.labelKey)}</span>
            <IconChevronRight
              size={11}
              className={`transition-transform ${isThemeOpen ? 'rotate-90' : ''}`}
            />
          </div>
        </button>
      </div>

      {/*
        The picker is a panel of its own, not a child of the menu: a menu
        holds menu items, and a radiogroup of twenty-three palettes is not
        one. The panel opens beside the menu, where the eye already is.
      */}
      {isThemeOpen && (
        <div
          id="zv-theme-panel"
          ref={themePanelRef}
          role="group"
          aria-label={t('display.theme')}
          style={{ top: `${top}px`, left: '484px' }}
          className="fixed w-[360px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-2 z-50 animate-in fade-in zoom-in-95 duration-100"
        >
          <ThemePicker />
        </div>
      )}
    </>
  );
};
