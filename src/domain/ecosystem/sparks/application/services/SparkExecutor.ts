/**
 * SparkExecutor — executes a spark's task through the Container Runtime Manager (CRM).
 *
 * The CRM resolves the best ContainerEngine for a spark's isolationMode using
 * capability-based selection and fallback chains. No concrete engine is
 * imported here — only IContainerRuntimeManager and IEngineRegistry ports.
 *
 * Fail-closed: if no engine can satisfy the requested capabilities, throws.
 * Never falls back to less isolation silently.
 */
import { logger } from '../../../../../logger.js';
import type { IContainerRuntimeManager, EnginePreferences } from '../../../../../domain/container-runtime/domain/ports/IContainerRuntimeManager.js';
import type { ContainerSpec } from '../../../../../domain/container-runtime/domain/models/ContainerSpec.js';
import type { ToolExecutor } from '../../../../../domain/execution/infrastructure/executors/ToolExecutor.js';

export type SparkSecurityLevel = 'local-jail' | 'container' | 'microvm' | 'wasm';

export const SPARK_ISOLATION_TO_SECURITY_LEVEL: Record<string, SparkSecurityLevel> = {
    'direct': 'local-jail',
    'docker': 'container',
    'wsl': 'container',
    'temp-worktree': 'container',
    'desktop': 'container',
    'microvm': 'microvm',
    'firecracker': 'microvm',
    'wasm': 'wasm',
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

/**
 * Maps a spark's isolationMode to CRM engine preferences.
 * Capability-based: never hardcodes engine names.
 */
function isolationModeToPreferences(isolationMode: string): EnginePreferences {
    const mode = isolationMode.trim().toLowerCase();

    let prefs: EnginePreferences = {};

    switch (mode) {
        case 'desktop':
            // Desktop needs graphical capability (VNC/X11)
            prefs = { ...prefs, preferDesktop: true };
            break;
        case 'direct':
        case 'local-jail':
            // Direct execution: rootless, no daemon preferred
            prefs = { ...prefs, preferRootless: true, preferNoDaemon: true };
            break;
        case 'docker':
        case 'wsl':
        case 'temp-worktree':
            // Container: no desktop requirement
            break;
        case 'microvm':
        case 'firecracker':
            // MicroVM: rootless preferred
            prefs = { ...prefs, preferRootless: true };
            break;
        case 'wasm':
            // Wasm: rootless, no daemon
            prefs = { ...prefs, preferRootless: true, preferNoDaemon: true };
            break;
        default:
            // Unknown mode: no preferences, fail-closed at CRM level
            break;
    }

    return prefs;
}

/**
 * Builds a ContainerSpec from spark execution context.
 */
function buildContainerSpec(
    sparkId: string,
    sparkName: string,
    isolationMode: string,
    taskInstruction: string,
    options: {
        allowedTools?: readonly string[];
        allowedDomains?: readonly string[];
        networkConfig?: { mode: SparkNetworkMode; networkName?: string; vncHostPort?: number };
        timeoutMs?: number;
        maxOutputBytes?: number;
        allowMutatingTools?: boolean;
        approvalId?: string | null;
    } = {},
): ContainerSpec {
    const networkMode = options.networkConfig?.mode ?? 'none';
    const ports = options.networkConfig?.vncHostPort
        ? [{ containerPort: 5900, hostPort: options.networkConfig.vncHostPort, host: '127.0.0.1' }]
        : [];

    const spec: ContainerSpec = {
        image: 'zavorth/spark:latest',
        command: ['node'],
        args: ['-e', taskInstruction],
        env: {
            ZAVORTH_SPARK_ID: sparkId,
            ZAVORTH_SPARK_NAME: sparkName,
            ZAVORTH_ISOLATION_MODE: isolationMode,
            ...(options.allowedTools ? { ZAVORTH_ALLOWED_TOOLS: options.allowedTools.join(',') } : {}),
            ...(options.allowedDomains ? { ZAVORTH_ALLOWED_DOMAINS: options.allowedDomains.join(',') } : {}),
            ...(options.approvalId ? { ZAVORTH_APPROVAL_ID: options.approvalId } : {}),
        },
        workingDir: '/workspace',
        network: {
            type: networkMode,
            ...(ports.length > 0 ? { ports } : {}),
        },
        resources: {
            cpus: 1,
            memory: '512m',
            pids: 64,
        },
        security: {
            capDropAll: true,
            noNewPrivileges: true,
            readOnlyRootfs: networkMode !== 'vnc',
        },
        ttlMs: options.timeoutMs ?? 300_000,
        labels: {
            'zavorth.spark.id': sparkId,
            'zavorth.spark.name': sparkName,
            'zavorth.agent.id': sparkId,
        },
    };

    return spec;
}

export class SparkExecutor {
    private readonly crm: IContainerRuntimeManager;
    private readonly toolExecutor: ToolExecutor | null;

    constructor(
        crm: IContainerRuntimeManager,
        toolExecutor: ToolExecutor | null = null
    ) {
        this.crm = crm;
        this.toolExecutor = toolExecutor ?? null;
    }

    /**
     * Executes a spark's task in the appropriate sandbox with full governance.
     * Resolves the best engine via CRM capability-based selection + fallback.
     */
    async executeSparkTask(
        sparkId: string,
        sparkName: string,
        isolationMode: string,
        taskInstruction: string,
        options: {
            allowedTools?: readonly string[];
            allowedDomains?: readonly string[];
            networkConfig?: { mode: SparkNetworkMode; networkName?: string; vncHostPort?: number };
            timeoutMs?: number;
            maxOutputBytes?: number;
            allowMutatingTools?: boolean;
            approvalId?: string | null;
        } = {}
    ): Promise<{ output: string; summary: string; error?: string }> {
        const preferences = isolationModeToPreferences(isolationMode);
        const spec = buildContainerSpec(sparkId, sparkName, isolationMode, taskInstruction, options);

        let handle;
        try {
            handle = await this.crm.create(spec, preferences);
        } catch (error: unknown) {
            const err = error instanceof Error ? error.message : String(error);
            logger.error('[SparkExecutor] Failed to create container', { sparkId, isolationMode, error: err });
            return { output: '', summary: 'Container creation failed', error: err };
        }

        const request = {
            command: 'node',
            args: ['-e', taskInstruction],
            timeoutMs: options.timeoutMs ?? 300_000,
        };

        let output: string;
        try {
            const result = await this.crm.exec(handle, request);
            output = result.stdout ?? result.stderr ?? '';
        } catch (error: unknown) {
            const err = error instanceof Error ? error.message : String(error);
            logger.error('[SparkExecutor] Execution failed', { sparkId, containerId: handle.id, error: err });
            // Best-effort cleanup on execution failure
            try {
                await this.crm.remove(handle);
            } catch {
                // ignore cleanup failure
            }
            return { output: '', summary: 'Execution failed', error: err };
        }

        // Best-effort cleanup after successful execution
        try {
            await this.crm.remove(handle);
        } catch {
            // ignore cleanup failure
        }

        return {
            output,
            summary: `Spark task executed via CRM on engine ${handle.engine}`,
        };
    }

    /**
     * Shuts down the CRM and all active containers.
     */
    async shutdown(): Promise<void> {
        try {
            await this.crm.shutdown();
        } catch (error: unknown) {
            logger.warn('[SparkExecutor] CRM shutdown failed', {
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }
}

/**
 * Factory for creating SparkExecutor with the CRM stack from the ServiceRegistry.
 */
export async function createSparkExecutor(
    toolExecutor: ToolExecutor | null = null
): Promise<SparkExecutor> {
    const { resolveContainerRuntimeManager } = await import('../../../../../bootstrap/sparkComposition.js');
    const crm = resolveContainerRuntimeManager();

    if (!crm) {
        throw new Error(
            '[SparkExecutor] ContainerRuntimeManager not registered. ' +
            'Call registerCrmServices() in bootstrap before creating SparkExecutor.',
        );
    }

    return new SparkExecutor(crm, toolExecutor);
}
