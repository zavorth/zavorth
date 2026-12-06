import React, { useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { hudModeStore } from '../../core/shell/LayoutBus';
import {
  getOrCreateFloatingSurface,
  hideFloatingSurface,
  initReducedMotionListener,
  nativeOwnedSurfacesStore,
  setNativeOwnedSurface,
  showFloatingSurface,
  startNativeSurfaceSynchronization,
  surfaceActionLogStore,
  toggleFloatingSurface,
} from '../../core/surfaces';
import { startQuickEntryBridge } from '../../core/surfaces/QuickEntryBridge';
import { useCompanionBridge } from '../../app/companion/companion-bridge';
import { desktopBridge } from '../../core/bridge/DesktopBridge';
import {
  IPC_CHANNELS,
  SURFACE_IPC_CHANNELS,
  type SurfaceActionDispatch,
} from '../../../electron/bridge/IpcContracts.js';
import { executeSurfaceAction } from '../../core/surfaces/SurfaceActionExecutor';
import { DesktopIslandSurface } from './DesktopIslandSurface';
import { DesktopHudSurface } from './DesktopHudSurface';
import { DesktopCompanionSurface } from './DesktopCompanionSurface';
import { DesktopQuickEntrySurface } from './DesktopQuickEntrySurface';
import { DesktopWakeIndicatorSurface } from './DesktopWakeIndicatorSurface';

export const FloatingSurfacesHost: React.FC = () => {
  // The dedicated Companion window dispatches through the main window. This
  // hook owns the `companion:action` listener, response/streaming bridge and
  // cancel forwarding; without it every voice or text turn times out.
  useCompanionBridge();
  const isHudMode = useStore(hudModeStore);
  const nativeOwnedSurfaces = useStore(nativeOwnedSurfacesStore);

  useEffect(() => {
    const cleanupReducedMotion = initReducedMotionListener();
    const cleanupSurfaceSynchronization = startNativeSurfaceSynchronization();
    // The dedicated Quick Entry window has no gateway connection of its own.
    // This bridge is the one place that publishes the main window's connected
    // state and recent sessions to it, so mounting it is not optional.
    const cleanupQuickEntryBridge = startQuickEntryBridge();

    const cleanupActionEvents = desktopBridge.onIpc(
      SURFACE_IPC_CHANNELS.ACTION_EVENT,
      (raw: unknown) => {
        const dispatch = raw as SurfaceActionDispatch | null;
        if (!dispatch || !dispatch.action) return;
        surfaceActionLogStore.set([...surfaceActionLogStore.get(), dispatch]);
        void executeSurfaceAction(dispatch).then((result) => {
          return desktopBridge.sendIpc(SURFACE_IPC_CHANNELS.ACTION_RESULT, {
            requestId: dispatch.requestId,
            result,
          });
        });
      },
    );
    const cleanupQuickEntryActivation = desktopBridge.onIpc(
      IPC_CHANNELS.SYSTEM_QUICK_ENTRY_ACTIVATED,
      () => toggleFloatingSurface('quick-entry'),
    );
    const cleanupLifecycleEvents = desktopBridge.onIpc(
      SURFACE_IPC_CHANNELS.LIFECYCLE,
      (raw: unknown) => {
        const evt = raw as { id?: string; phase?: string } | null;
        if (!evt?.id) return;
        const surfaceType = evt.id.replace(/^surface-/, '');
        if (
          surfaceType !== 'island' &&
          surfaceType !== 'hud' &&
          surfaceType !== 'companion' &&
          surfaceType !== 'quick-entry' &&
          surfaceType !== 'wake-indicator'
        ) {
          return;
        }
        if (evt.phase === 'opened' || evt.phase === 'shown') {
          setNativeOwnedSurface(surfaceType, true);
        } else if (evt.phase === 'closed') {
          getOrCreateFloatingSurface(surfaceType).restore('hidden');
          setNativeOwnedSurface(surfaceType, false);
        }
      },
    );

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyM') {
        e.preventDefault();
        toggleFloatingSurface('companion');
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      cleanupReducedMotion();
      cleanupSurfaceSynchronization();
      cleanupQuickEntryBridge();
      cleanupActionEvents();
      cleanupQuickEntryActivation();
      cleanupLifecycleEvents();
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
      {!nativeOwnedSurfaces.includes('island') && <DesktopIslandSurface />}
      {!nativeOwnedSurfaces.includes('hud') && <DesktopHudSurface />}
      {!nativeOwnedSurfaces.includes('companion') && <DesktopCompanionSurface />}
      {!nativeOwnedSurfaces.includes('quick-entry') && <DesktopQuickEntrySurface />}
      {!nativeOwnedSurfaces.includes('wake-indicator') && <DesktopWakeIndicatorSurface />}
    </div>
  );
};
