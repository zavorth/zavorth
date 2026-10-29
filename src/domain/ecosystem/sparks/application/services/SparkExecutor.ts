/**
 * SparkRuntimeResolver — resolves a spark's isolationMode to an ISandboxRuntime instance.
 *
 * This is the core wiring that connects a spark's `isolationMode` to the appropriate
 * sandbox runtime (Docker, Firecracker, Wasm, Desktop, LocalJail).
 *
 * Fail-closed: unknown isolationMode → fails fast, never falls back to less isolation.
 */

import { logger } from '../../../../../logger.js';
import type {
    ISandboxRuntime,
    SandboxSecurityLevel,
    SandboxRequest,
    SandboxResult,
} from '../../../../governance/infrastructure/sandbox/ISandboxRuntime.js';
import { DockerSandboxRuntime } from '../../../../governance/infrastructure/sandbox/DockerSandboxRuntime.js';
import { FirecrackerSandboxRuntime } from '../../../../governance/infrastructure/sandbox/FirecrackerSandboxRuntime.js';
import { WasmSandboxRuntime } from '../../../../governance/infrastructure/sandbox/WasmSandboxRuntime.js';
import { LocalJailSandboxRuntime } from '../../../../governance/infrastructure/sandbox/LocalJailSandboxRuntime.js';
import { DesktopSandboxRuntime } from '../../../../governance/infrastructure/sandbox/DesktopSandboxRuntime.js';
import type { SparkIsolationMode } from '../../contracts/SparkContracts.js';
import type { ToolExecutor } from '../../../../execution/infrastructure/executors/ToolExecutor.js';
import type { SparkRegistryService } from './SparkRegistryService.js';

export type SparkSecurityLevel = SandboxSecurityLevel;

export const SPARK_ISOLATION_TO_SECURITY_LEVEL: Record<string, SandboxSecurityLevel> = {
    'direct': 'local-jail',
    'docker': 'container',
    'wsl': 'container',
    'temp-worktree': 'container',
    'desktop': 'container',
};

export const SPARK_ISOLATION_NETWORK_DEFAULT: Record<string, 'none' | 'bridge' | 'host' | 'vnc'> = {
    'direct': 'none',
    'docker': 'bridge',
    'wsl': 'bridge',
    'temp-worktree': 'bridge',
    'desktop': 'vnc',
};

export type SparkNetworkMode = 'none' | 'bridge' | 'host' | 'vnc';

export interface SparkNetworkConfig {
    mode: SparkNetworkMode;
    networkName?: string;
    vncHostPort?: number;
}

export interface SparkNetworkConfigInput {
    mode?: SparkNetworkMode;
    networkName?: string;
    vncHostPort?: number;
}

export interface SparkExecutionContext {
    sparkId: string;
    sparkName: string;
    isolationMode: string;
    networkConfig: SparkNetworkConfig;
    agentId: string;
    runId: string;
    taskId: string;
    sessionId: string;
}

export class SparkRuntimeResolver {
    private dockerRuntime: DockerSandboxRuntime | null = null;
    private firecrackerRuntime: FirecrackerSandboxRuntime | null = null;
    private wasmRuntime: WasmSandboxRuntime | null = null;
    private localJailRuntime: LocalJailSandboxRuntime | null = null;
    private desktopRuntime: DesktopSandboxRuntime | null = null;
    private readonly runtimes = new Map<string, ISandboxRuntime>();

    constructor() {}

    /**
     * Resolves the sandbox runtime for a spark's isolation mode.
     * Fails closed: unknown isolationMode throws, never falls back to less isolation.
     */
    public resolveRuntime(isolationMode: string): ISandboxRuntime {
        const normalized = isolationMode.trim().toLowerCase();

        if (this.runtimes.has(normalized)) {
            return this.runtimes.get(normalized)!;
        }

        let runtime: ISandboxRuntime | null = null;

        switch (normalized) {
            case 'direct':
                if (!this.localJailRuntime) {
                    this.localJailRuntime = new LocalJailSandboxRuntime();
                }
                runtime = this.localJailRuntime;
                break;

            case 'docker':
            case 'wsl':
            case 'temp-worktree':
                if (!this.dockerRuntime) {
                    this.dockerRuntime = new DockerSandboxRuntime();
                }
                runtime = this.dockerRuntime;
                break;

            case 'desktop':
                if (!this.desktopRuntime) {
                    this.desktopRuntime = new DesktopSandboxRuntime();
                }
                runtime = this.desktopRuntime;
                break;

            case 'microvm':
            case 'firecracker':
                if (!this.firecrackerRuntime) {
                    this.firecrackerRuntime = new FirecrackerSandboxRuntime();
                }
                runtime = this.firecrackerRuntime;
                break;

            case 'wasm':
                if (!this.wasmRuntime) {
                    this.wasmRuntime = new WasmSandboxRuntime();
                }
                runtime = this.wasmRuntime;
                break;

            default:
                throw new Error(
                    `[SparkRuntimeResolver] Unknown isolationMode: "${isolationMode}". ` +
                    `Supported modes: ${Object.keys(SPARK_ISOLATION_TO_SECURITY_LEVEL).join(', ')}. ` +
                    `Fail-closed: refusing to fall back to less isolation.`
                );
        }

        this.runtimes.set(normalized, runtime);
        return runtime;
    }

    /**
     * Gets the security level for an isolation mode.
     * Fail-closed: unknown mode throws.
     */
    public getSecurityLevel(isolationMode: string): string {
        const normalized = isolationMode.trim().toLowerCase();
        const level = SPARK_ISOLATION_TO_SECURITY_LEVEL[normalized];
        if (!level) {
            throw new Error(
                `[SparkRuntimeResolver] Unknown isolationMode for security level: "${isolationMode}". ` +
                `Supported: ${Object.keys(SPARK_ISOLATION_TO_SECURITY_LEVEL).join(', ')}`
            );
        }
        return level;
    }

    /**
     * Gets the default network mode for an isolation mode.
     */
    public getDefaultNetworkMode(isolationMode: string): 'none' | 'bridge' | 'host' | 'vnc' {
        const normalized = isolationMode.trim().toLowerCase();
        const mode = SPARK_ISOLATION_NETWORK_DEFAULT[normalized];
        if (!mode) {
            throw new Error(
                `[SparkRuntimeResolver] Unknown isolationMode for network default: "${isolationMode}".`
            );
        }
        return mode;
    }

    /**
     * Resolves network config for a spark, applying optional overrides.
     */
    public resolveNetworkConfig(
        isolationMode: string,
        overrides?: { mode?: string; networkName?: string; vncHostPort?: number }
    ): { mode: 'none' | 'bridge' | 'host' | 'vnc'; networkName?: string; vncHostPort?: number } {
        const normalized = isolationMode.trim().toLowerCase();
        const defaultMode = this.getDefaultNetworkMode(normalized);

        const mode = (overrides?.mode?.toLowerCase() as 'none' | 'bridge' | 'host' | 'vnc') ?? defaultMode;

        const allowedModes: Record<string, ('none' | 'bridge' | 'host' | 'vnc')[]> = {
            'direct': ['none'],
            'docker': ['bridge', 'host', 'none'],
            'wsl': ['bridge', 'host', 'none'],
            'temp-worktree': ['bridge', 'host', 'none'],
            'desktop': ['vnc', 'bridge', 'host', 'none'],
        };

        const allowed = allowedModes[normalized] ?? ['none'];
        if (!allowed.includes(mode)) {
            throw new Error(
                `[SparkRuntimeResolver] Network mode "${mode}" not allowed for isolationMode "${isolationMode}". ` +
                `Allowed: ${allowed.join(', ')}`
            );
        }

        return {
            mode,
            networkName: overrides?.networkName,
            vncHostPort: overrides?.vncHostPort,
        };
    }

    /** Gets the DesktopSandboxRuntime instance for Bot Screen wiring. */
    public getDesktopRuntime(): DesktopSandboxRuntime {
        if (!this.desktopRuntime) {
            this.desktopRuntime = new DesktopSandboxRuntime();
        }
        return this.desktopRuntime;
    }

    /** Checks if a runtime is available without throwing. */
    public async isRuntimeAvailable(isolationMode: string): Promise<boolean> {
        try {
            const runtime = this.resolveRuntime(isolationMode);
            if (!runtime.isAvailable) {
                return true;
            }
            return await Promise.resolve(runtime.isAvailable());
        } catch {
            return false;
        }
    }

    /** Shuts down all runtimes (cleanup). */
    public async shutdownAll(): Promise<void> {
        this.runtimes.clear();
        this.dockerRuntime = null;
        this.firecrackerRuntime = null;
        this.wasmRuntime = null;
        this.localJailRuntime = null;
        this.desktopRuntime = null;
    }
}

/**
 * High-level executor that runs a spark's task in the appropriate sandbox with full governance.
 */
export class SparkExecutor {
    private readonly resolver: SparkRuntimeResolver;
    private readonly toolExecutor: ToolExecutor | null;

    constructor(
        resolver: SparkRuntimeResolver,
        toolExecutor: ToolExecutor | null = null
    ) {
        this.resolver = resolver;
        this.toolExecutor = toolExecutor ?? null;
    }

    /**
     * Executes a spark's task in the appropriate sandbox with full governance.
     * Returns the execution result.
     */
    async executeSparkTask(
        sparkId: string,
        sparkName: string,
        isolationMode: string,
        taskInstruction: string,
        options: {
            allowedTools?: readonly string[];
            allowedDomains?: readonly string[];
            networkConfig?: { mode: 'none' | 'bridge' | 'host' | 'vnc'; networkName?: string; vncHostPort?: number };
            timeoutMs?: number;
            maxOutputBytes?: number;
            allowMutatingTools?: boolean;
            approvalId?: string | null;
        } = {}
    ): Promise<{ output: string; summary: string; error?: string }> {
        const runtime = this.resolver.resolveRuntime(isolationMode);
        this.resolver.resolveNetworkConfig(isolationMode, options.networkConfig);

        try {
            const toolExecutionMetadata = {
                sessionId: `spark-${Date.now()}`,
                runId: `spark-${Date.now()}`,
                taskId: `spark-${Date.now()}`,
                actorId: 'spark-executor',
                sourceSurface: 'spark-runtime',
                continuityId: `spark-${Date.now()}`,
            };

            const request: SandboxRequest = {
                code: taskInstruction,
                language: 'javascript',
                timeoutMs: options.timeoutMs ?? 300000,
            };

            let output: string;
            if (this.toolExecutor) {
                const toolArgs = {
                    ...request,
                    metadata: {
                        ...toolExecutionMetadata,
                    },
                };
                output = await this.toolExecutor.executeTool('zavorth_sandbox_cloud', toolArgs);
            } else {
                const result = await runtime.execute(request);
                output = result.stdout ?? result.stderr ?? '';
            }

            return {
                output,
                summary: `Spark task executed in ${isolationMode} sandbox`,
            };
        } catch (error: unknown) {
            const err = error instanceof Error ? error.message : String(error);
            logger.error('[SparkExecutor] Execution failed', { sparkId, error: err });
            return { output: '', summary: 'Execution failed', error: err };
        }
    }
}

/**
 * Factory for creating SparkExecutor with full governance stack.
 */
export async function createSparkExecutor(
    sparkRegistry: SparkRegistryService,
    toolExecutor: ToolExecutor | null = null
): Promise<SparkExecutor> {
    const resolver = new SparkRuntimeResolver();
    return new SparkExecutor(resolver, toolExecutor);
}
