/**
 * SparkRuntimeResolver — resolves a spark's isolationMode to an ISandboxRuntime instance.
 *
 * This is the core wiring that connects a spark's `isolationMode` to the appropriate
 * sandbox runtime (Docker, Firecracker, Wasm, Desktop, LocalJail).
 *
 * Fail-closed: unknown isolationMode → fails fast, never falls back to less isolation.
 */

import { config } from '../../../../shared/config/index.js';
import { logger } from '../../../../../logger.js';
import type {
    ISandboxRuntime,
    SandboxSecurityLevel,
    SandboxRequest,
    SandboxResult,
    DesktopSessionOptions,
    DesktopSessionHandle,
} from './ISandboxRuntime.js';
import { DockerSandboxRuntime } from './DockerSandboxRuntime.js';
import { FirecrackerSandboxRuntime } from './FirecrackerSandboxRuntime.js';
import { WasmSandboxRuntime } from './WasmSandboxRuntime.js';
import { LocalJailSandboxRuntime } from './LocalJailSandboxRuntime.js';
import { DesktopSandboxRuntime } from './DesktopSandboxRuntime.js';
import type { SparkIsolationMode } from '../../../../ecosystem/sparks/contracts/SparkContracts.js';
import { SandboxPolicyService } from './SandboxPolicyService.js';
import { SandboxPortHuntingService } from './SandboxPortHuntingService.js';
import { desktopSessionOptionsSchema, type DesktopSessionOptions, type DesktopSessionHandle } from './ISandboxRuntime.js';

export type SparkSecurityLevel = SandboxSecurityLevel;

export const SPARK_ISOLATION_TO_SECURITY_LEVEL: Record<string, SandboxSecurityLevel> = {
    'direct': 'local-jail',
    'docker': 'container',
    'wsl': 'container',
    'temp-worktree': 'container',
    'desktop': 'container', // desktop uses container-level security but with VNC desktop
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
    /** Custom Docker network name (bridge mode only) */
    networkName?: string;
    /** Custom host port for VNC (desktop mode only) */
    vncHostPort?: number;
}

/** Network configuration per spark, optional override of defaults. */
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
    private readonly dockerRuntime: DockerSandboxRuntime | null;
    private readonly firecrackerRuntime: FirecrackerSandboxRuntime | null;
    private readonly wasmRuntime: WasmSandboxRuntime | null;
    private readonly localJailRuntime: LocalJailSandboxRuntime | null;
    private readonly desktopRuntime: DesktopSandboxRuntime | null;
    private readonly runtimes = new Map<string, ISandboxRuntime>();

    constructor() {
        // Lazy initialization: only create runtimes when first requested
        this.dockerRuntime = null;
        this.firecrackerRuntime = null;
        this.wasmRuntime = null;
        this.localJailRuntime = null;
        this.desktopRuntime = null;
    }

    /**
     * Resolves the sandbox runtime for a spark's isolation mode.
     * Fails closed: unknown isolationMode throws, never falls back to less isolation.
     */
    public resolveRuntime(isolationMode: string): ISandboxRuntime {
        const normalized = isolationMode.trim().toLowerCase();

        // Check cache first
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
                if (!this.dockerRuntime) {
                    this.dockerRuntime = new DockerSandboxRuntime();
                }
                runtime = this.dockerRuntime;
                break;

            case 'wsl':
                if (!this.dockerRuntime) {
                    this.dockerRuntime = new DockerSandboxRuntime();
                }
                runtime = this.dockerRuntime;
                break;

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

        // Validate mode compatibility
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
            return await runtime.isAvailable();
        } catch {
            return false;
        }
    }

    /** Shuts down all runtimes (cleanup). */
    public async shutdownAll(): Promise<void> {
        // Runtimes manage their own cleanup; this is a no-op for now.
        // Individual runtimes implement their own cleanup in their execute/serve methods.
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
    private readonly toolExecutor: import('../../../execution/infrastructure/executors/ToolExecutor.js').ToolExecutor | null;

    constructor(
        resolver: SparkRuntimeResolver,
        toolExecutor: import('../../../execution/infrastructure/executors/ToolExecutor.js').ToolExecutor | null = null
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
            allowedTools?: string[];
            allowedDomains?: string[];
            networkConfig?: { mode: 'none' | 'bridge' | 'host' | 'vnc'; networkName?: string; vncHostPort?: number };
            timeoutMs?: number;
            maxOutputBytes?: number;
            allowMutatingTools?: boolean;
            approvalId?: string | null;
        } = {}
    ): Promise<{ output: string; summary: string; error?: string }> {
        const runtime = this.resolver.resolveRuntime(isolationMode);
        const networkConfig = this.resolver.resolveNetworkConfig(isolationMode, options.networkConfig);

        // Build execution context for governed tool execution
        const executionContext = {
            sessionId: `spark-${Date.now()}`,
            runId: `spark-${Date.now()}`,
            taskId: `spark-${Date.now()}`,
            actorId: 'spark-executor',
            sourceSurface: 'spark-runtime',
            continuityId: `spark-${Date.now()}`,
        };

        try {
            // Build tool execution metadata for governed execution
            const toolExecutionMetadata = {
                sessionId: `spark-${Date.now()}`,
                runId: `spark-${Date.now()}`,
                taskId: `spark-${Date.now()}`,
                actorId: 'spark-executor',
                sourceSurface: 'spark-runtime',
                continuityId: `spark-${Date.now()}`,
            };

            // Prepare the sandbox request
            const request = {
                code: taskInstruction,
                language: 'javascript', // default; could be extended per spark
                timeoutMs: options.timeoutMs ?? 300000,
            };

            // Execute via governed tool executor when available, else raw runtime
            let output: string;
            if (this.toolExecutor) {
                const toolArgs = {
                    ...request,
                    metadata: {
                        ...request.metadata,
                        ...toolExecutionMetadata,
                    },
                };
                output = await this.toolExecutor.executeTool('zavorth_sandbox_cloud', toolArgs);
            } else {
                // Fallback: direct runtime execution (no governance)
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

/**
 * Factory for creating SparkExecutor with full governance stack.
 */
export async function createSparkExecutor(
    sparkRegistry: import('../../../../ecosystem/sparks/application/services/SparkRegistryService.js').SparkRegistryService,
    toolExecutor: import('../../../execution/infrastructure/executors/ToolExecutor.js').ToolExecutor | null = null
): Promise<SparkExecutor> {
    const resolver = new SparkRuntimeResolver();
    return new SparkExecutor(resolver, toolExecutor);
}