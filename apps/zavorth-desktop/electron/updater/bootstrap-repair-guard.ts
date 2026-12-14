/**
 * Repair-loop guard for desktop bootstrap.
 *
 * A transient backend stall must not trigger a destructive reinstall loop:
 * soft restarts are budgeted, and only repeated failures escalate to a hard
 * reinstall. Pure decision helper — no I/O, no logging, no global state.
 */

export type RepairDecision =
  | { readonly hardReinstall: true; readonly reason: string; readonly attempt: number }
  | { readonly hardReinstall: false; readonly reason: string; readonly attempt: number };

export interface RepairDecisionInput {
  /** 1-indexed repair attempt count for this failure episode. */
  readonly attempt: number;
  /** Soft-restart budget before escalation. Defaults to 3. */
  readonly maxSoftAttempts?: number;
  /** Whether the live backend process still looks alive (exitCode/signalCode null). */
  readonly primaryBackendAlive: boolean;
}

/**
 * Decide the next repair action. `attempt > maxSoftAttempts` escalates to a
 * hard reinstall; otherwise restart only. The alive hint changes the reason
 * string, not the decision — the attempt counter still escalates a broken
 * install after the budget.
 */
export function decideBootstrapRepair(input: RepairDecisionInput): RepairDecision {
  const maxSoftAttempts = input.maxSoftAttempts ?? 3;
  const attempt = Math.max(1, Math.floor(input.attempt));
  const alive = Boolean(input.primaryBackendAlive);

  if (attempt > maxSoftAttempts) {
    return {
      hardReinstall: true,
      attempt,
      reason:
        `repair attempt ${attempt} exceeds soft-restart budget (${maxSoftAttempts}); ` +
        'escalating to hard reinstall',
    };
  }

  return {
    hardReinstall: false,
    attempt,
    reason: alive
      ? `repair attempt ${attempt}/${maxSoftAttempts}: primary backend process still alive ` +
        '(likely transient stall); restarting only, skipping installer'
      : `repair attempt ${attempt}/${maxSoftAttempts}: primary backend process has exited; ` +
        'restarting before escalating to reinstall',
  };
}
