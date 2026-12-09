import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCoins,
  IconDeviceDesktop,
  IconFolders,
  IconMoon,
  IconServer,
  IconSettings,
  IconSparkles,
  IconSun,
  IconUser,
} from '@tabler/icons-react';
import {
  ZAVORTH_MODE_ATTRIBUTE,
  persistMode,
  readStoredMode,
  readSystemMode,
  resolveThemeMode,
  useTranslator,
  type ThemeMode,
} from '@zavorth/ui';
import { openSurface } from '@/core/shell/SurfaceBus';
import { openSettings, systemInfoStore } from '@/core/settings/SettingsBus';

export interface OperatorAccountPopoverProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onOpenPetDex: () => void;
  readonly displayName: string;
  readonly handle: string;
}

function nextThemeMode(current: ThemeMode): ThemeMode {
  if (current === 'system') return 'light';
  if (current === 'light') return 'dark';
  return 'system';
}

export const OperatorAccountPopover: React.FC<OperatorAccountPopoverProps> = ({
  isOpen,
  onClose,
  onOpenPetDex,
  displayName,
  handle,
}) => {
  const t = useTranslator();
  const sysInfo = useStore(systemInfoStore);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => readStoredMode());
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCycleThemeMode = () => {
    const next = nextThemeMode(themeMode);
    setThemeMode(next);
    persistMode(next);
    if (typeof document !== 'undefined') {
      const resolved = resolveThemeMode(next, readSystemMode());
      document.documentElement.setAttribute(ZAVORTH_MODE_ATTRIBUTE, resolved);
    }
  };

  const appVersion = sysInfo?.appVersion || '2.0.0';

  const rowClass =
    'flex w-[calc(100%-8px)] mx-1 h-8 items-center justify-between gap-2 rounded-lg px-2 text-left text-[12.5px] text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer';

  return (
    <div
      ref={popoverRef}
      data-testid="operator-account-popover"
      role="menu"
      aria-label={`${displayName} (${handle})`}
      className="absolute bottom-[58px] left-2 right-2 z-50 max-h-[calc(100vh-88px)] overflow-y-auto rounded-xl border border-zv-line bg-zv-canvas shadow-zv-xl py-1.5 text-[12.5px] select-none zv-animate-menu"
    >
      {/* Profile link (avoids duplicating the bottom trigger identity block) */}
      <button
        type="button"
        role="menuitem"
        data-testid="operator-menu-profile"
        onClick={() => {
          onClose();
          openSurface('profile');
        }}
        className={rowClass}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <IconUser size={15} stroke={1.6} className="shrink-0 text-zv-muted" />
          <span className="truncate">{t('operator.menu.profile')}</span>
        </span>
      </button>

      <div className="my-1 border-t border-zv-line/65" role="separator" />

      {/* Core Navigation Rows */}
      <button
        type="button"
        role="menuitem"
        data-testid="operator-menu-settings"
        onClick={() => {
          onClose();
          openSettings();
        }}
        className={rowClass}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <IconSettings size={15} stroke={1.6} className="shrink-0 text-zv-muted" />
          <span className="truncate">{t('operator.menu.settings')}</span>
        </span>
        <span className="font-mono text-[10.5px] text-zv-muted shrink-0">Ctrl+,</span>
      </button>

      <button
        type="button"
        role="menuitem"
        data-testid="operator-menu-usage"
        onClick={() => {
          onClose();
          openSurface('usage');
        }}
        className={rowClass}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <IconCoins size={15} stroke={1.6} className="shrink-0 text-zv-muted" />
          <span className="truncate">{t('operator.menu.usage')}</span>
        </span>
      </button>

      <button
        type="button"
        role="menuitem"
        data-testid="operator-menu-artifacts"
        onClick={() => {
          onClose();
          openSurface('artifacts');
        }}
        className={rowClass}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <IconFolders size={15} stroke={1.6} className="shrink-0 text-zv-muted" />
          <span className="truncate">{t('operator.menu.artifacts')}</span>
        </span>
      </button>

      <button
        type="button"
        role="menuitem"
        data-testid="operator-menu-machines"
        onClick={() => {
          onClose();
          openSettings('machines');
        }}
        className={rowClass}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <IconServer size={15} stroke={1.6} className="shrink-0 text-zv-muted" />
          <span className="truncate">{t('operator.menu.machines')}</span>
        </span>
      </button>

      <div className="my-1 border-t border-zv-line/65" role="separator" />

      {/* Companion */}
      <button
        type="button"
        role="menuitem"
        data-testid="operator-menu-pet-dex"
        onClick={() => {
          onClose();
          onOpenPetDex();
        }}
        className={rowClass}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <IconSparkles size={15} stroke={1.6} className="shrink-0 text-zv-muted" />
          <span className="truncate">{t('operator.menu.petDex')}</span>
        </span>
      </button>

      <div className="my-1 border-t border-zv-line/65" role="separator" />

      {/* Cockpit Signature Footer: Build Chip + Theme Mode Switch */}
      <div className="flex items-center justify-between px-2.5 pt-0.5">
        <button
          type="button"
          data-testid="operator-build-chip"
          onClick={() => {
            onClose();
            openSettings('about');
          }}
          className="rounded-md px-1.5 py-1 font-mono text-[11px] text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
        >
          {`v${appVersion}`}
        </button>

        <button
          type="button"
          data-testid="operator-theme-toggle"
          onClick={handleCycleThemeMode}
          title={themeMode}
          aria-label={themeMode}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
        >
          {themeMode === 'system' ? (
            <IconDeviceDesktop size={14} stroke={1.7} />
          ) : themeMode === 'light' ? (
            <IconSun size={14} stroke={1.7} />
          ) : (
            <IconMoon size={14} stroke={1.7} />
          )}
        </button>
      </div>
    </div>
  );
};
