import React, { useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { hudModeStore } from '../../core/shell/LayoutBus';
import {
  hideFloatingSurface,
  initReducedMotionListener,
  showFloatingSurface,
  toggleFloatingSurface,
} from '../../core/surfaces';
import { DesktopIslandSurface } from './DesktopIslandSurface';
import { DesktopHudSurface } from './DesktopHudSurface';
import { DesktopCompanionSurface } from './DesktopCompanionSurface';
import { DesktopQuickEntrySurface } from './DesktopQuickEntrySurface';
import { DesktopWakeIndicatorSurface } from './DesktopWakeIndicatorSurface';

export const FloatingSurfacesHost: React.FC = () => {
  const isHudMode = useStore(hudModeStore);

  useEffect(() => {
    const cleanupReducedMotion = initReducedMotionListener();

    // Hotkey listener for Quick Entry: Ctrl+Shift+Space
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'Space') {
        e.preventDefault();
        toggleFloatingSurface('quick-entry');
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      cleanupReducedMotion();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Sync titlebar HUD toggle with HUD floating surface
  useEffect(() => {
    if (isHudMode) {
      showFloatingSurface('hud');
    } else {
      hideFloatingSurface('hud', 'hud-mode-off');
    }
  }, [isHudMode]);

  return (
    <div
      data-testid="desktop-floating-surfaces-host"
      className="pointer-events-none fixed inset-0 overflow-hidden z-40"
    >
      <DesktopIslandSurface />
      <DesktopHudSurface />
      <DesktopCompanionSurface />
      <DesktopQuickEntrySurface />
      <DesktopWakeIndicatorSurface />
    </div>
  );
};
