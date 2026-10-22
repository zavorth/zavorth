
import { BaseTool } from './BaseTool.js';
import { ToolDefinition } from '../../../providers/ILlmProvider.js';
import { DockerSandboxRuntime } from '../../../domain/governance/infrastructure/sandbox/DockerSandboxRuntime.js';
import { FirecrackerSandboxRuntime } from '../../../domain/governance/infrastructure/sandbox/FirecrackerSandboxRuntime.js';
import type {
  SandboxLanguage,
  SandboxRequest,
  SandboxResult,
} from '../../../domain/governance/infrastructure/sandbox/ISandboxRuntime.js';
import { LocalJailSandboxRuntime } from '../../../domain/governance/infrastructure/sandbox/LocalJailSandboxRuntime.js';
import type { CodeSandboxPolicy } from '../../../domain/governance/infrastructure/sandbox/SandboxPolicyService.js';
import { SandboxPolicyService } from '../../../domain/governance/infrastructure/sandbox/SandboxPolicyService.js';
import { WasmSandboxRuntime } from '../../../domain/governance/infrastructure/sandbox/WasmSandboxRuntime.js';
import { WasmSandboxCapabilityService } from '../../../services/WasmSandboxCapabilityService.js';
import { logger } from '../../../logger.js';
import { asErrorLike, type ErrorLike } from '../../../utils/errorLike.js';

type SandboxToolLanguage = SandboxLanguage | 'wasm';
type SandboxToolSecurityLevel = 'auto' | 'wasm' | 'local-jail' | 'container' | 'microvm';

/** Narrow runtime ports so isolation decisions are testable without host-coupled drivers. */
export interface LocalJailRuntimePort {
  execute(request: SandboxRequest): Promise<SandboxResult>;
}

export interface ContainerRuntimePort {
  execute(request: SandboxRequest): Promise<SandboxResult>;
  getStatus(language: SandboxLanguage): { canRun: boolean; daemonReachable: boolean; detail: string };
}

export interface MicrovmRuntimePort {
  execute(request: SandboxRequest): Promise<SandboxResult>;
  isAvailable(): boolean;
}

export interface SandboxExecutionToolDependencies {
  localJail?: LocalJailRuntimePort;
  container?: ContainerRuntimePort;
  microvm?: MicrovmRuntimePort;
}

/**
 * Explicit execution failure payload. Extends the existing SandboxResult
 * contract minimally: success=false, a human/machine readable error message,
 * and a non-zero exit code (1 when the error carries none).
 */
export type SandboxExecutionFailure = SandboxResult & {
  success: false;
  error: string;
};

/**
 * SandboxExecutionTool — runs experiments through 4 isolation paths:
 *
 *   1. wasm         -> precompiled Wasm module in a restricted host runtime
 *   2. local-jail   -> ephemeral local process (fast, trusted code)
 *   3. container    -> Docker + gVisor (sensitive code, shell, network)
 *   4. microvm      -> Firecracker MicroVM for high-risk code and untrusted users
 */
export class SandboxExecutionTool extends BaseTool {
  public readonly name = 'run_sandbox_code';
  public readonly description =
    'Runs a Javascript, Python, Shell script, or a precompiled Wasm module in an isolated runtime. ' +
    'Uses Wasm for small controlled binary modules, local-jail for lightweight experiments, ' +
    'Docker+gVisor containers for sensitive scripts, and Firecracker MicroVM for high-risk code.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      language: {
        type: 'string',
        description: 'Script language to test, or wasm for a base64 precompiled WebAssembly module.',
        enum: ['javascript', 'python', 'shell', 'wasm'],
      },
      code: {
        type: 'string',
        description: 'Literal code to run in the sandbox, or the base64 Wasm module when language=wasm.',
      },
      security_level: {
        type: 'string',
        description:
          'Desired level: auto chooses by policy, wasm runs a restricted precompiled module, ' +
          'local-jail prioritizes a lightweight runtime, container requires Docker+gVisor, microvm requires Firecracker MicroVM.',
        enum: ['auto', 'wasm', 'local-jail', 'container', 'microvm'],
      },
      mold: {
        type: 'string',
        description:
          'P8/S8: a sandbox mold chosen through sandbox_select (e.g. "sandbox.docker"). When present, the '
          + 'selection is re-validated through the SelectionPlane/GrantKernel gates and the run executes '
          + 'on the chosen mold; a not-ready mold fails closed with the governed provisioning fix.',
      },
      export_name: {
        type: 'string',
        description: 'Wasm module export name to call when language=wasm.',
      },
      args_json: {
        type: 'string',
        description: 'JSON array with numeric arguments for the Wasm export, for example [2,3].',
      },
      timeout_ms: {
        type: 'string',
        description: 'Optional execution timeout in milliseconds.',
      },
    },
    required: ['language', 'code'],
  };

  private readonly localJail: LocalJailRuntimePort;
  private readonly wasmSandbox = new WasmSandboxRuntime();
  private readonly dockerSandbox: ContainerRuntimePort;
  private readonly firecrackerSandbox: MicrovmRuntimePort;
  private readonly sandboxPolicy = new SandboxPolicyService();
  private readonly wasmCapability = new WasmSandboxCapabilityService();

  constructor(dependencies: SandboxExecutionToolDependencies = {}) {
    super();
    this.localJail = dependencies.localJail ?? new LocalJailSandboxRuntime();
    this.dockerSandbox = dependencies.container ?? new DockerSandboxRuntime();
    this.firecrackerSandbox = dependencies.microvm ?? new FirecrackerSandboxRuntime();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const language = String(args.language || '').trim().toLowerCase() as SandboxToolLanguage;
    const code = String(args.code || '');
    let preferredLevel = String(args.security_level || 'auto') as SandboxToolSecurityLevel;
    const timeoutMs = Number(args.timeout_ms || 15_000);

    // P8/S8 — LLM-decide-o-sandbox: a mold chosen through sandbox_select
    // re-validates through the gates and overrides the security level; a
    // not-ready mold fails closed with the governed fix (S7 provisioning).
    const moldId = typeof args.mold === 'string' ? args.mold.trim() : '';
    if (moldId) {
      try {
        const { getSandboxMoldSelectionService } = await import('../selection/SandboxMoldSelectionService.js');
        const prepared = getSandboxMoldSelectionService().select({
          moldId,
          language: language === 'wasm' ? 'wasm' : (language as 'javascript' | 'python' | 'shell'),
          sessionTrustLevel: 'workspace_write',
        });
        if (!prepared.ready) {
          return JSON.stringify({
            ok: false,
            blocked: true,
            reason: `mold "${prepared.moldId}" is not ready: ${prepared.detail}`,
            governedFix: prepared.governedFix ?? null,
          });
        }
        preferredLevel = prepared.securityLevel as SandboxToolSecurityLevel;
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        return JSON.stringify({ ok: false, blocked: true, blockedBy: message });
      }
    }

    if (language === 'wasm') {
      return this.executeWasmModule(code, args, preferredLevel, timeoutMs);
    }

    const codeLanguage: SandboxLanguage = language;
    const policy = this.sandboxPolicy.resolveCodeExecutionPolicy(codeLanguage, code, preferredLevel);

    try {
      const runtime = this.resolveRuntime(policy, codeLanguage);
      const result = await runtime.execute({
        code,
        language: codeLanguage,
        timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 15_000,
      });
      return this.renderResult(result, policy.reason);
    } catch (error: unknown) {
      const failure = this.buildExecutionFailure(policy, error);
      logger.warn('[Sandbox Execution] process execution failed', failure);
      return JSON.stringify(failure);
    }
  }

  /**
   * Resolves the runtime for the policy's required security level.
   *
   * Security decision: a microvm requirement is only downgradable to a
   * container when the policy explicitly declares allowFallback=true
   * (operator opt-in). Default is fail-closed: the downgrade is blocked.
   * An authorized downgrade is audit-logged (warn) before proceeding.
   * A container requirement never downgrades to local-jail.
   */
  private resolveRuntime(
    policy: CodeSandboxPolicy,
    language: SandboxLanguage,
  ): LocalJailRuntimePort | ContainerRuntimePort | MicrovmRuntimePort {
    if (policy.securityLevel === 'wasm') {
      throw new Error(
        'Execution blocked: wasm level is only valid for precompiled WebAssembly modules with language=wasm.',
      );
    }

    if (policy.securityLevel === 'microvm') {
      return this.resolveMicrovmRuntime(policy, language);
    }

    if (policy.securityLevel === 'container') {
      return this.resolveContainerRuntime(language);
    }

    return this.localJail;
  }

  private resolveMicrovmRuntime(
    policy: CodeSandboxPolicy,
    language: SandboxLanguage,
  ): MicrovmRuntimePort | ContainerRuntimePort {
    if (this.firecrackerSandbox.isAvailable()) {
      return this.firecrackerSandbox;
    }

    if (policy.allowFallback === true && this.dockerSandbox.getStatus(language).canRun) {
      // Audit BEFORE proceeding: the operator authorized running this code
      // with degraded isolation, and the audit trail must show it.
      logger.warn('[Sandbox Execution] isolation downgrade authorized by sandbox policy', {
        policy: policy.reason,
        requiredDriver: 'microvm',
        usedDriver: 'container',
        reason: 'Firecracker MicroVM driver unavailable on this host',
      });
      return this.dockerSandbox;
    }

    throw new Error(
      policy.allowFallback === true
        ? 'Execution blocked: policy requires MicroVM (Firecracker) isolation with container fallback authorized, ' +
          'but Docker+gVisor is unavailable on this host as well. Governed fix: propose the container box through ' +
          'system_config (subsystem "sandbox", operation "provision") and install Firecracker for the MicroVM tier.'
        : 'Execution blocked: policy requires MicroVM (Firecracker) isolation and the container downgrade is blocked ' +
          'by default (allowFallback not declared). Install Firecracker, or authorize the fallback explicitly via ' +
          'ZAVORTH_ALLOW_SANDBOX_ISOLATION_FALLBACK. The container box itself can be provisioned at runtime through ' +
          'system_config (subsystem "sandbox").',
    );
  }

  private resolveContainerRuntime(language: SandboxLanguage): ContainerRuntimePort {
    const dockerStatus = this.dockerSandbox.getStatus(language);
    if (!dockerStatus.daemonReachable && !dockerStatus.canRun) {
      throw new Error(
        `Sandbox blocked: policy required a Docker container (gVisor), ` +
        `but the strong runtime is not ready on this host. Detail: ${dockerStatus.detail} ` +
        `Governed fix: ask the operator to approve provisioning via system_config ` +
        `(subsystem "sandbox", operation "provision", language "${language}") — the box is pulled, ` +
        `probed and receipted at runtime, no manual installation.`,
      );
    }
    return this.dockerSandbox;
  }

  private buildExecutionFailure(policy: CodeSandboxPolicy, error: unknown): SandboxExecutionFailure {
    const err = asErrorLike(error);
    return {
      success: false,
      error: err.message,
      exitCode: readFailureExitCode(err),
      stdout: readErrorPayloadText(err.stdout),
      stderr: readErrorPayloadText(err.stderr),
      executionTimeMs: 0,
      securityLevel: policy.securityLevel,
      runtime: 'unresolved',
    };
  }

  private renderResult(result: SandboxResult, policyReason: string): string {
    let out = `Sandbox ${result.securityLevel} (${result.runtime}) - exit code ${result.exitCode} - ${result.executionTimeMs}ms\n`;
    out += `Policy reason: ${policyReason}\n`;
    if (result.stdout) {
      out += `--- STDOUT ---\n${result.stdout}\n`;
    }
    if (result.stderr) {
      out += `--- STDERR ---\n${result.stderr}\n`;
    }
    return out;
  }

  private async executeWasmModule(
    moduleBase64: string,
    rawArgs: Record<string, unknown>,
    preferredLevel: SandboxToolSecurityLevel,
    timeoutMs: number,
  ): Promise<string> {
    if (preferredLevel === 'container' || preferredLevel === 'microvm' || preferredLevel === 'local-jail') {
      return 'Sandbox failure (wasm): precompiled Wasm modules only support auto/wasm levels on this path.';
    }

    const wasmStatus = this.wasmCapability.getStatus('wasm');
    if (!wasmStatus.canRun) {
      return `Sandbox failure (wasm): ${wasmStatus.detail}`;
    }

    const parsedArgs = this.parseWasmArgs(rawArgs.args_json);
    if (!parsedArgs.ok) {
      return `Sandbox failure (wasm): ${parsedArgs.error}`;
    }

    const result = await this.wasmSandbox.execute({
      moduleBase64,
      exportName: String(rawArgs.export_name || '').trim() || null,
      args: parsedArgs.value,
      timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 15_000,
    });

    let out = `Sandbox ${result.securityLevel} (${result.runtime}) - exit code ${result.exitCode} - ${result.executionTimeMs}ms\n`;
    out += 'Policy reason: precompiled Wasm module in a restricted runtime.\n';
    out += `Selected export: ${result.selectedExport || 'auto'}\n`;
    if (result.returnValue) {
      out += `Return value: ${result.returnValue}\n`;
    }
    if (result.stdout) {
      out += `--- STDOUT ---\n${result.stdout}\n`;
    }
    if (result.stderr) {
      out += `--- STDERR ---\n${result.stderr}\n`;
    }
    return out;
  }

  private parseWasmArgs(rawValue: unknown): { ok: true; value: number[] } | { ok: false; error: string } {
    const normalized = String(rawValue || '').trim();
    if (!normalized) {
      return { ok: true, value: [] };
    }

    try {
      const parsed = JSON.parse(normalized);
      if (!Array.isArray(parsed)) {
        return { ok: false, error: 'args_json must be a JSON array.' };
      }
      const numericArgs = parsed.map((entry) => Number(entry));
      if (numericArgs.some((entry) => !Number.isFinite(entry))) {
        return { ok: false, error: 'args_json accepts only finite numbers.' };
      }
      return { ok: true, value: numericArgs };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[Sandbox Execution] parsing failed', error);
      return { ok: false, error: `invalid args_json: ${err.message}` };
    }
  }
}

function readFailureExitCode(err: ErrorLike): number {
  const candidates = [err.status, err.exitCode];
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate !== 0) {
      return candidate;
    }
  }
  return 1;
}

function readErrorPayloadText(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (Buffer.isBuffer(value)) {
    return value.toString('utf8');
  }
  return '';
}
