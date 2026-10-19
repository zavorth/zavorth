import { createHash } from 'node:crypto';
import type {
  IsolationHandle,
} from '../../../domain/execution/isolation/IIsolationRuntimeAdapter.js';
import type { IsolatedExecutionInput } from '../../../domain/execution/isolation/IIsolationRuntimeAdapter.js';
import type { IsolationMountSpec } from '../../../domain/execution/isolation/IsolationMountSpec.js';
import type { PhysicalActivityEvidence } from '../../../domain/execution/budget/PhysicalActivityProbe.js';
import {
  ChildProcessIsolationAdapterBase,
  type SpawnedEngineCommand,
} from './ChildProcessIsolationAdapterBase.js';

let handleSequence = 0;

/**
 * ProcessDirectIsolationRuntimeAdapter (Phase P1.d, refactored onto the
 * P7.c base) — the local-first runtime. 'process-direct' runs directly on
 * the host with no additional sandbox boundary: prepare is logical
 * (instant), execution delegates all child-process mechanics (capped
 * capture, activity-driven idle ladder, orphan-proof teardown) to
 * ChildProcessIsolationAdapterBase. This adapter only declares WHAT to
 * launch: the invocation command, verbatim.
 */
export interface ProcessDirectIsolationRuntime {
  readonly now?: () => Date;
  /** Invoked when the activity-driven idle ladder fires (P7.b revised). */
  readonly onStall?: (detail: {
    readonly handleId: string;
    readonly idleTimeoutMs: number;
    readonly evidence?: PhysicalActivityEvidence;
  }) => void;
  /** Invoked for every physical output chunk (P7.d streaming plane). */
  readonly onActivity?: (detail: {
    readonly handleId: string;
    readonly stream: 'stdout' | 'stderr';
    readonly chunkBytes: number;
    readonly tail: string;
  }) => void | Promise<void>;
}

export class ProcessDirectIsolationRuntimeAdapter extends ChildProcessIsolationAdapterBase {
  public readonly kind = 'process-direct' as const;

  private readonly now: () => Date;
  private readonly onStall: ProcessDirectIsolationRuntime['onStall'];
  private readonly onActivity: ProcessDirectIsolationRuntime['onActivity'];

  constructor(runtime: ProcessDirectIsolationRuntime = {}) {
    super();
    this.now = runtime.now ?? (() => new Date());
    this.onStall = runtime.onStall;
    this.onActivity = runtime.onActivity;
  }

  public async isAvailable(): Promise<boolean> {
    return true;
  }

  public async prepare(spec: IsolationMountSpec): Promise<IsolationHandle> {
    const preparedAt = this.now().toISOString();
    const sequence = (handleSequence += 1);
    const digest = createHash('sha256')
      .update(`${spec.requiredKind}::${preparedAt}::${sequence}::${spec.workspaceRoot ?? ''}`)
      .digest('hex')
      .slice(0, 12);
    return {
      handleId: `iso-process-direct-${preparedAt.replace(/[:.]/g, '-')}-${digest}`,
      kind: this.kind,
      preparedAt,
      metadata: {
        networkMode: spec.networkMode,
        workspaceRoot: spec.workspaceRoot ?? '',
        boundary: 'none (local-first direct execution)',
      },
    };
  }

  protected handleIdleStall(
    handle: IsolationHandle,
    idleTimeoutMs: number,
    evidence: PhysicalActivityEvidence,
  ): void {
    this.onStall?.({ handleId: handle.handleId, idleTimeoutMs, evidence });
  }

  protected onOutputChunk(
    handle: IsolationHandle,
    stream: 'stdout' | 'stderr',
    chunkBytes: number,
    tail: string,
  ): void {
    this.onActivity?.({ handleId: handle.handleId, stream, chunkBytes, tail });
  }

  protected buildSpawn(
    _handle: IsolationHandle,
    invocation: IsolatedExecutionInput,
  ): SpawnedEngineCommand | null {
    const command = String(invocation.command || '').trim();
    if (!command) {
      return null;
    }
    return {
      command,
      args: [...(invocation.args ?? [])],
      cwd: invocation.cwd ?? null,
      env: invocation.env ?? null,
    };
  }
}
