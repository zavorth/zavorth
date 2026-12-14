import { isGatewayAuthRejection } from './ConnectionProfile.js';

/**
 * One-shot reauthentication latch. A confirmed auth rejection (401/403 or
 * an explicitly tagged needsOauthLogin) latches exactly once so the UI
 * surfaces a single non-retryable sign-in prompt instead of flickering
 * under retry loops; a successful authentication resets it. Transient
 * failures never latch.
 */
export class ReauthLatch {
  private latchedState = false;

  get latched(): boolean {
    return this.latchedState;
  }

  /** Returns true only for the first auth rejection since the last reset. */
  trigger(error: unknown): boolean {
    if (this.latchedState || !isGatewayAuthRejection(error)) {
      return false;
    }

    this.latchedState = true;
    return true;
  }

  reset(): void {
    this.latchedState = false;
  }
}
