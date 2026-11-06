import React from 'react';
import { ZavorthMascot, MascotMood } from '../mascot/ZavorthMascot';
import { ThemeSwitcher } from '../atoms/ThemeSwitcher';
import { ThemeId } from '@application/ports/IThemeEnginePort';
import { IconSearch, IconActivity } from '@tabler/icons-react';

export interface HeaderBridgeProps {
  readonly currentSector: string;
  readonly activeTheme: ThemeId;
  readonly onThemeChange: (theme: ThemeId) => void;
  readonly mascotMood?: MascotMood;
  readonly latencyMs?: number;
  readonly onOpenCommandPalette?: () => void;
}

export const HeaderBridge: React.FC<HeaderBridgeProps> = ({
  currentSector,
  activeTheme,
  onThemeChange,
  mascotMood = 'idle',
  latencyMs = 14,
  onOpenCommandPalette,
}) => {
  return (
    <header className="h-14 border-b border-white/[0.07] bg-[#090a0f]/80 backdrop-blur-md px-4 flex items-center justify-between shrink-0 select-none z-30">
      {/* Left: Brand + Breadcrumb */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 pr-3 border-r border-white/[0.08]">
          <ZavorthMascot mood={mascotMood} size={28} />
          <span className="font-semibold text-sm tracking-tight text-white">Zavorth</span>
          <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold">
            Cockpit
          </span>
        </div>

        <nav className="hidden sm:flex items-center gap-1.5 text-xs text-slate-400" aria-label="Breadcrumb">
          <span className="hover:text-slate-200 transition-colors cursor-default">Fleet</span>
          <span className="text-slate-600">&gt;</span>
          <span className="text-slate-200 font-medium capitalize">{currentSector}</span>
        </nav>
      </div>

      {/* Center: Search / Command Palette Trigger */}
      <div className="hidden md:flex items-center justify-center">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="flex items-center gap-2 h-8 px-3.5 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06] text-slate-400 hover:text-slate-200 transition-all text-xs cursor-pointer group w-64"
        >
          <IconSearch size={14} className="group-hover:text-emerald-400 transition-colors" />
          <span className="grow text-left">Search commands or nodes...</span>
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-slate-400 border border-white/[0.08]">
            Ctrl K
          </kbd>
        </button>
      </div>

      {/* Right: Telemetry Pulse + Theme Switcher */}
      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/5 border border-emerald-500/15 text-emerald-300 text-xs font-mono">
          <IconActivity size={13} className="text-emerald-400 animate-pulse" />
          <span className="text-[11px] font-medium">{latencyMs}ms</span>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
        </div>

        <ThemeSwitcher activeTheme={activeTheme} onThemeChange={onThemeChange} />
      </div>
    </header>
  );
};
