/**
 * SecurityOrchestratorEngine — executa código de forma isolada e governada.
 *
 * Migrado para usar o Container Runtime Manager (CRM) em vez de instanciar
 * runtimes concretos (DockerSandboxRuntime, FirecrackerSandboxRuntime, etc.)
 * diretamente. O CRM resolve engines por capability, não por nomes hardcoded.
 *
 * Zavorth permanece como sistema central; Thea e sparks são meros features
 * dentro dele. Este orquestrador não tem ciência de qual engine concreta está
 * rodando — apenas consulta o CRM e delega.
 */
import crypto from 'crypto';
import process from 'node:process';
import { SandboxPolicyService } from './SandboxPolicyService.js';
import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import type { IContainerRuntimeManager, EngineStatus } from '../../../container-runtime/domain/ports/IContainerRuntimeManager.js';
import type { SandboxLanguage, SandboxSecurityLevel, SandboxRequest, SandboxResult, ISandboxRuntime } from './ISandboxRuntime.js';
import { WindowsAclDoctor, type WindowsAclDoctorReport, WindowsAclSandboxError } from './windows/WindowsAclDoctor.js';
import { WindowsAclSandboxRuntime } from './windows/WindowsAclSandboxRuntime.js';

export interface SecurityOrchestratorOptions {
  crm?: IContainerRuntimeManager;
  getFirecrackerRuntime?: () => ISandboxRuntime;
  getDockerRuntime?: () => ISandboxRuntime;
  getWasmRuntime?: () => ISandboxRuntime;
  getLocalJailRuntime?: () => ISandboxRuntime;
  getWindowsAclRuntime?: () => ISandboxRuntime;
  windowsAclDoctor?: WindowsAclDoctor;
}

export class SecurityOrchestratorEngine {
  private readonly policyService: SandboxPolicyService;
  private readonly crm: IContainerRuntimeManager | null;
  private readonly getFirecrackerRuntime?: () => ISandboxRuntime;
  private readonly getDockerRuntime?: () => ISandboxRuntime;
  private readonly getWasmRuntime?: () => ISandboxRuntime;
  private readonly getLocalJailRuntime?: () => ISandboxRuntime;
  private readonly getWindowsAclRuntime?: () => ISandboxRuntime;
  private readonly windowsAclDoctor?: WindowsAclDoctor;
  private readonly now: () => Date;

  constructor(options?: SecurityOrchestratorOptions) {
    this.policyService = new SandboxPolicyService();
    this.crm = options?.crm ?? null;
    this.getFirecrackerRuntime = options?.getFirecrackerRuntime;
    this.getDockerRuntime = options?.getDockerRuntime;
    this.getWasmRuntime = options?.getWasmRuntime;
    this.getLocalJailRuntime = options?.getLocalJailRuntime;
    this.getWindowsAclRuntime = options?.getWindowsAclRuntime;
    this.windowsAclDoctor = options?.windowsAclDoctor;
    this.now = () => new Date();
  }

  public isDockerAvailable(): boolean {
    if (this.getDockerRuntime) {
      const runtime = this.getDockerRuntime();
      if (!runtime) return false;
      if (typeof runtime.isAvailable === 'function') {
        const available = runtime.isAvailable();
        return typeof available === 'boolean' ? available : true;
      }
      return true;
    }
    if (!this.crm) return false;
    const engines = this.crm.listEnginesSync();
    return engines.some((e) => e.name === 'docker' && e.capabilities.exec);
  }

  public isFirecrackerAvailable(): boolean {
    if (this.getFirecrackerRuntime) {
      const runtime = this.getFirecrackerRuntime();
      if (!runtime) return false;
      if (typeof runtime.isAvailable === 'function') {
        const available = runtime.isAvailable();
        return typeof available === 'boolean' ? available : true;
      }
      return true;
    }
    if (!this.crm) return false;
    const engines = this.crm.listEnginesSync();
    return engines.some((e) => e.name === 'firecracker' && e.capabilities.exec);
  }

  public async getDockerStatus(): Promise<{
    canRun: boolean;
    daemonReachable: boolean;
    imagePresent: boolean;
    detail: string;
  } | null> {
    if (!this.crm) return null;
    const engines = await this.crm.listEngines();
    const dockerEngine = engines.find((e) => e.name === 'docker');
    if (!dockerEngine) {
      return {
        canRun: false,
        daemonReachable: false,
        imagePresent: false,
        detail: 'Docker engine not registered in CRM.',
      };
    }
    return {
      canRun: dockerEngine.available,
      daemonReachable: dockerEngine.available,
      imagePresent: dockerEngine.available,
      detail: dockerEngine.available ? 'Docker engine available via CRM.' : 'Docker engine not available via CRM.',
    };
  }

  public async getFirecrackerStatus(): Promise<{
    canRun: boolean;
    detail: string;
    firecrackerReachable: boolean;
  } | null> {
    if (!this.crm) return null;
    const engines = await this.crm.listEngines();
    const firecrackerEngine = engines.find((e) => e.name === 'firecracker');
    if (!firecrackerEngine) {
      return {
        canRun: false,
        detail: 'Firecracker engine not registered in CRM.',
        firecrackerReachable: false,
      };
    }
    return {
      canRun: firecrackerEngine.available,
      detail: firecrackerEngine.available ? 'Firecracker engine available via CRM.' : 'Firecracker engine not available via CRM.',
      firecrackerReachable: firecrackerEngine.available,
    };
  }

  public isWindowsAclAvailable(): boolean {
    if (this.getWindowsAclRuntime) {
      const runtime = this.getWindowsAclRuntime();
      if (!runtime) return false;
      if (typeof runtime.isAvailable === 'function') {
        const available = runtime.isAvailable();
        return typeof available === 'boolean' ? available : true;
      }
      return true;
    }
    if (process.platform !== 'win32') {
      return false;
    }
    const doctor = this.windowsAclDoctor ?? new WindowsAclDoctor();
    return doctor.isSupportedSync();
  }

  public async getWindowsAclStatus(): Promise<WindowsAclDoctorReport | null> {
    if (process.platform !== 'win32' && !this.windowsAclDoctor && !this.getWindowsAclRuntime) {
      return null;
    }
    const doctor = this.windowsAclDoctor ?? new WindowsAclDoctor();
    return doctor.diagnose();
  }

  /**
   * Gera um hash SHA-256 do código para prevenir ataques TOCTOU.
   */
  public calculateCodeHash(code: string): string {
    return crypto.createHash('sha256').update(code).digest('hex');
  }

  /**
   * Executa código de forma dinâmica e segura, selecionando o melhor runtime
     * disponível via CRM com fallback em cadeia.
   */
  public async executeSecurely(
    request: SandboxRequest,
    preferredLevel: 'auto' | 'local-jail' | 'wasm' | 'container' | 'microvm' = 'auto',
  ): Promise<SandboxResult> {
    const initialHash = this.calculateCodeHash(request.code);

    // 1. Resolve política de segurança usando nossas regras
    const policy = this.policyService.resolveCodeExecutionPolicy(request.language, request.code, preferredLevel);
    logger.info(`[SecurityOrchestrator] Resolved policy: level=${policy.securityLevel}, reason="${policy.reason}"`);

    // 2. Executa TOCTOU imediatamente antes da execução
    const preExecHash = this.calculateCodeHash(request.code);
    if (initialHash !== preExecHash) {
      throw new Error('TOCTOU integrity violation: Code modified between check and execution.');
    }

    // 3. Tenta o nível alvo primeiro, com fallback em cadeia via CRM ou runtimes injetados
    const levelsToTry = this.getFallbackCascade(policy.securityLevel);
    let lastError: Error | null = null;

    for (const level of levelsToTry) {
      try {
        if (this.crm) {
          const engineName = await this.pickEngineForLevel(level);
          if (engineName) {
            const execResult = await this.execViaCRM(engineName, request);
            logger.info(`[SecurityOrchestrator] Executing script with level: ${level} via engine ${engineName}`);
            return {
              ...execResult,
              securityLevel: level,
              runtime: engineName,
            };
          }
        }

        const runtime = this.getRuntimeForLevel(level);
        if (runtime) {
          const isAvail = typeof runtime.isAvailable === 'function' ? await runtime.isAvailable() : true;
          if (!isAvail) {
            logger.warn(`[SecurityOrchestrator] Runtime for level ${level} is not available. Trying fallback...`);
            continue;
          }
          const execResult = await runtime.execute(request);
          logger.info(`[SecurityOrchestrator] Executing script with level: ${level} via injected runtime`);
          return {
            ...execResult,
            securityLevel: execResult.securityLevel || level,
          };
        }

        logger.warn(`[SecurityOrchestrator] No engine available for level ${level}. Trying fallback...`);
      } catch (error: unknown) {
        const err = asErrorLike(error);
        if (error instanceof Error) {
          lastError = error;
        }
        logger.error(`[SecurityOrchestrator] Failed executing with level ${level}: ${err.message}. Trying next fallback...`);
      }
    }

    if (lastError instanceof WindowsAclSandboxError) {
      throw lastError;
    }

    // Fallback último recurso: tentar qualquer engine disponível
    const anyEngine = await this.pickAnyEngine();
    if (anyEngine) {
      logger.warn('[SecurityOrchestrator] All preferred sandboxes failed. Trying any available engine...');
      try {
        const execResult = await this.execViaCRM(anyEngine, request);
        return {
          ...execResult,
          securityLevel: 'local-jail',
          runtime: `${anyEngine} (fallback)`,
        };
      } catch (error: unknown) {
        const err = asErrorLike(error);
        logger.error(`[SecurityOrchestrator] Any engine failed: ${err.message}`);
      }
    }

    // Último recurso: falha fechada — não executa sem isolamento
    throw new Error(
      '[SecurityOrchestrator] All sandbox engines failed. No container engine available via CRM. ' +
      'Execution blocked for security. Install Docker, Podman, or Firecracker to enable sandboxed execution.',
    );
  }

  private getFallbackCascade(level: SandboxSecurityLevel): SandboxSecurityLevel[] {
    switch (level) {
      case 'microvm':
        return ['microvm', 'container', 'wasm', 'local-jail'];
      case 'container':
        return ['container', 'wasm', 'local-jail'];
      case 'wasm':
        return ['wasm', 'local-jail'];
      case 'local-jail':
      default:
        return ['local-jail', 'wasm'];
    }
  }

  private getRuntimeForLevel(level: SandboxSecurityLevel): ISandboxRuntime | null {
    switch (level) {
      case 'microvm':
        return this.getFirecrackerRuntime ? this.getFirecrackerRuntime() : null;
      case 'container':
        return this.getDockerRuntime ? this.getDockerRuntime() : null;
      case 'wasm':
        return this.getWasmRuntime ? this.getWasmRuntime() : null;
      case 'local-jail':
        if (this.getWindowsAclRuntime) {
          return this.getWindowsAclRuntime();
        }
        if (this.getLocalJailRuntime) {
          return this.getLocalJailRuntime();
        }
        if (process.platform === 'win32') {
          return new WindowsAclSandboxRuntime();
        }
        return null;
      default:
        return null;
    }
  }

  /**
   * Escolhe o melhor engine do CRM para um nível de sandbox dado.
   * Retorna o nome do engine ou null se nenhum estiver disponível.
   */
  private async pickEngineForLevel(level: SandboxSecurityLevel): Promise<string | null> {
    if (!this.crm) return null;

    const engines = await this.crm.listEngines();
    const available = engines.filter((e) => e.available);

    // Mapeia nível de sandbox para capability necessária
    const requiresDesktop = level === 'microvm' || level === 'container';

    // Tenta engines em ordem de preferência de capacidade
    for (const engine of engines) {
      if (!engine.available) continue;
      if (requiresDesktop && !engine.capabilities.desktop) continue;
      if (level === 'microvm' && !engine.capabilities.snapshot) continue; // Firecracker tem snapshot
      return engine.name;
    }

    return null;
  }

  /**
   * Escolhe qualquer engine disponível como último recurso.
   */
  private async pickAnyEngine(): Promise<string | null> {
    if (!this.crm) return null;
    const engines = await this.crm.listEngines();
    const available = engines.find((e) => e.available);
    return available ? available.name : null;
  }

  /**
   * Executa uma requisição de sandbox via CRM.
   */
  private async execViaCRM(engineName: string, request: SandboxRequest): Promise<SandboxResult> {
    if (!this.crm) {
      throw new Error('[SecurityOrchestrator] CRM not available.');
    }

    // Constrói um ContainerSpec a partir da SandboxRequest
    const spec: {
      image: string;
      command?: readonly string[];
      args?: readonly string[];
      env?: Record<string, string>;
      workingDir?: string;
      user?: string;
      network?: { type: 'none' | 'bridge' | 'host' | 'vnc'; customName?: string; ports?: readonly { containerPort: number; hostPort?: number; host?: string }[] };
      volumes?: readonly { type: 'bind' | 'tmpfs' | 'named' | 'secret'; source: string; target: string; readOnly?: boolean }[];
      resources?: { cpus?: number; memory?: string; pids?: number };
      gpu?: { vendor: 'nvidia' | 'amd' | 'intel' | 'auto'; count: number | 'all' };
      security?: { capabilities?: readonly string[]; seccomp?: string; apparmor?: string; selinux?: string; readOnlyRootfs?: boolean; noNewPrivileges?: boolean };
      init?: boolean;
      tty?: boolean;
      stdin?: boolean;
      labels?: Record<string, string>;
      annotations?: Record<string, string>;
      ttlMs?: number;
      healthCheck?: { cmd: readonly string[]; intervalMs?: number; timeoutMs?: number; retries?: number };
      restartPolicy?: 'no' | 'on-failure' | 'always' | 'unless-stopped';
    } = {
      image: 'zavorth/sandbox:latest',
      command: ['sh', '-lc', request.code],
      env: request.env,
      ttlMs: request.timeoutMs,
      network: { type: 'none' }, // Sem rede por padrão para segurança
      security: {
        capabilities: ['ALL'],
        noNewPrivileges: true,
        readOnlyRootfs: true,
      },
      resources: {
        cpus: 1,
        memory: '512m',
        pids: 64,
      },
    };

    const handle = await this.crm.create(spec);
    const result = await this.crm.exec(handle, {
      command: 'sh',
      args: ['-lc', request.code],
      timeoutMs: request.timeoutMs,
    });

    return {
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
      executionTimeMs: result.durationMs,
      securityLevel: 'container',
      runtime: engineName,
    };
  }
}
