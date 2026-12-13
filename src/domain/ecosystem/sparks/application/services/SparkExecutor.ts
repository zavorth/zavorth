/**
 * SparkExecutor — executes a spark's task through the Container Runtime Manager (CRM).
 *
 * The CRM resolves the best ContainerEngine for a spark's isolationMode using
 * capability-based selection and fallback chains. No concrete engine is
 * imported here — only IContainerRuntimeManager and IEngineRegistry ports.
 *
 * Fail-closed: if no engine can satisfy the requested capabilities, throws.
 * Never falls back to less isolation silently.
 *
 * Governance integration:
 * - BudgetService: checkBudget before execution, debitBudget after
 * - ApprovalWorkflowService: requiresApproval + requestApproval before execution
 * - All governance is optional: Sparks work without Org, Org adds governance
 */

import { logger } from '../../../../../logger.js';
import type { IContainerRuntimeManager, EnginePreferences } from '../../../../../domain/container-runtime/domain/ports/IContainerRuntimeManager.js';
import type { ContainerSpec } from '../../../../../domain/container-runtime/domain/models/ContainerSpec.js';
import type { ToolExecutor } from '../../../../../domain/execution/infrastructure/executors/ToolExecutor.js';

import type { SparkDefinition, SparkOrganizationMeta } from '../../contracts/SparkContracts';

import type { IBudgetService } from '../../../organization/contracts/BudgetService';
import type { IApprovalWorkflowService } from '../../../organization/contracts/ApprovalWorkflowService';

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

const DEFAULT_SPARK_IMAGE = 'zavorth/spark:latest';

function resolveSparkImage(explicitImage?: string, spark?: SparkDefinition | null): string {
    const trimmedExplicit = explicitImage?.trim();
    if (trimmedExplicit) {
        return trimmedExplicit;
    }
    const metaImage = typeof spark?.metadata?.containerImage === 'string'
        ? spark.metadata.containerImage.trim()
        : '';
    if (metaImage) {
        return metaImage;
    }
    const envImage = process.env['ZAVORTH_SPARK_IMAGE']?.trim();
    return envImage || DEFAULT_SPARK_IMAGE;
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
        image?: string;
        allowedTools?: readonly string[];
        allowedDomains?: readonly string[];
        networkConfig?: { mode: SparkNetworkMode; networkName?: string; vncHostPort?: number };
        timeoutMs?: number;
        maxOutputBytes?: number;
        allowMutatingTools?: boolean;
        approvalId?: string | null;
    } = {},
    spark: SparkDefinition | null = null,
): ContainerSpec {
    const networkMode = options.networkConfig?.mode ?? 'none';
    const ports = options.networkConfig?.vncHostPort
        ? [{ containerPort: 5900, hostPort: options.networkConfig.vncHostPort, host: '127.0.0.1' }]
        : [];

    const spec: ContainerSpec = {
        image: resolveSparkImage(options.image, spark),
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

/**
 * Governance context extracted from Spark's organization metadata.
 */
export interface SparkGovernanceContext {
    readonly orgId: string;
    readonly roleId: string;
    readonly budgetPerDay?: number;
    readonly approvalChainId?: string;
    readonly approvalChain?: readonly {
        readonly sparkId: string;
        readonly roleId?: string;
        readonly required: boolean;
    }[];
}

/**
 * Extracts governance context from Spark's organization metadata.
 */
function extractGovernanceContext(spark: SparkDefinition): SparkGovernanceContext | null {
    const org = spark.organization;
    if (!org || !org.orgId || !org.roleId) {
        return null; // No governance - Spark works without Org
    }
    return {
        orgId: org.orgId,
        roleId: org.roleId,
        budgetPerDay: org.budgetPerDay,
        approvalChainId: org.approvalChainId,
        approvalChain: org.approvalChain,
    };
}

/**
 * Estimates the cost of a task in satoshis.
 * Uses pricePerTaskSatoshis from SparkDefinition as base.
 */
function estimateTaskCost(spark: SparkDefinition): number {
    // Base cost from spark's pricePerTaskSatoshis
    const baseCost = spark.pricePerTaskSatoshis ?? 100;
    
    // Could add complexity factors based on task instruction length, allowed tools, etc.
    // For now, use the spark's configured price
    return baseCost;
}

export interface SparkExecutorOptions {
    readonly budgetService?: IBudgetService;
    readonly approvalService?: IApprovalWorkflowService;
    readonly registryService?: {
        getSpark(id: string): SparkDefinition | null;
    };
    readonly toolExecutor?: ToolExecutor | null;
}

export class SparkExecutor {
    private readonly crm: IContainerRuntimeManager;
    private budgetService: IBudgetService | null;
    private approvalService: IApprovalWorkflowService | null;
    private registryService: SparkExecutorOptions['registryService'] | null;

    constructor(
        crm: IContainerRuntimeManager,
        options: SparkExecutorOptions = {}
    ) {
        this.crm = crm;
        this.budgetService = options.budgetService ?? null;
        this.approvalService = options.approvalService ?? null;
        this.registryService = options.registryService ?? null;
    }

    /**
     * Sets the budget service (for late binding / testing).
     */
    setBudgetService(service: IBudgetService): void {
        this.budgetService = service;
    }

    /**
     * Sets the approval service (for late binding / testing).
     */
    setApprovalService(service: IApprovalWorkflowService): void {
        this.approvalService = service;
    }

    /**
     * Sets the registry service (for late binding / testing).
     */
    setRegistryService(service: SparkExecutorOptions['registryService']): void {
        this.registryService = service;
    }

    /**
     * Executes a spark's task in the appropriate sandbox with full governance.
     * Resolves the best engine via CRM capability-based selection + fallback.
     *
     * Governance flow:
     * 1. Load spark definition (from registry if available)
     * 2. Extract governance context (orgId, roleId, budget, approval chain)
     * 3. Check budget (BudgetService.checkBudget) - fail if insufficient
     * 4. Check approval requirement (ApprovalWorkflowService.requiresApproval)
     * 5. If approval required, submit request (requestApproval) and wait
     * 6. Execute task via CRM
     * 7. Debit budget (BudgetService.debitBudget)
     * 8. Return result
     */
    async executeSparkTask(
        sparkId: string,
        sparkName: string,
        isolationMode: string,
        taskInstruction: string,
        options: {
            image?: string;
            allowedTools?: readonly string[];
            allowedDomains?: readonly string[];
            networkConfig?: { mode: SparkNetworkMode; networkName?: string; vncHostPort?: number };
            timeoutMs?: number;
            maxOutputBytes?: number;
            allowMutatingTools?: boolean;
            approvalId?: string | null;
        } = {}
    ): Promise<{ output: string; summary: string; error?: string; approvalId?: string }> {
        
        // 1. Load spark definition
        let spark: SparkDefinition | null = null;
        if (this.registryService) {
            spark = this.registryService.getSpark(sparkId);
        }
        
        // If no registry, we can't do governance checks
        const governanceContext = spark ? extractGovernanceContext(spark) : null;
        
        // 2. Budget check (if governance enabled)
        let approvalId: string | null = null;
        const estimatedCost = spark ? estimateTaskCost(spark) : 100;

        if (governanceContext && this.budgetService) {
            const budgetCheck = await this.budgetService.checkBudget(sparkId, estimatedCost);
            if (!budgetCheck.data?.allowed) {
                const reason = budgetCheck.data?.reason ?? 'BUDGET_EXCEEDED';
                logger.warn('[SparkExecutor] Budget check failed', { sparkId, reason, remaining: budgetCheck.data?.remaining });
                return { 
                    output: '', 
                    summary: 'Budget exceeded', 
                    error: `Budget check failed: ${reason} (remaining: ${budgetCheck.data?.remaining ?? 0} satoshis)` 
                };
            }
        }

        // 3. Approval check (if governance enabled)
        if (governanceContext && this.approvalService) {
            const approvalCheck = await this.approvalService.requiresApproval(sparkId, 'execute_task');
            
            if (approvalCheck.required) {
                // Submit approval request
                const idempotencyKey = `exec-${sparkId}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
                const requestResult = await this.approvalService.requestApproval({
                    sparkId,
                    action: 'execute_task',
                    description: `Execute task: ${taskInstruction.substring(0, 100)}`,
                    idempotencyKey,
                    metadata: { taskInstruction: taskInstruction.substring(0, 500) },
                });

                if (!requestResult.success || !requestResult.data) {
                    return { 
                        output: '', 
                        summary: 'Approval request failed', 
                        error: requestResult.message 
                    };
                }

                // Wait for approval decision via UnifiedApprovalHarness
                // The requestApproval already registered with the harness
                // We need to poll or wait for the decision
                // For now, we check the request status
                const approvalRequest = requestResult.data;
                
                if (approvalRequest.status === 'approved') {
                    approvalId = `appr-${approvalRequest.requestId}`;
                } else if (approvalRequest.status === 'denied') {
                    return { 
                        output: '', 
                        summary: 'Approval denied', 
                        error: 'Task execution denied by approval chain' 
                    };
                } else if (approvalRequest.status === 'pending') {
                    // Wait for decision (with timeout)
                    // In a real implementation, this would use the harness waitForDecision
                    // For now, we'll check periodically or return pending
                    logger.info('[SparkExecutor] Approval pending, waiting for decision', { 
                        sparkId, 
                        requestId: approvalRequest.requestId 
                    });
                    
                    // Poll for decision (simplified - in production use harness waitForDecision)
                    const maxWaitMs = 60_000; // 60 seconds
                    const pollIntervalMs = 1_000;
                    const startTime = Date.now();
                    
                    while (Date.now() - startTime < maxWaitMs) {
                        await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
                        const updatedRequest = await this.approvalService.getApprovalRequest(approvalRequest.requestId);
                        if (updatedRequest.success && updatedRequest.data) {
                            if (updatedRequest.data.status === 'approved') {
                                approvalId = `appr-${approvalRequest.requestId}`;
                                break;
                            } else if (updatedRequest.data.status === 'denied') {
                                return { 
                                    output: '', 
                                    summary: 'Approval denied', 
                                    error: 'Task execution denied by approval chain' 
                                };
                            }
                        }
                    }
                    
                    if (!approvalId) {
                        return { 
                            output: '', 
                            summary: 'Approval timeout', 
                            error: 'Approval request timed out' 
                        };
                    }
                }
            }
        }

        // 4. Execute task via CRM
        const preferences = isolationModeToPreferences(isolationMode);
        const spec = buildContainerSpec(
            sparkId,
            sparkName,
            isolationMode,
            taskInstruction,
            {
                ...options,
                approvalId: approvalId ?? options.approvalId,
            },
            spark,
        );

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
            } catch (error) { logger.debug('ignore cleanup failure', error); }
            return { output: '', summary: 'Execution failed', error: err };
        }

        // Best-effort cleanup after successful execution
        try {
            await this.crm.remove(handle);
        } catch (error) { logger.debug('ignore cleanup failure', error); }

        // 5. Debit budget after successful execution
        if (governanceContext && this.budgetService) {
            const debitResult = await this.budgetService.debitBudget(sparkId, estimatedCost);
            if (debitResult.data?.exhausted) {
                logger.warn('[SparkExecutor] Budget exhausted after execution', { 
                    sparkId, 
                    remaining: debitResult.data.remaining 
                });
            }
        }

        return {
            output,
            summary: `Spark task executed via CRM on engine ${handle.engine}`,
            approvalId: approvalId ?? undefined,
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
 * Governance services default to the standard file-backed instances when not
 * injected, so Sparks with `organization` metadata are governed out of the box:
 * - BudgetService → ~/.zavorth/organization-budgets
 * - ApprovalWorkflowService → ~/.zavorth/organization-approvals
 * - SparkRegistryService → ~/.zavorth/sparks
 * Sparks without organization metadata skip all governance checks.
 */
export async function createSparkExecutor(
    options: SparkExecutorOptions & { toolExecutor?: ToolExecutor | null } = {}
): Promise<SparkExecutor> {
    const { resolveContainerRuntimeManager } = await import('../../../../../bootstrap/sparkComposition.js');
    const crm = resolveContainerRuntimeManager();

    if (!crm) {
        throw new Error(
            '[SparkExecutor] ContainerRuntimeManager not registered. ' +
            'Call registerCrmServices() in bootstrap before creating SparkExecutor.',
        );
    }

    const { BudgetService } = await import('../../../organization/application/services/BudgetService.js');
    const { ApprovalWorkflowService } = await import('../../../organization/application/services/ApprovalWorkflowService.js');
    const { SparkRegistryService } = await import('./SparkRegistryService.js');

    return new SparkExecutor(crm, {
        budgetService: options.budgetService ?? new BudgetService(),
        approvalService: options.approvalService ?? new ApprovalWorkflowService(),
        registryService: options.registryService ?? new SparkRegistryService(),
        toolExecutor: options.toolExecutor ?? null,
    });
}