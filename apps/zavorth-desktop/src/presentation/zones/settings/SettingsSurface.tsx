import React from 'react';
import { useStore } from '@nanostores/react';
import { SettingsModal } from './SettingsModal';
import { closeSettings } from '@/core/settings/SettingsBus';
import { activeSurfaceStore } from '@/core/shell/SurfaceBus';

export interface SettingsSurfaceProps {
  readonly className?: string;
}

/**
 * Settings surface adapter.
 * Re-exports SettingsModal overlay for compatibility with existing imports.
 */
export const SettingsSurface: React.FC<SettingsSurfaceProps> = () => {
  const activeSurface = useStore(activeSurfaceStore);

  return (
    <SettingsModal
      isOpen={activeSurface === 'settings'}
      onClose={closeSettings}
    />
  );
};
