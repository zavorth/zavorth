import React from 'react';
import { ThemeSwitcher } from '../atoms/ThemeSwitcher';
import { ThemeId } from '@application/ports/IThemeEnginePort';
import { IconSearch, IconActivity } from '@tabler/icons-react';

export interface HeaderBridgeProps {
  readonly currentSector: string;
  readonly activeTheme: ThemeId;
  readonly onThemeChange: (theme: ThemeId) => void;
  readonly latencyMs?: number;
  readonly onOpenCommandPalette?: () => void;
}

export const HeaderBridge: React.FC<HeaderBridgeProps> = ({
  currentSector,
  activeTheme,
  onThemeChange,
  latencyMs = 18,
  onOpenCommandPalette,
}) => {
  return (
    <header className="h-14 border-b border-white/[0.07] bg-[#07090e]/90 backdrop-blur-md px-5 flex items-center justify-between shrink-0 select-none z-30">
      {/* Left: Clean Breadcrumb Trail */}
      <nav className="flex items-center gap-2 text-xs text-slate-400" aria-label="Breadcrumb">
        <span className="font-semibold text-slate-300">Cockpit</span>
        <span className="text-slate-600">&gt;</span>
        <span className="text-slate-400">Fleet</span>
        <span className="text-slate-600">&gt;</span>
        <span className="text-emerald-400 font-semibold capitalize">{currentSector}</span>
      </nav>

      {/* Center: Search / Command Palette Trigger */}
      <div className="hidden md:flex items-center justify-center">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="flex items-center gap-2 h-8 px-3.5 rounded-lg border border-white/[0.08] bg-[#0c0e14] hover:bg-white/[0.06] text-slate-400 hover:text-slate-200 transition-all text-xs cursor-pointer group w-80 shadow-xs"
        >
          <IconSearch size={14} className="group-hover:text-emerald-400 transition-colors" />
          <span className="grow text-left">Search commands, sessions, or nodes...</span>
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-slate-400 border border-white/[0.08]">
            Ctrl K
          </kbd>
        </button>
      </div>

      {/* Right: Telemetry Pulse + Theme Switcher */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-mono">
          <IconActivity size={13} className="text-emerald-400 animate-pulse" />
          <span className="text-[11px] font-medium">{latencyMs}ms</span>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
        </div>

        <ThemeSwitcher activeTheme={activeTheme} onThemeChange={onThemeChange} />
      </div>
    </header>
  );
};
