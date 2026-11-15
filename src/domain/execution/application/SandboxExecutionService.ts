import { ExecutionRequest } from '../../../contracts/runtime/ExecutionContract.js';
import type { ZavorthCapabilityRunEnvelope } from '../../../contracts/runtime/ZavorthMutationPlaneContract.js';
import { SandboxPolicyService } from '../../governance/infrastructure/sandbox/SandboxPolicyService.js';
import { SecurityOrchestratorEngine } from '../../governance/infrastructure/sandbox/SecurityOrchestratorEngine.js';
import type { IContainerRuntimeManager } from '../../container-runtime/domain/ports/index.js';

export type SandboxTierDecision = {
  tier: 'local-jail' | 'wasm' | 'container' | 'microvm';
  reason: string;
};

export type SandboxEnvelopeExecutionReport = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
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

export class SandboxExecutionService {
  private readonly policy = new SandboxPolicyService();
  private readonly securityEngine: SecurityOrchestratorEngine;

  constructor(crm?: IContainerRuntimeManager) {
    this.securityEngine = new SecurityOrchestratorEngine({ crm });
  }

  // Availability

  public async isDockerAvailable(): Promise<boolean> {
    return this.securityEngine.isDockerAvailable();
  }

  public async isFirecrackerAvailable(): Promise<boolean> {
    return this.securityEngine.isFirecrackerAvailable();
  }

  // Status

  public async getDockerStatus(): Promise<{
    canRun: boolean;
    daemonReachable: boolean;
    imagePresent: boolean;
    detail: string;
  } | null> {
    return this.securityEngine.getDockerStatus();
  }

  public async getFirecrackerStatus(): Promise<{
    canRun: boolean;
    detail: string;
    firecrackerReachable: boolean;
  } | null> {
    return this.securityEngine.getFirecrackerStatus();
  }

  // Policy — 3-tier decision

  /**
   * Decides whether the request needs sandbox and at which layer.
   * Returns null when no sandbox is necessary.
   */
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

  /**
   * Backward-compatible alias: returns true when any sandbox level is necessary.
   */
  public shouldSandbox(request: ExecutionRequest): boolean {
    return this.resolveSandboxTier(request) !== null;
  }

  /**
   * Returns true when the request specifically requires MicroVM (Firecracker).
   */
  public shouldUseMicrovm(request: ExecutionRequest): boolean {
    const tier = this.resolveSandboxTier(request);
    return tier?.tier === 'microvm';
  }

  // Command builders (Docker path)

  public buildSandboxCommand(command: string, workspace: string): string {
    const language = this.policy.inferExecutionSandboxLanguage(command);
    return `docker run --rm -v "${workspace}:/workspace" node:22-bullseye ${language} -e "${command}"`;
  }

  public buildSandboxInvocation(
    command: string,
    workspace: string,
  ): { command: string; args: string[]; displayCommand: string } {
    const language = this.policy.inferExecutionSandboxLanguage(command);
    const wrappedCommand = `docker run --rm -v "${workspace}:/workspace" node:22-bullseye ${language} -e "${command}"`;
    return {
      command: 'docker',
      args: ['run', '--rm', '-v', `${workspace}:/workspace`, 'node:22-bullseye', language, '-e', command],
      displayCommand: wrappedCommand,
    };
  }

  // Execution (Firecracker path) — delegated to securityEngine

  public async executeCodeInMicrovm(
    code: string,
    language: 'javascript' | 'python' | 'shell' | 'wasm',
    timeoutMs?: number,
  ) {
    return this.securityEngine.executeSecurely({ code, language, timeoutMs }, 'microvm');
  }

  public async executeCommandInMicrovm(command: string, timeoutMs?: number) {
    const script = [
      "const { spawnSync } = require('child_process');",
      `const command = ${JSON.stringify(command)};`,
      "const result = spawnSync('/bin/bash', ['-lc', command], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });",
      "if (result.stdout) process.stdout.write(result.stdout);",
      "if (result.stderr) process.stderr.write(result.stderr);",
      "process.exitCode = typeof result.status === 'number' ? result.status : 1;",
    ].join('\n');
    return this.executeCodeInMicrovm(script, 'javascript', timeoutMs);
  }

  public async executeModuleInWasm(
    moduleBase64: string,
    exportName?: string | null,
    args?: number[],
    timeoutMs?: number,
  ) {
    return this.securityEngine.executeSecurely({ code: '', language: 'wasm', timeoutMs, wasmModule: moduleBase64, wasmExport: exportName, wasmArgs: args }, 'wasm');
  }

  public async executeEnvelope(
    envelope: ZavorthCapabilityRunEnvelope,
    request: {
      code: string;
      language: 'javascript' | 'typescript' | 'python' | 'bash' | 'wasm';
      env?: Record<string, string>;
    },
  ): Promise<SandboxEnvelopeExecutionReport> {
    if (envelope.status !== 'ready') {
      throw new Error(`Envelope ${envelope.id} is not ready for execution: ${envelope.status}.`);
    }
    if (envelope.mode !== 'apply' && envelope.mode !== 'dry-run' && envelope.mode !== 'verify') {
      throw new Error(`Envelope ${envelope.id} is em modo ${envelope.mode}; use preview/approval before do apply.`);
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
      language: mapToSandboxLanguage(request.language),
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

  public async executeCode(input: {
    code: string;
    language: 'javascript' | 'python' | 'shell' | 'wasm';
    preferredLevel?: 'auto' | 'local-jail' | 'wasm' | 'container' | 'microvm';
    timeoutMs?: number;
    env?: Record<string, string>;
    allowTrustedLocalJail?: boolean;
    wasmModule?: string;
    wasmExport?: string | null;
    wasmArgs?: number[];
  }): Promise<{
    stdout: string;
    stderr: string;
    exitCode: number | null;
    durationMs: number;
    executionTimeMs: number;
    securityLevel: string;
    runtime: string;
  }> {
    const result = await this.securityEngine.executeSecurely(
      {
        code: input.code,
        language: input.language,
        timeoutMs: input.timeoutMs,
        env: input.env,
        allowTrustedLocalJail: input.allowTrustedLocalJail,
        wasmModule: input.wasmModule,
        wasmExport: input.wasmExport,
        wasmArgs: input.wasmArgs,
      },
      input.preferredLevel || 'auto'
    );
    return {
      ...result,
      durationMs: result.executionTimeMs,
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

function mapToSandboxLanguage(
  lang: 'javascript' | 'typescript' | 'python' | 'bash' | 'wasm',
): 'javascript' | 'python' | 'shell' | 'wasm' {
  if (lang === 'typescript' || lang === 'bash') {
    return 'shell';
  }
  return lang as 'javascript' | 'python' | 'shell' | 'wasm';
}