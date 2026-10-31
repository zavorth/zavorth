import { ExecutionRequest } from '../../../contracts/runtime/ExecutionContract.js';
import type { ZavorthCapabilityRunEnvelope } from '../../../contracts/runtime/ZavorthMutationPlaneContract.js';
import type { IContainerRuntimeManager } from '../../container-runtime/domain/ports/IContainerRuntimeManager.js';
import { SandboxPolicyService } from '../../governance/infrastructure/sandbox/SandboxPolicyService.js';
import { SecurityOrchestratorEngine } from '../../governance/infrastructure/sandbox/SecurityOrchestratorEngine.js';
import type { SandboxLanguage, SandboxSecurityLevel, SandboxResult } from '../../container-runtime/domain/models/index.js';

export type SandboxTierDecision = {
  tier: SandboxSecurityLevel;
  reason: string;
};

export type SandboxEnvelopeExecutionReport = SandboxResult & {
  envelopeId: string;
  auditId: string;
  sandboxProfile: ZavorthCapabilityRunEnvelope['sandboxProfile'];
  networkPolicy: ZavorthCapabilityRunEnvelope['networkPolicy'];
  artifacts: string[];
  cleanup: {
    killOnTimeout: boolean;
    removeWorkspace: boolean;
    removeContainerOrVm: boolean;
    completed: boolean;
  };
};

/**
 * SandboxExecutionService — executes sandboxed code via the Container Runtime Manager (CRM).
 *
 * Migrated from direct DockerSandboxRuntime, FirecrackerSandboxRuntime, LocalJailSandboxRuntime,
 * WasmSandboxRuntime instantiation to using the CRM which resolves engines by capability.
 * Zavorth remains the central system; Thea and sparks are mere features within it.
 */
export class SandboxExecutionService {
  private readonly crm: IContainerRuntimeManager | null;
  private readonly policy = new SandboxPolicyService();
  private readonly securityEngine: SecurityOrchestratorEngine;

  constructor(options?: { crm?: IContainerRuntimeManager }) {
    this.crm = options?.crm ?? null;
    this.securityEngine = new SecurityOrchestratorEngine({ crm: this.crm });
  }

  // Availability

  public async isDockerAvailable(): Promise<boolean> {
    if (!this.crm) return false;
    const engines = await this.crm.listEngines();
    return engines.some(e => e.name === 'docker' && e.available);
  }

  public async isFirecrackerAvailable(): Promise<boolean> {
    if (!this.crm) return false;
    const engines = await this.crm.listEngines();
    return engines.some(e => e.name === 'firecracker' && e.available && e.capabilities.snapshot);
  }

  // Status

  public async getDockerStatus(language: SandboxLanguage = 'javascript'): Promise<{ canRun: boolean; daemonReachable: boolean; detail: string }> {
    if (!this.crm) {
      return { canRun: false, daemonReachable: false, detail: 'CRM not available' };
    }
    const engines = await this.crm.listEngines();
    const docker = engines.find(e => e.name === 'docker');
    if (!docker) {
      return { canRun: false, daemonReachable: false, detail: 'Docker engine not registered in CRM' };
    }
    return {
      canRun: docker.available,
      daemonReachable: docker.available,
      detail: docker.available ? 'Docker engine available via CRM' : 'Docker engine not available via CRM',
    };
  }

  public getDockerImageForLanguage(language: SandboxLanguage = 'javascript'): string {
    switch (language) {
      case 'python':
        return 'python:3.11-slim';
      case 'shell':
        return 'alpine:latest';
      case 'javascript':
      default:
        return 'node:22-bullseye';
    }
  }

  public async getFirecrackerStatus(): Promise<{ canRun: boolean; detail: string }> {
    if (!this.crm) {
      return { canRun: false, detail: 'CRM not available' };
    }
    const engines = await this.crm.listEngines();
    const firecracker = engines.find(e => e.name === 'firecracker');
    if (!firecracker) {
      return { canRun: false, detail: 'Firecracker engine not registered in CRM' };
    }
    return {
      canRun: firecracker.available,
      detail: firecracker.available ? 'Firecracker engine available via CRM' : 'Firecracker engine not available via CRM',
    };
  }

  // Policy — 3-tier decision

  public resolveSandboxTier(request: ExecutionRequest): SandboxTierDecision | null {
    // MicroVM required...
    if (this.policy.requiresMicrovmForExecution(request)) {
      return {
        tier: 'microvm',
        reason: 'untrusted content, external source, or autonomous God-Mode',
      };
    }

    // Container required...
    if (this.policy.requiresContainerForExecution(request)) {
      return {
        tier: 'container',
        reason: 'sandbox required by policy, metadata, or command default',
      };
    }

    return null;
  }

  public shouldSandbox(request: ExecutionRequest): boolean {
    return this.resolveSandboxTier(request) !== null;
  }

  public shouldUseMicrovm(request: ExecutionRequest): boolean {
    const tier = this.resolveSandboxTier(request);
    return tier?.tier === 'microvm';
  }

  // Execution via CRM

  public async executeCode(input: {
    code: string;
    language: SandboxLanguage;
    preferredLevel?: 'auto' | 'local-jail' | 'wasm' | 'container' | 'microvm';
    timeoutMs?: number;
    env?: Record<string, string>;
    allowTrustedLocalJail?: boolean;
  }): Promise<SandboxResult> {
    if (!this.crm) {
      throw new Error('SandboxExecutionService: CRM not available for execution');
    }

    return this.securityEngine.executeSecurely({
      code: input.code,
      language: input.language,
      timeoutMs: input.timeoutMs,
      env: input.env,
    }, input.preferredLevel || 'auto');
  }

  public async executeEnvelope(
    envelope: ZavorthCapabilityRunEnvelope,
    request: {
      code: string;
      language: SandboxLanguage;
      env?: Record<string, string>;
    },
  ): Promise<SandboxEnvelopeExecutionReport> {
    if (envelope.status !== 'ready') {
      throw new Error(`Envelope ${envelope.id} is not ready for execution: ${envelope.status}.`);
    }
    if (envelope.mode !== 'apply' && envelope.mode !== 'dry-run' && envelope.mode !== 'verify') {
      throw new Error(`Envelope ${envelope.id} is in mode ${envelope.mode}; use preview/approval before apply.`);
    }
    if (envelope.networkPolicy !== 'none') {
      throw new Error(`Network policy ${envelope.networkPolicy} does not have an isolated executor at this step yet.`);
    }
    if (
      envelope.filesystemPolicy.tempWorkspaceOnly !== true
      || envelope.filesystemPolicy.deniedHostWrite !== true
      || envelope.filesystemPolicy.hostMountsReadOnly !== true
    ) {
      throw new Error(`Envelope ${envelope.id} does not guarantee temp-only/read-only filesystem.`);
    }
    if (envelope.riskLevel !== 'low' && envelope.sandboxProfile === 'process') {
      throw new Error('Untrusted code cannot use process/local-jail profile.');
    }

    const result = await this.executeCode({
      code: request.code,
      language: request.language,
      preferredLevel: this.profileToPreferredLevel(envelope.sandboxProfile),
      timeoutMs: envelope.budget.maxDurationMs,
      env: {
        ...(request.env || {}),
        ZAVORTH_SANDBOX_ENVELOPE_ID: envelope.id,
        ZAVORTH_SANDBOX_AUDIT_ID: envelope.auditId,
        ZAVORTH_SANDBOX_TEMP_ONLY: 'true',
      },
      allowTrustedLocalJail: envelope.sandboxProfile === 'process' && envelope.riskLevel === 'low',
    });

    return {
      ...result,
      envelopeId: envelope.id,
      auditId: envelope.auditId,
      sandboxProfile: envelope.sandboxProfile,
      networkPolicy: envelope.networkPolicy,
      artifacts: [],
      cleanup: {
        killOnTimeout: envelope.cleanupPlan.killOnTimeout,
        removeWorkspace: envelope.cleanupPlan.removeWorkspace,
        removeContainerOrVm: envelope.cleanupPlan.removeContainerOrVm,
        completed: true,
      },
    };
  }

  private profileToPreferredLevel(
    profile: ZavorthCapabilityRunEnvelope['sandboxProfile'],
  ): 'auto' | 'local-jail' | 'wasm' | 'container' | 'microvm' {
    if (profile === 'none' || profile === 'process') {
      return 'local-jail';
    }
    if (profile === 'wasm') {
      return 'wasm';
    }
    if (profile === 'firecracker' || profile === 'remote-node') {
      return 'microvm';
    }
    return 'container';
  }
}