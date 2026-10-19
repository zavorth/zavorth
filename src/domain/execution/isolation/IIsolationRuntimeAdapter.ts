import type { IsolationPlaneKind } from './IsolationPlaneKind.js';
import type { IsolationMountSpec } from './IsolationMountSpec.js';
import type { IsolatedExecutionReceipt } from './IsolatedExecutionReceipt.js';

/**
 * A prepared isolated runtime. Opaque to consumers: the adapter owns the
 * internals; the manager tracks the handle through the lifecycle.
 */
export interface IsolationHandle {
  readonly handleId: string;
  readonly kind: IsolationPlaneKind;
  readonly preparedAt: string;
  readonly metadata?: Readonly<Record<string, string>>;
}

/** What an isolated runtime executes. */
export interface IsolatedExecutionInput {
  readonly command: string;
  readonly args?: readonly string[];
  readonly cwd?: string | null;
  readonly env?: Readonly<Record<string, string>> | null;
  readonly stdin?: string | null;
  /**
   * OPTIONAL absolute wall-clock cap in ms (legacy semantics; omit for
   * activity-driven execution).
   */
  readonly timeoutMs?: number | null;
  /**
   * Activity-driven stall guard (Phase P7.b revised): kill the process
   * after this much SILENCE on stdout/stderr — the timer resets on every
   * output chunk, so a process that keeps producing output runs until it
   * concludes, no matter how long that takes.
   */
  readonly idleTimeoutMs?: number | null;
}

/**
 * IIsolationRuntimeAdapter (Phase P1.d) — the unified lifecycle contract
 * every isolation technology implements. One adapter per
 * IsolationPlaneKind, plugged into the IsolationPlaneManagerService:
 * a new technology is a new adapter, never a core change.
 */
export interface IIsolationRuntimeAdapter {
  readonly kind: IsolationPlaneKind;
  /** Cheap availability probe (daemon up, subsystem installed, ...). */
  isAvailable(): Promise<boolean>;
  prepare(spec: IsolationMountSpec): Promise<IsolationHandle>;
  execute(handle: IsolationHandle, invocation: IsolatedExecutionInput): Promise<IsolatedExecutionReceipt>;
  /**
   * Releases the runtime. `force` escalates to the hard kill of the
   * technology (SIGKILL / docker rm -f / taskkill /T /F): the manager
   * enforces the graceful-then-force protocol, the adapter implements it.
   */
  teardown(handle: IsolationHandle, force?: boolean): Promise<void>;
}
