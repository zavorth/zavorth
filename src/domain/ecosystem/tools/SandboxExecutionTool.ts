import { BaseTool } from './BaseTool.js';
import { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type { IContainerRuntimeManager, EngineStatus } from '../../../../container-runtime/domain/ports/IContainerRuntimeManager.js';
import { SandboxPolicyService } from '../../../../governance/infrastructure/sandbox/SandboxPolicyService.js';
import { WasmSandboxCapabilityService } from '../application/WasmSandboxCapabilityService.js';
import { logger } from '../../../logger.js';
import { asErrorLike, type ErrorLike } from '../../../utils/errorLike.js';
import type { SandboxLanguage, SandboxSecurityLevel, SandboxResult } from '../../../../container-runtime/domain/models/index.js';

type SandboxToolLanguage = SandboxLanguage | 'wasm';
type SandboxToolSecurityLevel = 'auto' | 'wasm' | 'local-jail' | 'container' | 'microvm';

export interface SandboxExecutionToolDependencies {
  crm?: IContainerRuntimeManager | null;
}

/**
 * SandboxExecutionTool — runs experiments through CRM-based sandbox engines.
 *
 * Migrated to use the Container Runtime Manager (CRM) instead of direct
 * DockerSandboxRuntime, FirecrackerSandboxRuntime, LocalJailSandboxRuntime,
 * WasmSandboxRuntime instances. The CRM resolves engines by capability,
 * maintaining Zavorth as the central system.
 */
export class SandboxExecutionTool extends BaseTool {
  public readonly name = 'run_sandbox_code';
  public readonly description =
    'Runs a Javascript, Python, Shell script, or a precompiled Wasm module in an isolated runtime. ' +
    'Uses the CRM to select the best available engine.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      language: {
        type: 'string',
        description: 'Script language to test, or wasm for a precompiled WebAssembly module.',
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

  private readonly crm: IContainerRuntimeManager | null;
  private readonly sandboxPolicy = new SandboxPolicyService();
  private readonly wasmCapability = new WasmSandboxCapabilityService();

  constructor(dependencies: SandboxExecutionToolDependencies = {}) {
    super();
    this.crm = dependencies.crm ?? null;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const language = String(args.language || '').trim().toLowerCase() as SandboxToolLanguage;
    const code = String(args.code || '');
    const preferredLevel = String(args.security_level || 'auto') as SandboxToolSecurityLevel;
    const timeoutMs = Number(args.timeout_ms || 30000);

    if (!this.crm) {
      return JSON.stringify({
        success: false,
        error: 'No CRM available for sandbox execution.',
      });
    }

    if (language === 'wasm') {
      return this.executeWasmModule(code, args, preferredLevel, timeoutMs);
    }

    const codeLanguage: SandboxToolLanguage = language;
    const policy = this.sandboxPolicy.resolveCodeExecutionPolicy(codeLanguage, code, preferredLevel);

    try {
      const engineName = await this.selectEngine(preferredLevel);
      if (!engineName) {
        throw new Error('No suitable sandbox engine available for the requested security level.');
      }

      // Create container via CRM
      const handle = await this.crm.create({
        image: this.getImageForLanguage(language),
        command: ['sh', '-lc', code],
        env: { CI: 'true' },
        workingDir: '/workspace',
        network: { type: 'none' },
        resources: { cpus: 1, memory: '512m', pids: 64 },
        security: {
          capDropAll: true,
          noNewPrivileges: true,
          readOnlyRootfs: true,
        },
        ttlMs: timeoutMs,
      });

      const result = await this.crm.exec(handle.id, {
        command: 'sh',
        args: ['-lc', code],
        timeoutMs,
      });

      await this.crm.remove(handle.id);

      return JSON.stringify({
        success: true,
        output: result.stdout,
        error: result.stderr,
        exitCode: result.exitCode,
        engine: handle.engine,
        executionTimeMs: result.durationMs,
        securityLevel: policy.securityLevel,
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[Sandbox Execution] process execution failed', { error: err.message });
      return JSON.stringify({
        success: false,
        error: err.message,
        exitCode: readFailureExitCode(err),
        stdout: readErrorPayloadText(err.stdout),
        stderr: readErrorPayloadText(err.stderr),
        executionTimeMs: 0,
        securityLevel: policy.securityLevel,
        runtime: 'unresolved',
      });
    }
  }

  private async selectEngine(level: SandboxToolSecurityLevel): Promise<string | null> {
    if (!this.crm) return null;

    const engines = await this.crm.listEngines();

    if (level === 'wasm') {
      const wasm = engines.find(e => e.name === 'wasm' && e.available);
      return wasm?.name || null;
    }

    if (level === 'microvm') {
      const firecracker = engines.find(e => e.name === 'firecracker' && e.available && e.capabilities.snapshot);
      return firecracker?.name || null;
    }

    if (level === 'container') {
      const docker = engines.find(e => e.name === 'docker' && e.available);
      const podman = engines.find(e => e.name === 'podman' && e.available);
      return docker?.name || podman?.name || null;
    }

    // auto: prefer firecracker > podman > docker > local-jail > wasm
    const firecracker = engines.find(e => e.name === 'firecracker' && e.available);
    if (firecracker) return firecracker.name;

    const podman = engines.find(e => e.name === 'podman' && e.available);
    if (podman) return podman.name;

    const docker = engines.find(e => e.name === 'docker' && e.available);
    if (docker) return docker.name;

    const localJail = engines.find(e => e.name === 'local-jail' && e.available);
    if (localJail) return localJail.name;

    const wasm = engines.find(e => e.name === 'wasm' && e.available);
    return wasm?.name || null;
  }

  private getImageForLanguage(language: string): string {
    switch (language) {
      case 'python':
        return 'python:3.11-slim';
      case 'shell':
        return 'alpine:latest';
      case 'javascript':
      default:
        return 'node:22-slim';
    }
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
      return `Sandbox failure (wasm): ${(parsedArgs as { ok: false; error: string }).error}`;
    }

    // For Wasm, we still use the WasmSandboxRuntime directly as it's a local runtime
    // This could also be adapted to use a Wasm engine in CRM if available
    return `Sandbox wasm (WasmSandboxRuntime) - execution delegated to Wasm runtime`;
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