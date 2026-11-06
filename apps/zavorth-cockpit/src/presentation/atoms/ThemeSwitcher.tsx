import React from 'react';
import { ThemeId } from '@application/ports/IThemeEnginePort';
import { IconMoon, IconSun, IconSparkles } from '@tabler/icons-react';

export interface ThemeSwitcherProps {
  readonly activeTheme: ThemeId;
  readonly onThemeChange: (theme: ThemeId) => void;
  readonly className?: string;
}

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({
  activeTheme,
  onThemeChange,
  className = '',
}) => {
  const cycleTheme = () => {
    if (activeTheme === 'zavorth-dark') {
      onThemeChange('zavorth-obsidian');
    } else if (activeTheme === 'zavorth-obsidian') {
      onThemeChange('zavorth-midnight');
    } else {
      onThemeChange('zavorth-dark');
    }
  };

  const getThemeIcon = () => {
    switch (activeTheme) {
      case 'zavorth-obsidian':
        return <IconSparkles size={15} className="text-amber-300" />;
      case 'zavorth-midnight':
        return <IconSun size={15} className="text-cyan-300" />;
      case 'zavorth-dark':
      default:
        return <IconMoon size={15} className="text-emerald-400" />;
    }
  };

  const getThemeLabel = () => {
    switch (activeTheme) {
      case 'zavorth-obsidian':
        return 'Obsidian';
      case 'zavorth-midnight':
        return 'Midnight';
      case 'zavorth-dark':
      default:
        return 'Dark';
    }
  };

  return (
    <button
      type="button"
      onClick={cycleTheme}
      title={`Theme: ${getThemeLabel()} (Click to toggle)`}
      className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] text-slate-300 hover:text-white transition-all text-xs cursor-pointer select-none ${className}`}
    >
      {getThemeIcon()}
      <span className="hidden sm:inline font-medium text-[11px]">{getThemeLabel()}</span>
    </button>
  );
};
