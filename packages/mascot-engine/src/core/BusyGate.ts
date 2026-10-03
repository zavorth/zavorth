import type { Spring } from './SpringKinematics.js';

export interface BusyCheckable {
  isSettled(): boolean;
}

/**
 * BusyGate monitors springs and active state elements.
 * When all springs and transient elements are quiet, it signals the animation loop to sleep.
 */
export class BusyGate {
  private readonly items: BusyCheckable[] = [];
  private activeOverrides: number = 0;

  public register(item: BusyCheckable): void {
    this.items.push(item);
  }

  public registerSprings(springs: Record<string, Spring>): void {
    for (const key of Object.keys(springs)) {
      this.items.push(springs[key]);
    }
  }

  public setTransientBusy(isBusy: boolean): void {
    if (isBusy) {
      this.activeOverrides++;
    } else {
      this.activeOverrides = Math.max(0, this.activeOverrides - 1);
    }
  }

  public isBusy(): boolean {
    if (this.activeOverrides > 0) return true;
    for (let i = 0; i < this.items.length; i++) {
      if (!this.items[i].isSettled()) {
        return true;
      }
    }
    return false;
  }
}
