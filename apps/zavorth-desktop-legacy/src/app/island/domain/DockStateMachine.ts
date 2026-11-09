export type DockPresenceState = 'hidden' | 'compact' | 'expanded' | 'greeting';

export interface DockStateTransitionListener {
  (from: DockPresenceState, to: DockPresenceState): void;
}

export interface DockTimerDelays {
  expandedToCompactSeconds: number;
  compactToHiddenSeconds: number;
  greetingAutoCollapseSeconds: number;
  greetingHoverCollapseSeconds: number;
}

export const DEFAULT_DOCK_DELAYS: DockTimerDelays = {
  expandedToCompactSeconds: 15,
  compactToHiddenSeconds: 60,
  greetingAutoCollapseSeconds: 0.6,
  greetingHoverCollapseSeconds: 10,
};

export class DockStateMachine {
  private currentState: DockPresenceState = 'hidden';
  private transitionListener: DockStateTransitionListener | null = null;
  private compactTimerId: number | null = null;
  private expandedTimerId: number | null = null;
  private greetingTimerId: number | null = null;

  public isPinned = false;
  public delays: DockTimerDelays = { ...DEFAULT_DOCK_DELAYS };

  get state(): DockPresenceState {
    return this.currentState;
  }

  set onTransition(listener: DockStateTransitionListener | null) {
    this.transitionListener = listener;
  }

  get onTransition(): DockStateTransitionListener | null {
    return this.transitionListener;
  }

  triggerLaunch(): void {
    this.clearAllTimers();
    this.transitionTo('greeting');
  }

  handlePointerEnter(): void {
    switch (this.currentState) {
      case 'hidden':
        this.clearAllTimers();
        this.transitionTo('compact');
        break;
      case 'compact':
        this.clearTimer('compactTimerId');
        break;
      case 'expanded':
        this.clearTimer('expandedTimerId');
        break;
      case 'greeting':
        this.scheduleGreetingTimeout(this.delays.greetingHoverCollapseSeconds);
        break;
    }
  }

  handlePointerLeave(): void {
    switch (this.currentState) {
      case 'hidden':
        break;
      case 'compact':
        this.scheduleCompactToHiddenTimeout();
        break;
      case 'expanded':
        this.scheduleExpandedToCompactTimeout();
        break;
      case 'greeting':
        this.clearTimer('greetingTimerId');
        this.transitionTo('compact');
        break;
    }
  }

  handleClick(): void {
    if (this.currentState !== 'compact') return;
    this.clearAllTimers();
    this.transitionTo('expanded');
  }

  notifyGreetingFinished(): void {
    if (this.currentState !== 'greeting') return;
    if (this.greetingTimerId === null) {
      this.scheduleGreetingTimeout(this.delays.greetingAutoCollapseSeconds);
    }
  }

  reveal(): void {
    if (this.currentState !== 'hidden') return;
    this.clearAllTimers();
    this.transitionTo('compact');
    this.scheduleCompactToHiddenTimeout();
  }

  forceExpanded(): void {
    this.clearAllTimers();
    this.transitionTo('expanded');
  }

  forceCompact(): void {
    this.clearAllTimers();
    this.transitionTo('compact');
  }

  forceHidden(): void {
    this.clearAllTimers();
    this.transitionTo('hidden');
  }

  private scheduleCompactToHiddenTimeout(): void {
    this.clearTimer('compactTimerId');
    this.compactTimerId = window.setTimeout(() => {
      this.compactTimerId = null;
      if (this.currentState === 'compact') {
        this.transitionTo('hidden');
      }
    }, this.delays.compactToHiddenSeconds * 1000);
  }

  private scheduleExpandedToCompactTimeout(): void {
    this.clearTimer('expandedTimerId');
    if (this.isPinned) return;
    this.expandedTimerId = window.setTimeout(() => {
      this.expandedTimerId = null;
      if (this.currentState === 'expanded') {
        this.transitionTo('compact');
      }
    }, this.delays.expandedToCompactSeconds * 1000);
  }

  private scheduleGreetingTimeout(delaySeconds: number): void {
    this.clearTimer('greetingTimerId');
    this.greetingTimerId = window.setTimeout(() => {
      this.greetingTimerId = null;
      if (this.currentState === 'greeting') {
        this.transitionTo('compact');
      }
    }, delaySeconds * 1000);
  }

  private clearTimer(timerKey: 'compactTimerId' | 'expandedTimerId' | 'greetingTimerId'): void {
    const id = this[timerKey];
    if (id !== null) {
      window.clearTimeout(id);
      this[timerKey] = null;
    }
  }

  clearAllTimers(): void {
    this.clearTimer('compactTimerId');
    this.clearTimer('expandedTimerId');
    this.clearTimer('greetingTimerId');
  }

  private transitionTo(nextState: DockPresenceState): void {
    if (nextState === this.currentState) return;
    const previous = this.currentState;
    this.currentState = nextState;
    this.transitionListener?.(previous, nextState);
  }
}
