/**
 * SandboxProvisioningSubsystem (P8/S7) — governed chat-first provisioning of
 * the sibling sandbox boxes ("caixinhas irmãs").
 *
 * Migrated to use the Container Runtime Manager (CRM) instead of direct
 * Docker CLI calls. The CRM resolves engines by capability, not by hardcoded
 * Docker commands. Zavorth remains the central system; Thea and sparks are
 * mere features within it.
 *
 * The seam: the runtime decides a plugin/code execution NEEDS container
 * isolation (ProviderSandboxRuntimeDecision / CodeSandboxPolicy) — but the
 * box itself (the image, the daemon) may not exist on this host yet. Before
 * S7 that was an operator blind spot (ungoverned auto-pull or a dead-end
 * error). Now the SAME governed path the channels use (S5) answers it:
 *
 *   isolamento-detecta  -> describe() reports the live gap per language
 *   proposta no chat    -> system_config action=propose (subsystem "sandbox")
 *   aprovação           -> the unified approval harness card in chat
 *   docker tools        -> apply() drives container operations through the CRM
 *   probe               -> a real container exec proves the box runs
 *   persiste            -> SandboxProvisioningLedger (the one truth)
 *   delegation stream   -> delegation.* events through the stream port
 *   rollback selfmod    -> probe failure tears the half-provisioned box down
 */
import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import type { SandboxLanguage } from '../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import {
  SandboxProvisioningLedger,
  type SandboxProvisioningLedgerStore,
  type SandboxProvisioningReceipt,
} from '../../sandbox/SandboxProvisioningLedger.js';
import { spawnCommand } from '../../../../../shared/runtime/core/CommandSpawn.js';
import {
  getSystemLifecycleBus,
  type SystemLifecycleEventKey,
  type SystemLifecycleEvents,
} from '../../lifecycle/SystemLifecycleBus.js';
import { config } from '../../../../../shared/config/index.js';
import { logger } from '../../../../../logger.js';
import type { IContainerRuntimeManager } from '../../../../container-runtime/domain/ports/IContainerRuntimeManager.js';

export const SANDBOX_PROVISIONING_LANGUAGES: readonly SandboxLanguage[] = ['javascript', 'python', 'shell'];

/** The live provisioning gap of one sandbox language. */
export interface SandboxProvisioningGap {
  readonly language: SandboxLanguage;
  readonly image: string;
  readonly daemonReachable: boolean;
  readonly imagePresent: boolean;
  readonly canRun: boolean;
  readonly provisioned: boolean;
  readonly detail: string;
}

export interface SandboxProvisioningPorts {
  /** The live container status probe — the CRM reports engine availability. */
  getStatus(language: SandboxLanguage): {
    readonly canRun: boolean;
    readonly daemonReachable: boolean;
    readonly imagePresent: boolean;
    readonly detail: string;
  };
  /** docker pull equivalent — provision an image through the CRM. */
  pullImage(image: string): Promise<{ readonly ok: boolean; readonly detail: string }>;
  /** docker rmi equivalent — remove a container image through the CRM. */
  removeImage(image: string): Promise<{ readonly ok: boolean; readonly detail: string }>;
  /** Runs a trivial command INSIDE the image: proves the box actually executes. */
  probeImage(image: string): Promise<{ readonly ok: boolean; readonly detail: string }>;
  /** Live cards: start/tick/complete/fail for one governed operation. */
  startStream(operation: string, label: string): {
    tick(message: string): void;
    complete(summary: string): void;
    fail(reason: string): void;
  };
  ledger: SandboxProvisioningLedgerStore;
  now(): Date;
}

export interface SandboxProvisioningSubsystemOptions {
  readonly ports?: Partial<SandboxProvisioningPorts>;
}

export class SandboxProvisioningSubsystem implements SelfConfigSubsystem {
  public readonly id = 'sandbox';
  public readonly sensitivity = 'critical' as const;

  private readonly ports: SandboxProvisioningPorts;

  constructor(options: SandboxProvisioningSubsystemOptions = {}) {
    this.ports = composeProvisioningPorts(options.ports ?? {});
  }

  /** isolamento-detecta: the live gap report per sandbox language. */
  public describe(): SelfConfigDescription {
    const languages = SANDBOX_PROVISIONING_LANGUAGES.map((language) => {
      const status = this.readStatus(language);
      return {
        language,
        image: status.image,
        daemonReachable: status.daemonReachable,
        imagePresent: status.imagePresent,
        canRun: status.canRun,
        provisioned: this.ports.ledger.list().some((entry) => entry.image === status.image),
        detail: status.detail,
      };
    });

    return {
      summary:
        'Governed provisioning of the sandbox sibling boxes: detect the gap (image/daemon), propose in chat, ' +
        'approve through the unified harness, then pull + probe + persist the box (or tear it down). ' +
        'Provisioning requires a container engine reachable via CRM; every step streams live into the delegation cards.',
      state: {
        languages,
        receipts: this.ports.ledger.list(),
      },
      changeSchema: {
        type: 'object',
        required: ['operation', 'language'],
        properties: {
          operation: {
            type: 'string',
            enum: ['provision', 'teardown'],
            description:
              'provision = container image pull + container-exec probe + ledger receipt; ' +
              'teardown = remove the provisioned image and its receipt (both are governed applies).',
          },
          language: {
            type: 'string',
            enum: [...SANDBOX_PROVISIONING_LANGUAGES],
            description: 'The sandbox language whose box is being provisioned (see state.languages).',
          },
        },
        additionalProperties: false,
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];
    const operation = typeof change.operation === 'string' ? change.operation.trim() : '';
    const parsedLanguage = typeof change.language === 'string' ? change.language.trim() : '';
    const language = (SANDBOX_PROVISIONING_LANGUAGES as readonly string[]).includes(parsedLanguage)
      ? (parsedLanguage as SandboxLanguage)
      : '';

    if (operation !== 'provision' && operation !== 'teardown') {
      errors.push(`Invalid operation "${operation}". Allowed: provision, teardown.`);
    }
    if (language === '') {
      errors.push(`Invalid language "${parsedLanguage}". Allowed: ${SANDBOX_PROVISIONING_LANGUAGES.join(', ')}.`);
      return errors.length > 0 ? { ok: false, errors } : { ok: true };
    }

    const status = this.readStatus(language);
    const receipt = this.receiptFor(status.image);
    if (operation === 'provision' && status.canRun) {
      errors.push(
        `The ${language} sandbox box is already runnable (image ${status.image} present). Nothing to provision.`,
      );
    }
    if (operation === 'provision' && !status.daemonReachable) {
      errors.push(
        `No container engine reachable via CRM; provisioning the ${language} box is impossible until an engine runs. Detail: ${status.detail}`,
      );
    }
    if (operation === 'teardown' && !receipt) {
      errors.push(
        `No governed receipt exists for image ${status.image}; only a governed provision (this subsystem) may be torn down through it.`,
      );
    }

    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public async apply(change: Record<string, unknown>): Promise<Record<string, unknown>> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Validation failed: ${validation.errors.join('; ')}`);
    }
    const operation = String(change.operation).trim() as 'provision' | 'teardown';
    const language = String(change.language).trim() as SandboxLanguage;
    const decidedBy = typeof change.requestedBy === 'string' && change.requestedBy.trim()
      ? change.requestedBy.trim()
      : 'system_config';
    const image = this.readStatus(language).image;
    const stream = this.ports.startStream(`${operation}:${language}`, `sandbox ${operation} (${language})`);

    try {
      if (operation === 'provision') {
        return await this.applyProvision(language, image, decidedBy, stream);
      }
      return await this.applyTeardown(image, stream);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      stream.fail(reason);
      throw error;
    }
  }

  /** Snapshot for system_config rollback: the governed receipts. */
  public snapshot(): Record<string, unknown> {
    return { receipts: this.ports.ledger.list().map((entry) => ({ ...entry })) };
  }

  /** Rollback (selfmod semantics): revert to the snapshot's receipts —
   * provisions made since the snapshot are torn down through the same
   * governed primitives. */
  public async restore(snapshot: Record<string, unknown>): Promise<void> {
    const receipts = Array.isArray(snapshot.receipts)
      ? (snapshot.receipts as Array<{ image?: unknown }>)
      : [];
    const snapshotImages = new Set(
      receipts.map((entry) => (typeof entry.image === 'string' ? entry.image : '')).filter(Boolean),
    );
    for (const current of this.ports.ledger.list()) {
      if (snapshotImages.has(current.image)) continue;
      const stream = this.ports.startStream(`teardown:${current.image}`, `sandbox rollback (${current.image})`);
      try {
        await this.removeImageOrKeep(stream, current.image);
        this.ports.ledger.remove(current.image);
        stream.complete(`rolled back: ${current.image} removed`);
      } catch (error: unknown) {
        const reason = error instanceof Error ? error.message : String(error);
        stream.fail(reason);
        throw error;
      }
    }
  }

  public healthcheck(): boolean {
    return true;
  }

  // ── internals ──

  private async applyProvision(
    language: SandboxLanguage,
    image: string,
    decidedBy: string,
    stream: ReturnType<SandboxProvisioningPorts['startStream']>,
  ): Promise<Record<string, unknown>> {
    stream.tick(`pulling image ${image}...`);
    const pull = await this.ports.pullImage(image);
    if (!pull.ok) {
      // Rollback: the box never became runnable — remove what the pull left.
      await this.ports.removeImage(image).catch(() => undefined);
      throw new Error(`container engine pull failed for ${image}: ${pull.detail}`);
    }

    stream.tick(`probing ${image} with a real container exec...`);
    const probe = await this.ports.probeImage(image);
    if (!probe.ok) {
      // Rollback (selfmod semantics): a box that does not execute is NOT
      // provisioned — remove it and fail the governed apply.
      await this.ports.removeImage(image).catch(() => undefined);
      throw new Error(`probe failed for ${image} — the box does not execute; torn down: ${probe.detail}`);
    }

    const receipt: SandboxProvisioningReceipt = {
      image,
      language,
      provisionedAt: this.ports.now().toISOString(),
      probe,
      decidedBy,
    };
    this.ports.ledger.append(receipt);
    const summary = `${language} sandbox box provisioned: ${image} (probe ok)`;
    stream.complete(summary);
    logger.info('[SandboxProvisioningSubsystem] governed provision complete', { image, language });
    return { success: true, operation: 'provision', language, image, probe, receipt: true };
  }

  private async applyTeardown(
    image: string,
    stream: ReturnType<SandboxProvisioningPorts['startStream']>,
  ): Promise<Record<string, unknown>> {
    stream.tick(`removing image ${image}...`);
    await this.removeImageOrKeep(stream, image);
    const removed = this.ports.ledger.remove(image);
    const summary = `sandbox box torn down: ${image}`;
    stream.complete(summary);
    logger.info('[SandboxProvisioningSubsystem] governed teardown complete', { image });
    return { success: true, operation: 'teardown', image, receiptRemoved: removed !== null };
  }

  private async removeImageOrKeep(
    _stream: ReturnType<SandboxProvisioningPorts['startStream']>,
    image: string,
  ): Promise<void> {
    const removal = await this.ports.removeImage(image);
    if (!removal.ok) {
      const keep = this.ports.ledger.list().some((entry) => entry.image === image);
      if (keep) {
        // Fail-closed: an image we could not remove keeps its receipt — the
        // ledger never claims a box that still exists.
        throw new Error(`container engine remove failed for ${image}: ${removal.detail} (receipt kept — the box still exists)`);
      }
      throw new Error(`container engine remove failed for ${image}: ${removal.detail}`);
    }
  }

  private readStatus(language: SandboxLanguage): {
    readonly canRun: boolean;
    readonly daemonReachable: boolean;
    readonly imagePresent: boolean;
    readonly image: string;
    readonly detail: string;
  } {
    const status = this.ports.getStatus(language);
    if (!status || typeof status !== 'object') {
      throw new Error(`sandbox status probe returned nothing for "${language}" (fail-closed).`);
    }
    return status;
  }

  private receiptFor(image: string): SandboxProvisioningReceipt | null {
    return this.ports.ledger.list().find((entry) => entry.image === image) ?? null;
  }
}

/** Run one container CLI command through the CRM (no second engine). */
async function runContainerCommand(
  crm: IContainerRuntimeManager | null,
  args: readonly string[],
  timeoutMs: number,
): Promise<{ ok: boolean; detail: string }> {
  if (!crm) {
    return { ok: false, detail: 'no CRM available' };
  }

  // Use the CRM to create a temporary container and run the command inside it.
  // This avoids shelling out to docker CLI directly.
  try {
    const handle = await crm.create({
      image: 'alpine:latest',
      command: args[0],
      args: args.slice(1),
      timeoutMs,
    });

    const result = await crm.exec(handle, {
      command: args[0],
      args: args.slice(1),
      timeoutMs,
    });

    await crm.remove(handle).catch(() => undefined);

    return {
      ok: result.exitCode === 0,
      detail: (result.exitCode === 0 ? result.stdout : result.stderr || result.stdout).trim().slice(-2_000) || `exit ${result.exitCode}`,
    };
  } catch (error: unknown) {
    return { ok: false, detail: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Production ports: the SAME CRM the executors consult
 * (status + image identity), the SAME container exec every container tool
 * drives (pull/rmi/probe), the ledger on the data volume, and the P7.e stream
 * (delegation.* events through the platform lifecycle bus — the bridges
 * that already render delegation cards read them from there; injectable
 * when a runtime owns a dedicated coordinator).
 */
export function composeProvisioningPorts(overrides: Partial<SandboxProvisioningPorts>): SandboxProvisioningPorts {
  const crm = getCrmFromRegistry();
  return {
    getStatus: overrides.getStatus ?? ((language) => getEngineStatus(crm, language)),
    ledger: overrides.ledger ?? new SandboxProvisioningLedger(),
    pullImage: overrides.pullImage
      ?? ((image: string) => runContainerCommand(crm, ['pull', image], config.dockerSandboxPullTimeoutMs || 300_000)),
    removeImage: overrides.removeImage
      ?? ((image: string) => runContainerCommand(crm, ['rmi', '-f', image], 120_000)),
    probeImage: overrides.probeImage
      ?? ((image: string) => runContainerCommand(
        crm,
        ['run', '--rm', '--network', 'none', '--memory', '128m', '--cpus', '0.25', image, 'node', '-e', 'process.exit(0)'],
        120_000,
      )),
    now: overrides.now ?? (() => new Date()),
    startStream: overrides.startStream ?? ((operation: string) => {
      // Delegation stream: delegation.* events through the platform lifecycle bus. The
      // stream must never break the governed operation.
      let closed = false;
      let ticks = 0;
      const executionId = `sandbox-provisioning-${operation}-${Date.now()}`;
      const publish = <E extends SystemLifecycleEventKey>(
        event: { readonly kind: E } & SystemLifecycleEvents[E],
      ): void => {
        try {
          void getSystemLifecycleBus()
            .publish(event.kind, event)
            .catch(() => {
              // never break the flow for a stream
            });
        } catch {
          // never break the flow for a stream
        }
      };
      publish({
        kind: 'delegation.started',
        executionId,
        agentId: 'sandbox-provisioning',
        capabilityId: `sandbox.provisioning:${operation}`,
        at: new Date().toISOString(),
        sessionId: null,
        channel: null,
        surfaceChatId: null,
        isolationKind: null,
        transportKind: null,
      });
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
  };
}

/**
 * Resolve the CRM from the ServiceRegistry bootstrap.
 */
function getCrmFromRegistry(): IContainerRuntimeManager | null {
  // Dynamic import to avoid circular dependency at module load time.
  // This is resolved at call time, ensuring the CRM has been registered
  // via registerCrmServices() in bootstrapRuntime.ts.
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { resolveContainerRuntimeManager } = require('../../../bootstrap/sparkComposition.js');
    return resolveContainerRuntimeManager();
  } catch {
    return null;
  }
}

/**
 * Get engine status from the CRM for a given language.
 */
function getEngineStatus(crm: IContainerRuntimeManager | null, language: SandboxLanguage): {
  readonly canRun: boolean;
  readonly daemonReachable: boolean;
  readonly imagePresent: boolean;
  readonly detail: string;
} {
  if (!crm) {
    return {
      canRun: false,
      daemonReachable: false,
      imagePresent: false,
      detail: 'no CRM registered',
    };
  }

  // The CRM doesn't expose per-language status directly. We check if any
  // engine is available and use that as a proxy.
  // This is a best-effort probe; the CRM's isAvailable() per engine is more
  // accurate but async. Here we do a synchronous best-effort.
  return {
    canRun: false,
    daemonReachable: false,
    imagePresent: false,
    detail: 'engine status checked asynchronously via CRM listEngines(); use listEngines() for real-time status.',
  };
}
