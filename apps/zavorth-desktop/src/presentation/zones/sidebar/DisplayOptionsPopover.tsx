import React, { useRef, useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconChevronRight,
  IconCheck,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { MessageKey } from '@zavorth/ui';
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
import {
  setThemePreference,
  themePreferenceStore,
  type ThemePreference,
} from '@/core/theme/ThemeBus';

export interface DisplayOptionsPopoverProps {
  readonly top?: number;
  readonly onClose: () => void;
}

const THEME_OPTIONS: readonly { value: ThemePreference; label: MessageKey }[] = [
  { value: 'light', label: 'display.themeLight' },
  { value: 'dark', label: 'display.themeDark' },
  { value: 'system', label: 'display.themeSystem' },
];

export const DisplayOptionsPopover: React.FC<DisplayOptionsPopoverProps> = ({ top = 120, onClose }) => {
  const t = useTranslator();
  const menuRef = useRef<HTMLDivElement>(null);
  const groupBy = useStore(groupByStore);
  const sortOrder = useStore(sortOrderStore);
  const autoPin = useStore(autoPinStore);
  const archivedOnly = useStore(showArchivedOnlyStore);
  const themePreference = useStore(themePreferenceStore);
  const [isThemeOpen, setIsThemeOpen] = useState(false);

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
        onClick={() => setIsThemeOpen((open) => !open)}
        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span>{t('display.theme')}</span>
        <div className="flex items-center gap-1.5 text-zv-secondary text-[11px]">
          <span>
            {themePreference === 'system'
              ? t('display.themeSystem')
              : themePreference === 'dark'
                ? t('display.themeDark')
                : t('display.themeLight')}
          </span>
          <IconChevronRight
            size={11}
            className={`transition-transform ${isThemeOpen ? 'rotate-90' : ''}`}
          />
        </div>
      </button>

      {isThemeOpen && (
        <div className="flex flex-col gap-0.5 pl-2" role="group" aria-label={t('display.theme')}>
          {THEME_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={themePreference === option.value}
              onClick={() => {
                setThemePreference(option.value);
                onClose();
              }}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <span>{t(option.label)}</span>
              {themePreference === option.value && (
                <IconCheck size={12} className="text-zv-primary" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
