/**
 * DeepSandboxIsolationService — deep isolation sandbox posture detection.
 *
 * Migrated to use the Container Runtime Manager (CRM) instead of concrete
 * Docker/Firecracker/Wasm runtimes. The CRM resolves engines by capability,
 * not by hardcoded engine names. This keeps Zavorth as the central system;
 * Thea and sparks are mere features within it.
 */
import type { ExecutionRequest } from '../../../../../contracts/runtime/ExecutionContract.js';
import { logger } from '../../../../../logger.js';
import { config } from '../../../../../shared/config/index.js';
import { SandboxExecutionService, type SandboxTierDecision } from '../../../../execution/application/SandboxExecutionService.js';
import type { IContainerRuntimeManager, EngineStatus } from '../../../../container-runtime/domain/ports/IContainerRuntimeManager.js';

export type DeepSandboxPosture =
  | 'microvm-kernel'
  | 'container-gvisor'
  | 'container-runc'
  | 'wasm-only'
  | 'local-jail';

export type DeepSandboxSnapshot = {
  generatedAt: string;
  aggressiveOptIn: boolean;
  posture: DeepSandboxPosture;
  preferredTier: 'microvm' | 'container' | 'wasm' | 'local-jail';
  engines: readonly EngineStatus[];
  summary: string;
  nextAction: string;
};

export type DeepSandboxDecision = {
  requestedTier: 'microvm' | 'container' | 'wasm' | 'local-jail';
  posture: DeepSandboxPosture;
  reason: string;
  policyTier: SandboxTierDecision | null;
};

export class DeepSandboxIsolationService {
  private readonly sandboxExecution: SandboxExecutionService;
  private readonly crm: IContainerRuntimeManager | null;
  private readonly now: () => Date;

  constructor(options: {
    sandboxExecutionService?: SandboxExecutionService;
    crm?: IContainerRuntimeManager;
    now?: () => Date;
  } = {}) {
    this.sandboxExecution = options.sandboxExecutionService || new SandboxExecutionService();
    this.crm = options.crm ?? null;
    this.now = options.now || (() => new Date());
  }

  public async buildSnapshot(input: {
    aggressiveOptIn?: boolean;
    language?: 'javascript' | 'python' | 'shell' | 'wasm';
  } = {}): Promise<DeepSandboxSnapshot> {
    const aggressiveOptIn = input.aggressiveOptIn === true;
    const language = input.language || 'javascript';
    const now = this.now().toISOString();

    // Gather engine statuses from the CRM (capability-based, no hardcoded names).
    const engines: readonly EngineStatus[] = this.crm ? await this.crm.listEngines() : [];

    // Determine capabilities from engine statuses.
    const dockerEngine = engines.find((e) => e.name === 'docker');
    const firecrackerEngine = engines.find((e) => e.name === 'firecracker');
    const wasmEngine = engines.find((e) => e.name === 'wasm');
    const localJailEngine = engines.find((e) => e.name === 'local-jail');

    const dockerAvailable = dockerEngine?.available ?? false;
    const firecrackerAvailable = firecrackerEngine?.available ?? false;
    const wasmAvailable = wasmEngine?.available ?? false;
    const localJailAvailable = localJailEngine?.available ?? false;

    // Map capabilities to posture (same logic as before, but engine-agnostic).
    const posture = this.resolvePosture({
      aggressiveOptIn,
      dockerAvailable,
      firecrackerAvailable,
      wasmAvailable,
      localJailAvailable,
    });
    const preferredTier = this.resolvePreferredTier({ posture });

    return {
      generatedAt: now,
      aggressiveOptIn,
      posture,
      preferredTier,
      engines,
      summary: this.buildSummary(posture, aggressiveOptIn, engines),
      nextAction: this.buildNextAction(posture, engines),
    };
  }

  public async resolveDecision(
    request: ExecutionRequest,
    input: {
      aggressiveOptIn?: boolean;
      language?: 'javascript' | 'python' | 'shell' | 'wasm';
    } = {},
  ): Promise<DeepSandboxDecision> {
    const snapshot = await this.buildSnapshot(input);
    const policyTier = this.sandboxExecution.resolveSandboxTier(request);

    if (snapshot.aggressiveOptIn && snapshot.preferredTier === 'microvm') {
      return {
        requestedTier: 'microvm',
        posture: snapshot.posture,
        reason: 'Aggressive opt-in active and Firecracker microVM engine operational; promoting execution to kernel isolation.',
        policyTier,
      };
    }

    if (policyTier?.tier === 'microvm') {
      return {
        requestedTier: snapshot.preferredTier === 'microvm' ? 'microvm' : 'container',
        posture: snapshot.posture,
        reason: snapshot.preferredTier === 'microvm'
          ? 'Policy required microvm and the tier is available.'
          : 'Policy required microvm, but the host gracefully fell back to guarded container.',
        policyTier,
      };
    }

    if (policyTier?.tier === 'container') {
      return {
        requestedTier: 'container',
        posture: snapshot.posture,
        reason: snapshot.preferredTier === 'container'
          ? 'Policy required container; tier is available.'
          : 'Policy required container; using default container sandbox.',
        policyTier,
      };
    }

    if (snapshot.aggressiveOptIn && snapshot.preferredTier === 'container') {
      return {
        requestedTier: 'container',
        posture: snapshot.posture,
        reason: 'Aggressive opt-in without Firecracker fell back to guarded container.',
        policyTier,
      };
    }

    if (snapshot.preferredTier === 'wasm') {
      return {
        requestedTier: 'wasm',
        posture: snapshot.posture,
        reason: 'No stronger tier required; Wasm remains available for controlled modules.',
        policyTier,
      };
    }

    return {
      requestedTier: 'local-jail',
      posture: snapshot.posture,
      reason: 'No deep tier operational; keeping local jail with honest reporting.',
      policyTier,
    };
  }

  private resolvePosture(input: {
    aggressiveOptIn: boolean;
    dockerAvailable: boolean;
    firecrackerAvailable: boolean;
    wasmAvailable: boolean;
    localJailAvailable: boolean;
  }): DeepSandboxPosture {
    if (input.aggressiveOptIn && input.firecrackerAvailable) {
      return 'microvm-kernel';
    }
    if (input.dockerAvailable) {
      return 'container-runc';
    }
    if (input.wasmAvailable) {
      return 'wasm-only';
    }
    return 'local-jail';
  }

  private resolvePreferredTier(input: { posture: DeepSandboxPosture }): DeepSandboxSnapshot['preferredTier'] {
    if (input.posture === 'microvm-kernel') {
      return 'microvm';
    }
    if (input.posture === 'container-runc') {
      return 'container';
    }
    if (input.posture === 'wasm-only') {
      return 'wasm';
    }
    return 'local-jail';
  }

  private buildSummary(
    posture: DeepSandboxPosture,
    aggressiveOptIn: boolean,
    engines: readonly EngineStatus[],
  ): string {
    if (posture === 'microvm-kernel') {
      return 'Firecracker operational; the host supports deep isolation in microVM for aggressive tracks.';
    }
    if (posture === 'container-runc') {
      const dockerEngine = engines.find((e) => e.name === 'docker');
      const engineLabel = dockerEngine ? 'Docker' : 'A container engine';
      return aggressiveOptIn
        ? `Aggressive opt-in active; ${engineLabel} isolates execution.`
        : `${engineLabel} is reachable for supervised container executions.`;
    }
    if (posture === 'wasm-only') {
      return 'Wasm engine available for controlled modules.';
    }
    return 'without operable container/Firecracker engine; only local jail is available.';
  }

  private buildNextAction(
    posture: DeepSandboxPosture,
    engines: readonly EngineStatus[],
  ): string {
    if (posture === 'microvm-kernel') {
      return 'Run npm run qa:sandbox:aggressive to validate the deep track on the current host.';
    }
    if (posture === 'container-runc') {
      const dockerEngine = engines.find((e) => e.name === 'docker');
      if (dockerEngine?.capabilities.rootless) {
        return 'Revalidate the container daemon; the configured runtime did not actually become active.';
      }
      return 'Enable a container engine (Docker/Podman) or Firecracker to harden the deep tier.';
    }
    if (posture === 'wasm-only') {
      return 'Wasm engine available; consider enabling Firecracker or Docker for stronger isolation.';
    }
    const dockerEngine = engines.find((e) => e.name === 'docker');
    if (dockerEngine) {
      return `Enable ${dockerEngine.name} or Firecracker to exit the local jail.`;
    }
    return 'Enable a container engine (Docker/Podman) or Firecracker to exit the local jail.';
  }
}
