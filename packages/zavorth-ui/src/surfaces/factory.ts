import type { ZavorthHost } from '../host/contract';
import { playSurfaceFeedbackCue } from './audio/WebAudioFeedback';
import { FloatingSurfaceStateMachine } from './stateMachine';
import type {
  FloatingSurfaceConfig,
  FloatingSurfaceInstance,
  FloatingSurfaceState,
  FloatingSurfaceTransitionListener,
} from './types';

/**
 * Creates a floating surface instance governed by ZavorthHost (ADR-007).
 * Zero BrowserWindow dependencies inside feature components.
 * Manages the deterministic state machine (hidden/entering/visible/leaving/error),
 * respects prefers-reduced-motion, and provides safe WebAudio feedback fallback.
 */
export function createFloatingSurface(
  host: ZavorthHost,
  config: FloatingSurfaceConfig,
): FloatingSurfaceInstance {
  const machine = new FloatingSurfaceStateMachine(config);

  const unsubscribeMachine = machine.subscribe((from, to, event) => {
    // Coordinate with host floating surface window controller if available
    if (host.capabilities.floatingSurfaces) {
      if (to === 'entering' || to === 'visible') {
        void host.capabilities.floatingSurfaces.openSurface({
          id: config.id,
          surfaceType: config.surfaceType,
          width: 640,
          height: 320,
          alwaysOnTop: config.alwaysOnTop ?? true,
          transparent: true,
          frame: false,
        });
      } else if (to === 'hidden') {
        void host.capabilities.floatingSurfaces.closeSurface(config.id);
      }
    }

    // Play procedural WebAudio sound cues if enabled
    if (config.supportsWebAudio !== false) {
      if (to === 'entering') {
        playSurfaceFeedbackCue('wake');
      } else if (to === 'leaving') {
        playSurfaceFeedbackCue('dismiss');
      } else if (to === 'error') {
        playSurfaceFeedbackCue('error');
      }
    }
  });

  return {
    id: config.id,
    type: config.surfaceType,
    host,
    config,
    getState: (): FloatingSurfaceState => machine.state,
    show: (payload?: unknown) => machine.show(payload),
    hide: (reason?: string) => machine.hide(reason),
    destroy: () => {
      unsubscribeMachine();
      machine.destroy();
    },
    subscribe: (listener: FloatingSurfaceTransitionListener) => machine.subscribe(listener),
  };
}
