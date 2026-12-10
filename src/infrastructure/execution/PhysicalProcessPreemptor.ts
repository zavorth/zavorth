/**
 * PhysicalProcessPreemptor — physical execution shielding for Take the
 * Wheel v2.
 *
 * Binds the active-preemption AbortSignals (from AgentActionBarrier
 * admissions) to real operating-system subprocesses (child_process / PTY
 * backends). When the human takes the wheel, every bound in-flight process
 * receives an immediate OS-level tree kill (taskkill /T /F on Windows,
 * process-group SIGINT + SIGKILL escalation on POSIX), eliminating zombie
 * background processes. The kill DISPATCH is synchronous with abort()
 * (same tick, well under 10ms); termination lands as fast as the OS
 * delivers it. Zero external dependencies: node:child_process only.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import process from 'node:process';
import { logger } from '../../logger.js';

/** Audit record of one physical kill dispatch. */
export interface ProcessKillRecord {
  readonly pid: number | null;
  readonly sessionId: string;
  /** Epoch ms when the kill was dispatched (synchronous with abort). */
  readonly killedAt: number;
  /** Abort reason that triggered the physical kill. */
  readonly reason: string;
}

/** Handle for one signal-to-process binding. */
export interface ProcessKillBinding {
  readonly pid: number | null;
  readonly sessionId: string;
  /** True once the physical kill was dispatched for this process. */
  isKilled(): boolean;
  /** Detaches the abort listener (for processes that outlive the admission). */
  dispose(): void;
}

/** Default abort fallback when the signal carries no string reason. */
const DEFAULT_KILL_REASON = 'aborted';

export class PhysicalProcessPreemptor {
  private readonly records: ProcessKillRecord[] = [];
  private readonly disposers = new Set<() => void>();
  /** Live OS processes registered per session (pid -> child) for inspection and termination. */
  private readonly sessionChildren = new Map<string, Map<number, ChildProcess>>();

  /** Live pid inventory for a session (empty when nothing is running). */
  activePids(sessionId: string = 'default'): number[] {
    const children = this.sessionChildren.get(sessionId);
    return children ? [...children.keys()] : [];
  }

  /**
   * Terminates a registered process by pid. Membership is validated against
   * the session inventory: terminating OS processes outside the session's
   * registered tree is forbidden (returns false).
   */
  terminate(pid: number, sessionId: string = 'default', force: boolean = false): boolean {
    const children = this.sessionChildren.get(sessionId);
    const child = children?.get(pid);
    if (!child) {
      return false;
    }
    try {
      child.kill(force ? 'SIGKILL' : 'SIGTERM');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Binds an AbortSignal (typically `admission.signal` from the barrier) to
   * a spawned process. When the signal aborts, the process tree is killed
   * immediately (synchronous dispatch inside the abort tick).
   */
  bindSignal(signal: AbortSignal, child: ChildProcess, sessionId: string = 'default'): ProcessKillBinding {
    let killed = false;
    let disposed = false;
    const kill = (): void => {
      if (killed || disposed) {
        return;
      }
      killed = true;
      const reason = typeof signal.reason === 'string' ? signal.reason : DEFAULT_KILL_REASON;
      this.killTreeNow(child);
      this.records.push({
        pid: child.pid ?? null,
        sessionId,
        killedAt: Date.now(),
        reason,
      });
    };
    const registeredPid = child.pid ?? null;
    if (registeredPid !== null) {
      let children = this.sessionChildren.get(sessionId);
      if (!children) {
        children = new Map<number, ChildProcess>();
        this.sessionChildren.set(sessionId, children);
      }
      children.set(registeredPid, child);
      child.once('exit', () => {
        const registered = this.sessionChildren.get(sessionId);
        if (registered) {
          registered.delete(registeredPid);
          if (registered.size === 0) {
            this.sessionChildren.delete(sessionId);
          }
        }
      });
    }
    if (signal.aborted) {
      kill();
    } else {
      signal.addEventListener('abort', kill, { once: true });
    }
    const dispose = (): void => {
      disposed = true;
      signal.removeEventListener('abort', kill);
      this.disposers.delete(dispose);
    };
    this.disposers.add(dispose);
    return {
      pid: child.pid ?? null,
      sessionId,
      isKilled: () => killed,
      dispose,
    };
  }

  /** Kill dispatch count, optionally filtered by session. */
  killCount(sessionId?: string): number {
    if (sessionId === undefined) {
      return this.records.length;
    }
    return this.records.filter((record) => record.sessionId === sessionId).length;
  }

  /** Kill audit records, optionally filtered by session. */
  getKillRecords(sessionId?: string): ProcessKillRecord[] {
    const filtered = sessionId === undefined
      ? this.records
      : this.records.filter((record) => record.sessionId === sessionId);
    return filtered.map((record) => ({ ...record }));
  }

  /** Detaches every listener without killing anything. */
  disposeAll(): void {
    for (const dispose of [...this.disposers]) {
      dispose();
    }
    this.disposers.clear();
  }

  /**
   * Immediate OS-level tree kill dispatch (synchronous, fire-and-forget):
   * - Windows: `taskkill /pid <pid> /T /F` kills the full descendant tree
   *   (PTY conhost and grandchildren included), falling back to SIGKILL if
   *   taskkill is unavailable.
   * - POSIX: SIGINT to the detached process group, with a deferred SIGKILL
   *   enforcer as the safety net against unkillable states.
   */
  private killTreeNow(child: ChildProcess): void {
    if (child.exitCode !== null || child.signalCode !== null) {
      return; // already terminated
    }
    const pid = child.pid ?? null;
    if (process.platform === 'win32') {
      // Step 1 (instant): TerminateProcess on the direct child via libuv —
      // sub-millisecond, guarantees the zombie is gone within the takeover tick.
      try {
        child.kill('SIGKILL');
      } catch (error) { logger.debug('process already gone', error); }
      // Step 2 (fire-and-forget): tree sweep for descendants (PTY conhost,
      // grandchildren), deferred OFF the abort critical path — CreateProcess
      // for taskkill costs tens of ms and must never delay the takeover.
      if (pid !== null) {
        setImmediate(() => {
          const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
            stdio: 'ignore',
            windowsHide: true,
          });
          killer.once('error', () => {
            // taskkill unavailable: the direct kill above already landed.
          });
        });
      }
      return;
    }
    // POSIX path.
    try {
      if (pid !== null) {
        process.kill(-pid, 'SIGINT');
      }
    } catch (error) { logger.debug('process group already gone', error); }
    try {
      child.kill('SIGINT');
    } catch (error) { logger.debug('process already gone', error); }
    const pidSnapshot = pid;
    const enforcer = setTimeout(() => {
      try {
        if (pidSnapshot !== null) {
          // POSIX-only branch: the win32 path returned above with taskkill.
          process.kill(-pidSnapshot, 'SIGKILL'); // platform-footgun: ok
        }
      } catch (error) { logger.debug('process group already gone', error); }
      try {
        child.kill('SIGKILL');
      } catch (error) { logger.debug('process already gone', error); }
    }, 200);
    enforcer.unref();
    child.once('exit', () => {
      clearTimeout(enforcer);
    });
  }
}
