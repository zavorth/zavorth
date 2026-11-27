import React from 'react';
import { useStore } from '@nanostores/react';
import { IslandApp } from '@/app/island';
import { islandSurfaceStateStore } from '../../core/surfaces/FloatingSurfaceBus';

export interface DesktopIslandSurfaceProps {
  readonly standalone?: boolean;
}

export const DesktopIslandSurface: React.FC<DesktopIslandSurfaceProps> = ({
  standalone = false,
}) => {
  const surfaceState = useStore(islandSurfaceStateStore);

  if (!standalone && surfaceState === 'hidden') {
    return null;
  }

  return <IslandApp standalone={standalone} />;
};
