import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { isolationPlaneKindSchema, type IsolationPlaneKind } from '../../../domain/execution/isolation/IsolationPlaneKind.js';
import type {
  IsolatedExecutionInput,
  IsolationHandle,
} from '../../../domain/execution/isolation/IIsolationRuntimeAdapter.js';
import type { IsolationMountSpec } from '../../../domain/execution/isolation/IsolationMountSpec.js';
import type { PhysicalActivityEvidence } from '../../../domain/execution/budget/PhysicalActivityProbe.js';
import type { EngineCapabilityFlags } from './ExecutionEngineRegistry.js';
import {
  ChildProcessIsolationAdapterBase,
  type SpawnedEngineCommand,
} from './ChildProcessIsolationAdapterBase.js';
import { logger } from '../../../logger.js';

export const engineCapabilityFlagsSchema = z
  .object({
    networking: z.boolean(),
    memoryCap: z.boolean(),
    ephemeralFs: z.boolean(),
    gpu: z.boolean(),
  })
  .strict();

/**
 * A user-declared execution engine: everything needed to launch work in a
 * private technology WITHOUT touching framework source. Placeholders in the
 * templates: {{command}} (the guest command line), {{cwd}} (the workspace
 * root or empty string), {{handleId}} (the logical isolation handle).
 */
export const declarativeEngineDefinitionSchema = z
  .object({
    kind: isolationPlaneKindSchema,
    label: z.string().min(1),
    probeCommand: z.string().min(1),
    runTemplate: z.string().min(1),
    killCommand: z.string().min(1).optional(),
    capabilities: engineCapabilityFlagsSchema,
  })
  .strict();

export type DeclarativeEngineDefinition = z.infer<typeof declarativeEngineDefinitionSchema>;

export interface DeclarativeCliIsolationRuntime {
  readonly now?: () => Date;
  readonly definition: DeclarativeEngineDefinition;
  /** Injectable probe runner — hermetic tests stub; production spawns the probe. */
  readonly probeRunner?: (probeCommand: string) => Promise<boolean>;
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
 * DeclarativeCliIsolationRuntimeAdapter — the user-pluggable
 * engine. A declarative definition (probe + run template + capabilities)
 * becomes a full isolation adapter: the inherited child-process base owns
 * the run mechanics; this class only renders the user's templates. Failures
 * to render (missing placeholders, empty command) fail closed.
 */
export class DeclarativeCliIsolationRuntimeAdapter extends ChildProcessIsolationAdapterBase {
  public readonly kind: IsolationPlaneKind;

  private readonly now: () => Date;
  private readonly definition: DeclarativeEngineDefinition;
  private readonly probeRunner: (probeCommand: string) => Promise<boolean>;
  private readonly onStall: DeclarativeCliIsolationRuntime['onStall'];
  private readonly onActivity: DeclarativeCliIsolationRuntime['onActivity'];

  constructor(runtime: DeclarativeCliIsolationRuntime) {
    super();
    this.definition = runtime.definition;
    this.kind = runtime.definition.kind;
    this.now = runtime.now ?? (() => new Date());
    this.onStall = runtime.onStall;
    this.onActivity = runtime.onActivity;
    this.probeRunner =
      runtime.probeRunner ??
      (async (probeCommand) => {
        const child = spawn(probeCommand, [], { shell: true, windowsHide: true });
        return await awaitExitCode(child, 10_000);
      });
  }

  public async isAvailable(): Promise<boolean> {
    try {
      return await this.probeRunner(this.definition.probeCommand);
    } catch {
      return false;
    }
  }

  public async prepare(spec: IsolationMountSpec): Promise<IsolationHandle> {
    const preparedAt = this.now().toISOString();
    const digest = createHash('sha256')
      .update(`${spec.requiredKind}::${preparedAt}::${this.definition.label}::${spec.workspaceRoot ?? ''}`)
      .digest('hex')
      .slice(0, 12);
    return {
      handleId: `iso-declarative-${preparedAt.replace(/[:.]/g, '-')}-${digest}`,
      kind: this.kind,
      preparedAt,
      metadata: {
        engineLabel: this.definition.label,
        networkMode: spec.networkMode,
        workspaceRoot: spec.workspaceRoot ?? '',
        boundary: `declarative user engine (${this.definition.label})`,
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
    const guestCommand = String(invocation.command || '').trim();
    if (!guestCommand) {
      return null;
    }
    const guestArgs = (invocation.args ?? []).map(String);
    const rendered = renderTemplate(this.definition.runTemplate, {
      command: [guestCommand, ...guestArgs].join(' '),
      cwd: String((handle.metadata || {}).workspaceRoot ?? ''),
      handleId: handle.handleId,
    });
    if (!rendered.trim()) {
      return null;
    }
    return { command: rendered, cwd: invocation.cwd ?? null, env: invocation.env ?? null, shell: true };
  }
}

/** Replace every {{token}} occurrence; unknown tokens are left verbatim. */
function renderTemplate(template: string, values: Record<string, string>): string {
  return Object.entries(values).reduce(
    (acc, [token, value]) => acc.split(`{{${token}}}`).join(value),
    template,
  );
}

function awaitExitCode(child: ChildProcess, timeoutMs: number): Promise<boolean> {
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
