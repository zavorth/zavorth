import crypto from 'crypto';
import type { ISandboxRuntime, SandboxRequest, SandboxResult, SandboxSecurityLevel } from './ISandboxRuntime.js';
import { DockerSandboxRuntime } from './DockerSandboxRuntime.js';
import { FirecrackerSandboxRuntime } from './FirecrackerSandboxRuntime.js';
import { LocalJailSandboxRuntime } from './LocalJailSandboxRuntime.js';
import { WasmSandboxRuntime } from './WasmSandboxRuntime.js';
import { SandboxPolicyService } from './SandboxPolicyService.js';
import { SandboxUnavailableException } from './SandboxExceptions.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

export class SecurityOrchestratorEngine {
  private readonly policyService: SandboxPolicyService;
  private readonly dockerRuntime: DockerSandboxRuntime;
  private readonly firecrackerRuntime: FirecrackerSandboxRuntime;
  private readonly localJailRuntime: LocalJailSandboxRuntime;
  private readonly wasmRuntime: WasmSandboxRuntime;

  private readonly getDockerRuntime?: () => DockerSandboxRuntime;
  private readonly getFirecrackerRuntime?: () => FirecrackerSandboxRuntime;
  private readonly getLocalJailRuntime?: () => LocalJailSandboxRuntime;
  private readonly getWasmRuntime?: () => WasmSandboxRuntime;

  constructor(options?: {
    getDockerRuntime?: () => DockerSandboxRuntime;
    getFirecrackerRuntime?: () => FirecrackerSandboxRuntime;
    getLocalJailRuntime?: () => LocalJailSandboxRuntime;
    getWasmRuntime?: () => WasmSandboxRuntime;
  }) {
    this.policyService = new SandboxPolicyService();
    this.dockerRuntime = new DockerSandboxRuntime();
    this.firecrackerRuntime = new FirecrackerSandboxRuntime();
    this.localJailRuntime = new LocalJailSandboxRuntime();
    this.wasmRuntime = new WasmSandboxRuntime();
    this.getDockerRuntime = options?.getDockerRuntime;
    this.getFirecrackerRuntime = options?.getFirecrackerRuntime;
    this.getLocalJailRuntime = options?.getLocalJailRuntime;
    this.getWasmRuntime = options?.getWasmRuntime;
  }

  /**
   * Generates a SHA-256 hash of the code to prevent TOCTOU (Time-of-check to time-of-use) attacks.
   */
  public calculateCodeHash(code: string): string {
    return crypto.createHash('sha256').update(code).digest('hex');
  }

  /**
   * Executes code dynamically and securely selecting the best available runtime.
   */
  public async executeSecurely(
    request: SandboxRequest,
    preferredLevel: 'auto' | 'local-jail' | 'wasm' | 'container' | 'microvm' = 'auto',
    options: { allowTrustedLocalJail?: boolean } = {},
  ): Promise<SandboxResult> {
    const initialHash = this.calculateCodeHash(request.code);

    // 1. Resolve security policy using our SandboxPolicyService rules
    const policy = this.policyService.resolveCodeExecutionPolicy(
      request.language,
      request.code,
      preferredLevel,
      options,
    );
    logger.info(`[SecurityOrchestrator] Resolved policy: level=${policy.securityLevel}, reason="${policy.reason}"`);

    // 2. Perform TOCTOU check immediately before execution
    const preExecHash = this.calculateCodeHash(request.code);
    if (initialHash !== preExecHash) {
      throw new Error('TOCTOU integrity violation: Code modified between check and execution.');
    }

    const requestedLevel = policy.securityLevel;
    const levelsToTry: SandboxSecurityLevel[] = [requestedLevel];

    // The only governed downgrade is microvm -> container, and only when the
    // policy explicitly carries operator authorization. Never downgrade to
    // local-jail or wasm: those are not equivalent isolation boundaries.
    if (requestedLevel === 'microvm' && policy.allowFallback === true) {
      levelsToTry.push('container');
    }

    const attemptedLevels: string[] = [];
    let lastErrorMessage: string | null = null;

    for (const level of levelsToTry) {
      const runtime = this.getRuntimeForLevel(level);
      attemptedLevels.push(level);

      try {
        const isAvailable = runtime.isAvailable ? await runtime.isAvailable() : true;
        if (!isAvailable) {
          logger.warn(`[SecurityOrchestrator] Required runtime for level ${level} is unavailable.`);
          continue;
        }

        if (level === 'wasm' || level === 'local-jail') {
          logger.warn(`[SecurityOrchestrator] Running script with level: ${level} (shares process memory space). Spectre-like side-channel attacks are not isolated at process boundary. Consider using Docker or Firecracker for sensitive workloads.`);
        }

        logger.info(`[SecurityOrchestrator] Executing script with level: ${level}`);
        const result = await runtime.execute(request);
        return {
          ...result,
          securityLevel: level,
          runtime: runtime.constructor.name,
        };
      } catch (error: unknown) {
        const err = asErrorLike(error);
        lastErrorMessage = err.message;
        logger.error(`[SecurityOrchestrator] Required runtime level ${level} failed: ${err.message}`);
        // Do not continue to a weaker boundary after a failed execution.
        // A microvm -> container downgrade above is the only authorized retry.
      }
    }

    throw new SandboxUnavailableException({
      requestedLevel,
      attemptedLevels,
      detail: lastErrorMessage
        ? `Required sandbox isolation '${requestedLevel}' failed: ${lastErrorMessage}`
        : `Required sandbox isolation '${requestedLevel}' is unavailable.`,
    });
  }

  private getRuntimeForLevel(level: SandboxSecurityLevel): ISandboxRuntime {
    switch (level) {
      case 'microvm':
        return this.getFirecrackerRuntime ? this.getFirecrackerRuntime() : this.firecrackerRuntime;
      case 'container':
        return this.getDockerRuntime ? this.getDockerRuntime() : this.dockerRuntime;
      case 'wasm':
        return this.getWasmRuntime ? this.getWasmRuntime() : this.wasmRuntime;
      case 'local-jail':
      default:
        return this.getLocalJailRuntime ? this.getLocalJailRuntime() : this.localJailRuntime;
    }
  }
}
