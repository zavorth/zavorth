import type { ZavorthHost } from '../host/contract';

/** The 5 canonical floating surfaces supported across Zavorth hosts (§15 F2). */
export type FloatingSurfaceType =
  | 'island'
  | 'hud'
  | 'companion'
  | 'quick-entry'
  | 'wake-indicator';

/**
 * Deterministic lifecycle states for all floating surfaces.
 * Hidden -> Entering -> Visible -> Leaving -> Hidden (or Error).
 */
export type FloatingSurfaceState =
  | 'hidden'
  | 'entering'
  | 'visible'
  | 'leaving'
  | 'error';

/** Transition event dispatched to a surface state machine. */
export type FloatingSurfaceEvent =
  | { readonly type: 'SHOW'; readonly payload?: unknown }
  | { readonly type: 'RESTORE'; readonly state: 'visible' | 'hidden' }
  | { readonly type: 'ENTERED' }
  | { readonly type: 'HIDE'; readonly reason?: string }
  | { readonly type: 'LEFT' }
  | { readonly type: 'ERROR'; readonly error: Error }
  | { readonly type: 'RESET' }
  | { readonly type: 'RETRY' };

/** Listener invoked when a surface transitions between states. */
export type FloatingSurfaceTransitionListener = (
  from: FloatingSurfaceState,
  to: FloatingSurfaceState,
  event: FloatingSurfaceEvent,
) => void;

/** Configuration options for a floating surface instance. */
export interface FloatingSurfaceConfig {
  readonly id: string;
  readonly surfaceType: FloatingSurfaceType;
  readonly initialState?: FloatingSurfaceState;
  readonly alwaysOnTop?: boolean;
  readonly reducedMotion?: boolean;
  readonly supportsWebAudio?: boolean;
  readonly enterDurationMs?: number;
  readonly leaveDurationMs?: number;
}

/** Surface descriptor created via ZavorthHost. */
export interface FloatingSurfaceInstance {
  readonly id: string;
  readonly type: FloatingSurfaceType;
  readonly host: ZavorthHost;
  readonly config: FloatingSurfaceConfig;
  getState: () => FloatingSurfaceState;
  show: (payload?: unknown) => void;
  /** Reconciles an existing native window without issuing window commands. */
  restore: (state?: 'visible' | 'hidden') => void;
  hide: (reason?: string) => void;
  destroy: () => void;
  subscribe: (listener: FloatingSurfaceTransitionListener) => () => void;
}
