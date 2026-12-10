import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import type { IsolationHandle } from '../../../domain/execution/isolation/IIsolationRuntimeAdapter.js';
import type { IsolatedExecutionInput } from '../../../domain/execution/isolation/IIsolationRuntimeAdapter.js';
import type { IsolationMountSpec } from '../../../domain/execution/isolation/IsolationMountSpec.js';
import type { PhysicalActivityEvidence } from '../../../domain/execution/budget/PhysicalActivityProbe.js';
import {
  ChildProcessIsolationAdapterBase,
  type SpawnedEngineCommand,
} from './ChildProcessIsolationAdapterBase.js';
import { logger } from '../../../logger.js';

/**
 * Injectable Docker CLI probe — hermetic tests stub this; production runs
 * the real `docker` binary. Resolves true only when the daemon answers.
 */
export interface DockerAvailabilityProbe {
  (): Promise<boolean>;
}

export interface ContainerDockerIsolationRuntime {
  readonly now?: () => Date;
  /** The sandbox image that every container execution runs inside. */
  readonly image?: string;
  /** Injectable availability probe (defaults to a real `docker version` CLI call). */
  readonly availabilityProbe?: DockerAvailabilityProbe;
  /** Invoked when the activity-driven idle ladder fires. */
  readonly onStall?: (detail: {
    readonly handleId: string;
    readonly idleTimeoutMs: number;
    readonly evidence?: PhysicalActivityEvidence;
  }) => void;
  /** Invoked for every physical output chunk. */
  readonly onActivity?: (detail: {
    readonly handleId: string;
    readonly stream: 'stdout' | 'stderr';
    readonly chunkBytes: number;
    readonly tail: string;
  }) => void | Promise<void>;
}

/**
 * ContainerDockerIsolationRuntimeAdapter — the REAL Docker
 * driver for the 'container-docker' plane kind. Each execution is a one-shot
 * `docker run --rm ... <image> sh -c "<guest command>"` child process, so
 * the inherited child-process mechanics (capped capture, activity-driven
 * idle ladder, orphan-proof teardown) apply verbatim: killing the docker
 * run client removes the one-shot container (--rm), leaving zero orphans.
 *
 * Network policy: 'disabled' maps to --network none; every other mode uses
 * the engine default bridge. When the daemon is unavailable the adapter
 * reports isAvailable() false — the isolation manager degrades gracefully,
 * never fabricates a fake container boundary.
 */
export class ContainerDockerIsolationRuntimeAdapter extends ChildProcessIsolationAdapterBase {
  public readonly kind = 'container-docker' as const;

  private readonly now: () => Date;
  private readonly image: string | null;
  private readonly availabilityProbe: DockerAvailabilityProbe;
  private readonly onStall: ContainerDockerIsolationRuntime['onStall'];
  private readonly onActivity: ContainerDockerIsolationRuntime['onActivity'];

  constructor(runtime: ContainerDockerIsolationRuntime = {}) {
    super();
    this.now = runtime.now ?? (() => new Date());
    this.image = runtime.image ?? null;
    this.availabilityProbe =
      runtime.availabilityProbe ??
      (async () => {
        try {
          const child = spawn('docker', ['version', '--format', '{{.Server.Version}}'], {
            shell: false,
            windowsHide: true,
          });
          return await awaitProbeExit(child, 5_000);
        } catch {
          return false;
        }
      });
    this.onStall = runtime.onStall;
    this.onActivity = runtime.onActivity;
  }

  public async isAvailable(): Promise<boolean> {
    try {
      return await this.availabilityProbe();
    } catch {
      return false;
    }
  }

  public async prepare(spec: IsolationMountSpec): Promise<IsolationHandle> {
    // The runtime-level sandbox image (composition default) is an honest
    // fallback for the spec image: same resolution buildSpawn applies.
    const image = String(spec.image ?? this.image ?? '').trim();
    if (!image) {
      throw new Error('container-docker prepare requires an explicit sandbox image; fail-closed');
    }
    const preparedAt = this.now().toISOString();
    const digest = createShaDigest(
      `${spec.requiredKind}::${preparedAt}::${image}::${spec.workspaceRoot ?? ''}`,
    );
    return {
      handleId: `iso-docker-${preparedAt.replace(/[:.]/g, '-')}-${digest}`,
      kind: this.kind,
      preparedAt,
      metadata: {
        image,
        networkMode: spec.networkMode,
        workspaceRoot: spec.workspaceRoot ?? '',
        boundary: 'container (docker run --rm one-shot)',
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
    handle: IsolationHandle,
    invocation: IsolatedExecutionInput,
  ): SpawnedEngineCommand | null {
    const meta = handle.metadata || {};
    const image = String(meta.image ?? this.image ?? '').trim();
    const guestCommand = String(invocation.command || '').trim();
    if (!image || !guestCommand) {
      return null;
    }
    const guestArgs = (invocation.args ?? []).map(String);
    const guestCommandLine = [guestCommand, ...guestArgs].join(' ');

    const runArgs: string[] = ['run', '--rm', '--name', sanitizeContainerName(handle.handleId)];
    if (String(meta.networkMode ?? '') === 'disabled') {
      runArgs.push('--network', 'none');
    }
    runArgs.push('--tmpfs', '/tmp:rw,noexec,nosuid,size=64m');
    const workspaceRoot = String(meta.workspaceRoot ?? '').trim();
    if (workspaceRoot) {
      runArgs.push('-v', `${workspaceRoot}:/workspace`);
    }
    runArgs.push(image, 'sh', '-c', guestCommandLine);

    return { command: 'docker', args: runArgs, cwd: invocation.cwd ?? null, env: invocation.env ?? null };
  }
}

/** Container names are DNS-like: keep [A-Za-z0-9_.-] only. */
function sanitizeContainerName(handleId: string): string {
  const name = `zavorth-${String(handleId || '').replace(/[^A-Za-z0-9_.-]/g, '')}`.slice(0, 120);
  return name || 'zavorth-unnamed';
}

function createShaDigest(seed: string): string {
  return createHash('sha256').update(seed).digest('hex').slice(0, 12);
}

function awaitProbeExit(child: ChildProcess, timeoutMs: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const done = (available: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(available);
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch (error) { logger.debug('already gone', error); }
      done(false);
    }, timeoutMs);
    child.once('close', (code) => done(code === 0));
    child.once('error', () => done(false));
  });
}
