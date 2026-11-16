/**
 * SandboxProvisioningSubsystem — governed chat-first provisioning of the
 * sibling sandbox boxes.
 *
 * The subsystem separates three facts that must never be conflated:
 *
 * 1. an execution-capable engine is registered in the Container Runtime
 *    Manager;
 * 2. an image has been materialized and passed a real execution probe; and
 * 3. the durable ledger records a successful governed provisioning.
 *
 * Registration alone is not liveness. The synchronous description boundary
 * therefore reports the runtime as unproven until a pull/probe has succeeded
 * in the current process. The ledger remains the durable record of the last
 * successful governed provisioning, including across restarts.
 */
import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import {
  SandboxProvisioningLedger,
  parseSandboxProvisioningReceipt,
  type SandboxProvisioningLedgerStore,
  type SandboxProvisioningReceipt,
} from '../../sandbox/SandboxProvisioningLedger.js';
import {
  getSystemLifecycleBus,
  type SystemLifecycleEventKey,
  type SystemLifecycleEvents,
} from '../../lifecycle/SystemLifecycleBus.js';
import { config } from '../../../../../shared/config/index.js';
import { logger } from '../../../../../logger.js';
import type { IContainerRuntimeManager } from '../../../../container-runtime/domain/ports/IContainerRuntimeManager.js';
import type {
  ContainerHandle,
  ExecResult,
} from '../../../../container-runtime/domain/models/index.js';

export type SandboxProvisioningLanguage = 'javascript' | 'python' | 'shell';

export const SANDBOX_PROVISIONING_LANGUAGES: readonly SandboxProvisioningLanguage[] = [
  'javascript',
  'python',
  'shell',
];
export const SANDBOX_PROVISIONING_IMAGE = 'zavorth-sandbox:latest';

type SandboxProbeCommand = {
  readonly command: string;
  readonly args: readonly string[];
};

const SANDBOX_PROVISIONING_PROBE_COMMANDS: Readonly<Record<SandboxProvisioningLanguage, SandboxProbeCommand>> = {
  javascript: {
    command: 'node',
    args: ['-e', "process.stdout.write('provisioned')"],
  },
  python: {
    command: 'python3',
    args: ['-c', "print('provisioned')"],
  },
  shell: {
    command: 'sh',
    args: ['-lc', 'echo provisioned'],
  },
};

/** The live gap for one sandbox language. */
export interface SandboxProvisioningGap {
  readonly language: SandboxProvisioningLanguage;
  readonly image: string;
  readonly daemonReachable: boolean;
  readonly imagePresent: boolean;
  readonly canRun: boolean;
  readonly detail: string;
}

export interface SandboxProvisioningStatus {
  readonly enabled: boolean;
  readonly language: SandboxProvisioningLanguage;
  readonly image: string;
  readonly dockerReachable: boolean;
  readonly daemonReachable: boolean;
  readonly imagePresent: boolean;
  readonly autoPullEnabled: boolean;
  readonly sandboxRuntime: string;
  readonly canRun: boolean;
  readonly detail: string;
}

export type SandboxOperationResult = {
  readonly ok: boolean;
  readonly detail: string;
};

/** Ports required by the subsystem; injected by the composition root. */
export interface SandboxProvisioningPorts {
  /** Returns the registered engine state for a language. */
  getStatus(language: SandboxProvisioningLanguage): SandboxProvisioningStatus;
  /** Materializes the image and proves that the requested runtime can execute it. */
  pullImage(image: string, language: SandboxProvisioningLanguage): Promise<SandboxOperationResult>;
  /** Removes the image from every available image-owning engine. */
  removeImage(image: string): Promise<SandboxOperationResult>;
  /** Executes a real language-specific probe in the provisioned image. */
  probeImage(image: string, language: SandboxProvisioningLanguage): Promise<SandboxOperationResult>;
  /** Starts the delegation stream for the operation. */
  startStream(
    operation: string,
    label: string,
  ): {
    tick(message: string): void;
    complete(summary: string): void;
    fail(reason: string): void;
  };
  /** Durable ledger of governed provisioning receipts. */
  ledger: SandboxProvisioningLedgerStore;
  /** Injectable clock for deterministic receipts. */
  now: () => Date;
}

type LiveProof = {
  readonly image: string;
  readonly language: SandboxProvisioningLanguage;
  readonly at: string;
};

/**
 * Resolves registered engines through the synchronous CRM boundary.
 *
 * `listEnginesSync()` proves registration only. Daemon reachability, image
 * availability and runnability remain false until the asynchronous pull and
 * probe path succeeds.
 */
function getEngineStatus(
  crm: IContainerRuntimeManager | null,
  language: SandboxProvisioningLanguage,
): SandboxProvisioningStatus {
  const unavailable = {
    enabled: false,
    language,
    image: SANDBOX_PROVISIONING_IMAGE,
    dockerReachable: false,
    daemonReachable: false,
    imagePresent: false,
    autoPullEnabled: config.dockerSandboxAutoPull,
    sandboxRuntime: 'none',
    canRun: false,
  } as const;

  if (!crm) {
    return {
      ...unavailable,
      detail: 'Container Runtime Manager is not registered.',
    };
  }

  try {
    const execEngine = crm.listEnginesSync().find((engine) => engine.capabilities.exec);
    if (!execEngine) {
      return {
        ...unavailable,
        detail: 'No execution-capable container engine is registered.',
      };
    }

    return {
      enabled: true,
      language,
      image: SANDBOX_PROVISIONING_IMAGE,
      dockerReachable: false,
      daemonReachable: false,
      imagePresent: false,
      autoPullEnabled: config.dockerSandboxAutoPull,
      sandboxRuntime: execEngine.name,
      canRun: false,
      detail: `Execution engine "${execEngine.name}" is registered, but image availability and runtime health are not proven until pull and probe succeed.`,
    };
  } catch (error: unknown) {
    return {
      ...unavailable,
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

async function removeProbeContainer(
  crm: IContainerRuntimeManager,
  handle: ContainerHandle,
  image: string,
): Promise<string | null> {
  try {
    await crm.remove(handle);
    return null;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    logger.warn('Sandbox provisioning could not remove its probe container.', {
      image,
      containerId: handle.id,
      error: detail,
    });
    return detail;
  }
}

/**
 * Executes an image operation through the CRM.
 *
 * `ensure` and `probe` both create a hardened, network-isolated container and
 * execute a command in it. This is deliberate: it proves the image exists and
 * that the selected runtime can execute it. The probe container is always
 * removed, and a cleanup failure makes the operation fail closed.
 */
async function removeContainerImage(
  crm: IContainerRuntimeManager | null,
  image: string,
): Promise<SandboxOperationResult> {
  if (!crm) {
    return { ok: false, detail: 'Container Runtime Manager is not registered.' };
  }

  try {
    return await crm.removeImage(image);
  } catch (error: unknown) {
    return {
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

async function runContainerCommand(
  crm: IContainerRuntimeManager | null,
  image: string,
  language: SandboxProvisioningLanguage,
  action: 'ensure' | 'probe',
  timeoutMs: number,
): Promise<SandboxOperationResult> {
  if (!crm) {
    return { ok: false, detail: 'Container Runtime Manager is not registered.' };
  }

  let handle: ContainerHandle | undefined;
  let execResult: ExecResult | undefined;
  let operationError: string | null = null;
  let cleanupError: string | null = null;
  const probeCommand = SANDBOX_PROVISIONING_PROBE_COMMANDS[language];

  try {
    handle = await crm.create({
      image,
      command: [probeCommand.command, ...probeCommand.args],
      ttlMs: timeoutMs,
      network: { type: 'none' },
      security: {
        capDropAll: true,
        noNewPrivileges: true,
        readOnlyRootfs: true,
      },
    });
    execResult = await crm.exec(handle, {
      command: probeCommand.command,
      args: [...probeCommand.args],
      timeoutMs,
    });
  } catch (error: unknown) {
    operationError = error instanceof Error ? error.message : String(error);
  } finally {
    if (handle) {
      cleanupError = await removeProbeContainer(crm, handle, image);
    }
  }

  if (cleanupError) {
    return {
      ok: false,
      detail: `Container cleanup failed for image ${image}: ${cleanupError}`,
    };
  }
  if (operationError) {
    return {
      ok: false,
      detail: `Container operation failed for image ${image}: ${operationError}`,
    };
  }
  if (!execResult) {
    return {
      ok: false,
      detail: `Container operation for image ${image} produced no execution result.`,
    };
  }
  if (execResult.exitCode !== 0) {
    return {
      ok: false,
      detail: `Container execution failed for image ${image} with exit code ${execResult.exitCode ?? 'unknown'}: ${execResult.stderr.trim()}`,
    };
  }
  if (!execResult.stdout.includes('provisioned')) {
    return {
      ok: false,
      detail: `Container execution for image ${image} did not produce the ${language} probe marker.`,
    };
  }

  return {
    ok: true,
    detail: action === 'ensure'
      ? `Image ${image} was materialized and the CRM runtime executed its ${language} probe successfully.`
      : `Image ${image} passed a real CRM ${language} execution probe.`,
  };
}

/** Composes the subsystem ports from a CRM plus optional test overrides. */
export function composeProvisioningPorts(
  crm: IContainerRuntimeManager | null,
  overrides: Partial<SandboxProvisioningPorts> = {},
): SandboxProvisioningPorts {
  const ledger = overrides.ledger ?? new SandboxProvisioningLedger();
  return {
    getStatus: overrides.getStatus ?? ((language) => getEngineStatus(crm, language)),
    ledger,
    pullImage: overrides.pullImage
      ?? ((image: string, language: SandboxProvisioningLanguage) => runContainerCommand(
        crm,
        image,
        language,
        'ensure',
        config.dockerSandboxPullTimeoutMs || 300_000,
      )),
    removeImage: overrides.removeImage
      ?? ((image: string) => removeContainerImage(crm, image)),
    probeImage: overrides.probeImage
      ?? ((image: string, language: SandboxProvisioningLanguage) => runContainerCommand(
        crm,
        image,
        language,
        'probe',
        120_000,
      )),
    startStream: overrides.startStream ?? ((operation: string, _label: string) => {
      let closed = false;
      let ticks = 0;
      const executionId = `sandbox-provisioning-${operation}-${Date.now()}`;
      const publish = <E extends SystemLifecycleEventKey>(
        event: { readonly kind: E } & SystemLifecycleEvents[E],
      ): void => {
        try {
          void getSystemLifecycleBus()
            .publish(event.kind, event)
            .catch((error: unknown) => {
              logger.warn('Sandbox provisioning could not publish a lifecycle event.', {
                kind: event.kind,
                executionId,
                error: error instanceof Error ? error.message : String(error),
              });
            });
        } catch (error: unknown) {
          logger.warn('Sandbox provisioning lifecycle publication failed synchronously.', {
            kind: event.kind,
            executionId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      };
      return {
        tick(message: string) {
          if (closed) return;
          ticks += 1;
          publish({
            kind: 'delegation.tick',
            executionId,
            agentId: 'sandbox-provisioning',
            capabilityId: `sandbox.provisioning:${operation}`,
            at: new Date().toISOString(),
            outputBytes: 0,
            tail: message,
          });
        },
        complete(summary: string) {
          if (closed) return;
          closed = true;
          publish({
            kind: 'delegation.completed',
            executionId,
            agentId: 'sandbox-provisioning',
            capabilityId: `sandbox.provisioning:${operation}`,
            at: new Date().toISOString(),
            summary,
            ticks,
          });
        },
        fail(reason: string) {
          if (closed) return;
          closed = true;
          publish({
            kind: 'delegation.failed',
            executionId,
            agentId: 'sandbox-provisioning',
            capabilityId: `sandbox.provisioning:${operation}`,
            at: new Date().toISOString(),
            reason,
            ticks,
          });
        },
      };
    }),
    now: overrides.now ?? (() => new Date()),
  };
}

/** Governed chat-first sandbox provisioning. */
export class SandboxProvisioningSubsystem implements SelfConfigSubsystem {
  public readonly id = 'sandbox-provisioning';
  public readonly sensitivity = 'normal' as const;

  private readonly ports: SandboxProvisioningPorts;
  private liveProof: LiveProof | null = null;

  constructor(options: { ports: SandboxProvisioningPorts }) {
    this.ports = options.ports;
  }

  public describe(): SelfConfigDescription {
    const languages = SANDBOX_PROVISIONING_LANGUAGES.map((language) => {
      const status = this.ports.getStatus(language);
      const receipt = this.ports.ledger.list().find(
        (entry) => entry.image === SANDBOX_PROVISIONING_IMAGE,
      );
      const imageProof = this.liveProof?.image === SANDBOX_PROVISIONING_IMAGE
        ? this.liveProof
        : null;
      const proof = imageProof?.language === language ? imageProof : null;
      const languageReceipt = receipt?.language === language ? receipt : null;
      const daemonReachable = status.daemonReachable || imageProof !== null;
      const imagePresent = status.imagePresent || imageProof !== null;
      const canRun = status.canRun || proof !== null;
      const detail = proof
        ? `${status.detail} Live ${language} proof was captured at ${proof.at}.`
        : status.detail;
      return {
        language,
        image: SANDBOX_PROVISIONING_IMAGE,
        daemonReachable,
        imagePresent,
        canRun,
        detail,
        provisioned: languageReceipt !== null,
        proof: proof
          ? 'live-probe'
          : languageReceipt
            ? 'ledger-receipt'
            : 'none',
      };
    });

    return {
      summary: 'Governed chat-first provisioning of sibling sandbox boxes via CRM.',
      state: { languages },
      changeSchema: {
        type: 'object',
        properties: {
          operation: { type: 'string', enum: ['provision', 'teardown'] },
          language: { type: 'string', enum: SANDBOX_PROVISIONING_LANGUAGES },
        },
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];

    if (change.operation !== undefined) {
      const operation = String(change.operation);
      if (!['provision', 'teardown'].includes(operation)) {
        errors.push('operation must be "provision" or "teardown".');
      }
    }

    if (change.language !== undefined) {
      const language = String(change.language);
      if (!SANDBOX_PROVISIONING_LANGUAGES.includes(language as SandboxProvisioningLanguage)) {
        errors.push(`language must be one of: ${SANDBOX_PROVISIONING_LANGUAGES.join(', ')}.`);
      }
    }

    if (change.operation === 'provision') {
      const language = (change.language as SandboxProvisioningLanguage | undefined) ?? 'javascript';
      const status = this.ports.getStatus(language);
      if (!status.enabled) {
        errors.push('no execution-capable container engine is registered');
      }
      const receipt = this.ports.ledger.list().find(
        (entry) => entry.image === SANDBOX_PROVISIONING_IMAGE,
      );
      if (receipt) {
        errors.push('already provisioned');
      }
    }

    if (change.operation === 'teardown') {
      const receipt = this.ports.ledger.list().find(
        (entry) => entry.image === SANDBOX_PROVISIONING_IMAGE,
      );
      if (!receipt) {
        errors.push('No governed receipt found for teardown');
      }
    }

    if (errors.length > 0) {
      return { ok: false, errors };
    }
    return { ok: true };
  }

  public async apply(change: Record<string, unknown>): Promise<Record<string, unknown>> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Invalid sandbox-provisioning configuration: ${validation.errors?.join('; ')}`);
    }

    if (change.operation === 'provision') {
      const language = (change.language as SandboxProvisioningLanguage | undefined) ?? 'javascript';
      const stream = this.ports.startStream(
        'provision',
        `Provisioning sandbox for ${language}`,
      );

      stream.tick('Materializing and probing image...');
      const pullResult = await this.ports.pullImage(SANDBOX_PROVISIONING_IMAGE, language);
      if (!pullResult.ok) {
        const reason = `image pull failed: ${pullResult.detail}`;
        stream.fail(reason);
        throw new Error(reason);
      }

      stream.tick('Running isolated execution probe...');
      const probeResult = await this.ports.probeImage(SANDBOX_PROVISIONING_IMAGE, language);
      if (!probeResult.ok) {
        const rollback = await this.rollbackImage();
        const reason = rollback.ok
          ? `probe failed ${probeResult.detail} torn down`
          : `probe failed ${probeResult.detail}; rollback failed: ${rollback.detail}`;
        stream.fail(reason);
        throw new Error(reason);
      }

      const receipt: SandboxProvisioningReceipt = {
        image: SANDBOX_PROVISIONING_IMAGE,
        language,
        provisionedAt: this.ports.now().toISOString(),
        probe: probeResult,
        decidedBy: 'system_config',
      };
      try {
        this.ports.ledger.append(receipt);
      } catch (error: unknown) {
        const rollback = await this.rollbackImage();
        const detail = error instanceof Error ? error.message : String(error);
        const reason = rollback.ok
          ? `provisioning ledger write failed: ${detail}; image rolled back`
          : `provisioning ledger write failed: ${detail}; rollback failed: ${rollback.detail}`;
        stream.fail(reason);
        throw new Error(reason);
      }

      this.liveProof = {
        image: SANDBOX_PROVISIONING_IMAGE,
        language,
        at: receipt.provisionedAt,
      };
      stream.complete('Provisioning complete');
      return {
        success: true,
        operation: 'provision',
        image: SANDBOX_PROVISIONING_IMAGE,
        pull: pullResult,
        probe: probeResult,
      };
    }

    if (change.operation === 'teardown') {
      const stream = this.ports.startStream('teardown', 'Tearing down sandbox');
      const removeResult = await this.ports.removeImage(SANDBOX_PROVISIONING_IMAGE);
      if (!removeResult.ok) {
        stream.fail(`receipt kept: ${removeResult.detail}`);
        throw new Error(`receipt kept: ${removeResult.detail}`);
      }

      const removedReceipt = this.ports.ledger.remove(SANDBOX_PROVISIONING_IMAGE);
      if (!removedReceipt) {
        const reason = 'image was removed but the governed receipt could not be found';
        stream.fail(reason);
        throw new Error(reason);
      }
      this.liveProof = null;
      stream.complete('Teardown complete');
      return {
        success: true,
        operation: 'teardown',
        receiptRemoved: true,
        remove: removeResult,
      };
    }

    return { success: false, operation: 'unknown' };
  }

  public async healthcheck(): Promise<boolean> {
    const status = this.ports.getStatus('javascript');
    if (!status.enabled) {
      return false;
    }
    try {
      const result = await this.ports.probeImage(SANDBOX_PROVISIONING_IMAGE, 'javascript');
      if (!result.ok) {
        logger.warn('Sandbox provisioning health probe failed.', { detail: result.detail });
        return false;
      }
      this.liveProof = {
        image: SANDBOX_PROVISIONING_IMAGE,
        language: 'javascript',
        at: this.ports.now().toISOString(),
      };
      return true;
    } catch (error: unknown) {
      logger.warn('Sandbox provisioning health probe threw an error.', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  public snapshot(): Record<string, unknown> {
    const receipts = this.ports.ledger.list();
    return {
      receipts: receipts.map((receipt) => ({
        image: receipt.image,
        language: receipt.language,
        provisionedAt: receipt.provisionedAt,
        probe: { ...receipt.probe },
        decidedBy: receipt.decidedBy,
      })),
    };
  }

  public restore(snapshot: Record<string, unknown>): void {
    const rawReceipts = snapshot['receipts'];
    if (!Array.isArray(rawReceipts)) {
      throw new Error('Sandbox provisioning snapshot does not contain a receipts array.');
    }

    const receipts: SandboxProvisioningReceipt[] = [];
    for (const rawReceipt of rawReceipts) {
      const receipt = parseSandboxProvisioningReceipt(rawReceipt);
      if (
        !receipt
        || !SANDBOX_PROVISIONING_LANGUAGES.includes(receipt.language as SandboxProvisioningLanguage)
      ) {
        throw new Error('Sandbox provisioning snapshot contains an invalid receipt.');
      }
      receipts.push(receipt);
    }

    const currentReceipts = this.ports.ledger.list();
    for (const receipt of currentReceipts) {
      this.ports.ledger.remove(receipt.image);
    }
    for (const receipt of receipts) {
      this.ports.ledger.append(receipt);
    }
    this.liveProof = null;
  }

  private async rollbackImage(): Promise<SandboxOperationResult> {
    try {
      const result = await this.ports.removeImage(SANDBOX_PROVISIONING_IMAGE);
      return result.ok
        ? { ok: true, detail: 'Image removed.' }
        : { ok: false, detail: result.detail };
    } catch (error: unknown) {
      return {
        ok: false,
        detail: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
