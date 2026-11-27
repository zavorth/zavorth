import type {
  FloatingSurfaceConfig,
  FloatingSurfaceEvent,
  FloatingSurfaceState,
  FloatingSurfaceTransitionListener,
} from './types';

export const DEFAULT_SURFACE_DELAYS = {
  enterDurationMs: 250,
  leaveDurationMs: 200,
} as const;

/**
 * Deterministic state machine governing the lifecycle of a floating surface.
 * Hidden -> Entering -> Visible -> Leaving -> Hidden (or Error).
 * Respects prefers-reduced-motion by bypassing enter/leave transition delays.
 */
export class FloatingSurfaceStateMachine {
  private currentState: FloatingSurfaceState;
  private currentError: Error | null = null;
  private readonly listeners = new Set<FloatingSurfaceTransitionListener>();
  private activeTimerId: ReturnType<typeof setTimeout> | null = null;
  private readonly config: FloatingSurfaceConfig;

  constructor(config: FloatingSurfaceConfig) {
    this.config = {
      enterDurationMs: DEFAULT_SURFACE_DELAYS.enterDurationMs,
      leaveDurationMs: DEFAULT_SURFACE_DELAYS.leaveDurationMs,
      ...config,
    };
    this.currentState = config.initialState ?? 'hidden';
  }

  get state(): FloatingSurfaceState {
    return this.currentState;
  }

  get error(): Error | null {
    return this.currentError;
  }

  get reducedMotion(): boolean {
    return Boolean(this.config.reducedMotion);
  }

  /** Subscribes to state transition events. Returns unsubscribe callback. */
  subscribe(listener: FloatingSurfaceTransitionListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Dispatches an event into the state machine. */
  dispatch(event: FloatingSurfaceEvent): void {
    const from = this.currentState;

    switch (event.type) {
      case 'SHOW': {
        if (from === 'visible' || from === 'entering') {
          return;
        }
        this.clearTimer();
        this.currentError = null;
        this.transitionTo('entering', event);

        if (this.config.reducedMotion || (this.config.enterDurationMs ?? 0) <= 0) {
          this.transitionTo('visible', { type: 'ENTERED' });
        } else {
          this.activeTimerId = setTimeout(() => {
            this.activeTimerId = null;
            if (this.currentState === 'entering') {
              this.transitionTo('visible', { type: 'ENTERED' });
            }
          }, this.config.enterDurationMs);
        }
        break;
      }

      case 'RESTORE': {
        this.clearTimer();
        this.currentError = null;
        this.transitionTo(event.state, event);
        break;
      }

      case 'ENTERED': {
        if (from !== 'entering') {
          return;
        }
        this.clearTimer();
        this.transitionTo('visible', event);
        break;
      }

      case 'HIDE': {
        if (from === 'hidden' || from === 'leaving') {
          return;
        }
        this.clearTimer();
        if (from === 'error') {
          this.currentError = null;
          this.transitionTo('hidden', event);
          return;
        }

        this.transitionTo('leaving', event);

        if (this.config.reducedMotion || (this.config.leaveDurationMs ?? 0) <= 0) {
          this.transitionTo('hidden', { type: 'LEFT' });
        } else {
          this.activeTimerId = setTimeout(() => {
            this.activeTimerId = null;
            if (this.currentState === 'leaving') {
              this.transitionTo('hidden', { type: 'LEFT' });
            }
          }, this.config.leaveDurationMs);
        }
        break;
      }

      case 'LEFT': {
        if (from !== 'leaving') {
          return;
        }
        this.clearTimer();
        this.transitionTo('hidden', event);
        break;
      }

      case 'ERROR': {
        this.clearTimer();
        this.currentError = event.error;
        this.transitionTo('error', event);
        break;
      }

      case 'RESET': {
        if (from !== 'error') {
          return;
        }
        this.clearTimer();
        this.currentError = null;
        this.transitionTo('hidden', event);
        break;
      }

      case 'RETRY': {
        if (from !== 'error') {
          return;
        }
        this.clearTimer();
        this.currentError = null;
        this.dispatch({ type: 'SHOW' });
        break;
      }
    }
  }

  show(payload?: unknown): void {
    this.dispatch(payload !== undefined ? { type: 'SHOW', payload } : { type: 'SHOW' });
  }

  restore(state: 'visible' | 'hidden' = 'visible'): void {
    this.dispatch({ type: 'RESTORE', state });
  }

  hide(reason?: string): void {
    this.dispatch(reason !== undefined ? { type: 'HIDE', reason } : { type: 'HIDE' });
  }

  fail(error: Error): void {
    this.dispatch({ type: 'ERROR', error });
  }

  reset(): void {
    this.dispatch({ type: 'RESET' });
  }

  retry(): void {
    this.dispatch({ type: 'RETRY' });
  }

  destroy(): void {
    this.clearTimer();
    this.listeners.clear();
  }

  private clearTimer(): void {
    if (this.activeTimerId !== null) {
      clearTimeout(this.activeTimerId);
      this.activeTimerId = null;
    }
  }

  private transitionTo(to: FloatingSurfaceState, event: FloatingSurfaceEvent): void {
    if (to === this.currentState) return;
    const from = this.currentState;
    this.currentState = to;

    for (const listener of this.listeners) {
      try {
        listener(from, to, event);
      } catch (err) {
        console.error('[FloatingSurfaceStateMachine] listener error:', err);
      }
    }
  }
}
