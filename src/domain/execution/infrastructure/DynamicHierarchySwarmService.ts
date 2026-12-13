import { randomUUID } from 'node:crypto';
import type { SwarmRole, SwarmSnapshot } from './sessions/v2/SwarmOrchestrator.js';
import {
  createSubagentApprovalBoundary,
  createSubagentBudget,
  createSubagentCapabilityScope,
  createSubagentResultReceipt,
  type SubagentBudgetInput,
  type SubagentResultReceipt,
} from './agent/subagents/index.js';
import type { RescuedPartialProgress } from '../../../shared/runtime/agents/ZavorthSubagentLifecycleSupervisor.js';
import { CanonicalExecutionPipelineService } from '../../../../src/domain/execution/application/services/action/CanonicalExecutionPipelineService.js';

import { ZavorthEnsembleService } from '../../../domain/execution/agents/ZavorthEnsembleService.js';
import { getSentinelHarness } from '../../../domain/security/sentinel/SentinelHarnessComposition.js';
import { publishObservation } from '../../../domain/security/sentinel/SentinelObservationBus.js';
import { logger } from '../../../logger.js';

export type DynamicHierarchyComplexity = 'low' | 'medium' | 'high';

export type DynamicHierarchyRoleNode = {
  nodeId: string;
  parentNodeId: string | null;
  depth: number;
  roleId: string;
  label: string;
  systemPrompt: string;
  lineage: string[];
  children: DynamicHierarchyRoleNode[];
};

export type DynamicHierarchyPlan = {
  hierarchyId: string;
  objective: string;
  complexity: DynamicHierarchyComplexity;
  maxDepth: number;
  maxLeafRoles: number;
  rootNodes: DynamicHierarchyRoleNode[];
  leafRoles: SwarmRole[];
  totalNodes: number;
  traceId: string;
  runId: string;
  sessionId: string | null;
  execution_lifecycle: unknown[];
  subagentReceipts: SubagentResultReceipt[];
};

export type DynamicHierarchyLaunchResult = {
  plan: DynamicHierarchyPlan;
  snapshot: SwarmSnapshot;
};

type DynamicHierarchyRequest = {
  hierarchyId?: string | null;
  objective: string;
  roles?: SwarmRole[];
  complexity?: DynamicHierarchyComplexity | null;
  maxDepth?: number | null;
  maxLeafRoles?: number | null;
  requestedBy?: string | null;
  surface?: string | null;
  subagentBudget?: SubagentBudgetInput | null;
};

type ChildRoleTemplate = {
  roleIdSuffix: string;
  label: string;
  systemPrompt: string;
};

type SwarmLauncher = Pick<ZavorthEnsembleService, 'launchSwarm'> & Partial<Pick<ZavorthEnsembleService, 'waitForSwarm'>>;

const DEFAULT_ROOT_ROLES: SwarmRole[] = [
  {
    id: 'planner',
    label: 'Planner',
    systemPrompt: 'Break the objective into clear work streams, risks, and actionable verification points.',
  },
  {
    id: 'implementer',
    label: 'Implementer',
    systemPrompt: 'Lead the primary implementation and surface concrete dependencies.',
  },
  {
    id: 'verifier',
    label: 'Verifier',
    systemPrompt: 'Validate risks, regression, tests, and operational acceptance.',
  },
];

export class DynamicHierarchySwarmService {
  private readonly canonicalExecution: CanonicalExecutionPipelineService;
  private readonly swarmLauncher: SwarmLauncher;

  constructor(options: {
    canonicalExecutionPipeline?: CanonicalExecutionPipelineService;
    swarmLauncher?: SwarmLauncher;
  } = {}) {
    this.canonicalExecution = options.canonicalExecutionPipeline || new CanonicalExecutionPipelineService();
    this.swarmLauncher = options.swarmLauncher || new ZavorthEnsembleService();
  }

  public planHierarchy(input: DynamicHierarchyRequest): DynamicHierarchyPlan {
    const objective = String(input.objective || '').trim();
    if (!objective) {
      throw new Error('Objective is required for hierarchical swarm planning.');
    }

    const hierarchyId = String(input.hierarchyId || '').trim() || randomUUID();
    const rootRoles = (Array.isArray(input.roles) && input.roles.length > 0
      ? input.roles
      : DEFAULT_ROOT_ROLES
    ).map((role) => ({
      ...role,
      id: String(role.id || '').trim() || `role-${randomUUID().slice(0, 8)}`,
      label: String(role.label || '').trim() || 'Role',
      systemPrompt: String(role.systemPrompt || '').trim() || 'Lead the subtask with focus on the main objective.',
    }));
    const maxDepth = Math.max(1, Number(input.maxDepth || 2));
    const maxLeafRoles = Math.max(rootRoles.length, Number(input.maxLeafRoles || 6));
    const complexity = input.complexity || this.deriveComplexity(objective, rootRoles);
    let leafBudget = rootRoles.length;

    const rootNodes = rootRoles.map((role) => this.buildNode({
      role,
      depth: 0,
      parentNodeId: null,
      lineage: [role.label],
    }));

    for (const node of rootNodes) {
      leafBudget = this.expandNode(node, {
        complexity,
        maxDepth,
        maxLeafRoles,
        leafBudget,
      });
    }

    const leafRoles = this.collectLeafRoles(rootNodes);
    const subagentReceipts = this.createPlanReceipts({
      objective,
      hierarchyId,
      leafRoles,
      budgetInput: input.subagentBudget,
    });
    const link = this.canonicalExecution.buildLink({
      engine: 'swarm',
      kind: 'plan',
      status: 'planned',
      id: hierarchyId,
      objective,
      summary: `Dynamic hierarchy plan ready with ${leafRoles.length} leaf role(s).`,
      requestedBy: String(input.requestedBy || '').trim() || 'operator',
      surface: String(input.surface || '').trim() || 'swarm-dynamic-hierarchy',
      traceId: hierarchyId,
      runId: hierarchyId,
      metadata: {
        complexity,
        maxDepth,
        maxLeafRoles,
        rootRoles: rootRoles.map((role) => role.label),
        subagentReceiptCount: subagentReceipts.length,
        subagentReceiptStatuses: subagentReceipts.map((receipt) => ({
          roleId: receipt.roleId,
          status: receipt.status,
          approvalRequired: receipt.approvalBoundary.requiresApproval,
        })),
      },
    });

    return {
      hierarchyId,
      objective,
      complexity,
      maxDepth,
      maxLeafRoles,
      rootNodes,
      leafRoles,
      totalNodes: this.countNodes(rootNodes),
      traceId: link.traceId,
      runId: link.runId,
      sessionId: link.sessionId,
      execution_lifecycle: link.lifecycle,
      subagentReceipts,
    };
  }

  public launchHierarchy(input: DynamicHierarchyRequest): DynamicHierarchyLaunchResult {
    const plan = this.planHierarchy(input);

    const supervisor = getSentinelHarness().getSubagentSupervisor();
    for (const role of plan.leafRoles) {
      try {
        supervisor.registerSubagent({
          subagentId: `${plan.hierarchyId}:${role.id}`,
          parentId: plan.hierarchyId,
          heartbeatIntervalMs: 10_000,
          // Time-based-only supervision (H3): the swarm orchestrator owns role
          // wall-clock timeouts (single source of truth); the supervisor has no
          // heartbeat stream from swarm workers, so silence and hard-deadline
          // enforcement stay off and never invent TIMED_OUT evidence for
          // healthy roles. Only explicit terminate calls act on these records.
          silenceThresholdMs: 0,
          hardDeadlineMs: 0,
          allowedToolCalls: input.subagentBudget?.maxToolCalls ?? undefined,
          metadata: {
            roleLabel: role.label,
            hierarchyId: plan.hierarchyId,
          },
        });
      } catch (err: unknown) {
        const reason = err instanceof Error ? err.message : String(err);
        logger.warn(`[DynamicHierarchy] supervisor registration failed for role "${role.id}": ${reason}`);
        // A role the sentinel could not supervise is a gap in the security
        // plane, not a log line: without a record the gap stays invisible.
        publishObservation({
          category: 'security',
          kind: 'subagent-supervision-failed',
          summary: `role ${role.id} of hierarchy ${plan.hierarchyId} could not be supervised: ${reason}`,
          detail: { roleId: role.id, hierarchyId: plan.hierarchyId },
        });
      }
    }

    const snapshot = this.swarmLauncher.launchSwarm({
      swarmId: plan.hierarchyId,
      objective: `${plan.objective}\n\n[dynamic-hierarchy:${plan.complexity}]`,
      roles: plan.leafRoles,
      subagentReceipts: plan.subagentReceipts,
      subagentBudget: input.subagentBudget,
    });
    return { plan, snapshot };
  }

  public async launchHierarchyAndWait(input: DynamicHierarchyRequest): Promise<DynamicHierarchyLaunchResult> {
    const launchResult = this.launchHierarchy(input);
    if (!this.swarmLauncher.waitForSwarm) {
      return launchResult;
    }
    const finalSnapshot = await this.swarmLauncher.waitForSwarm(
      launchResult.snapshot.swarmId || launchResult.plan.hierarchyId,
    );

    this.reconcileSupervisedRoles(launchResult.plan, finalSnapshot);

    return {
      plan: launchResult.plan,
      snapshot: finalSnapshot,
    };
  }

  /**
   * Swarm failure/success handler for supervised hierarchy roles (H4):
   * settles every leaf-role subagent against the real swarm snapshot and
   * aggregates the supervisor's 'rescued' receipts into the hierarchy plan's
   * returned artifacts, so the caller sees exactly what evidence was rescued
   * before a cancel/failure — receipts are data, not just pub.
   */
  private reconcileSupervisedRoles(plan: DynamicHierarchyPlan, finalSnapshot: SwarmSnapshot): void {
    const supervisor = getSentinelHarness().getSubagentSupervisor();

    const rescuedReceipts = new Map<string, SubagentResultReceipt>();
    const onRescued = (rescued: RescuedPartialProgress): void => {
      if (rescued?.parentId === plan.hierarchyId && rescued.receipt) {
        rescuedReceipts.set(rescued.receipt.id, rescued.receipt);
      }
    };
    supervisor.on('rescued', onRescued);
    try {
      for (const role of plan.leafRoles) {
        const subagentId = `${plan.hierarchyId}:${role.id}`;
        try {
          this.settleSupervisedRole(subagentId, role, finalSnapshot);
        } catch (err: unknown) {
          logger.warn(
            `[DynamicHierarchy] failed to settle supervised role "${subagentId}": ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    } finally {
      supervisor.removeListener('rescued', onRescued);
    }

    plan.subagentReceipts.push(...rescuedReceipts.values());
  }

  /**
   * Marks a hierarchy role's supervised lifecycle with the REAL per-role
   * outcome from the swarm snapshot, then releases the record. The explicit
   * 'completed' branch mirrors markCompleted; anything else carries the
   * swarm-level terminal status as the failure reason — never a fabricated
   * timeout.
   */
  private settleSupervisedRole(subagentId: string, role: SwarmRole, finalSnapshot: SwarmSnapshot): void {
    const supervisor = getSentinelHarness().getSubagentSupervisor();
    const roleResult = finalSnapshot.roles.find((result) => result.roleId === role.id);
    if (finalSnapshot.status === 'completed' || roleResult?.status === 'IDLE') {
      supervisor.markCompleted(
        subagentId,
        `Hierarchy swarm role ${role.label} settled as ${roleResult?.status ?? finalSnapshot.status}.`,
      );
    } else {
      supervisor.markFailed(
        subagentId,
        `Hierarchy swarm role ${role.label} settled as ${roleResult?.status ?? 'unsettled'} (swarm ${finalSnapshot.status}).`,
      );
    }
    // Evidence already flowed into the plan's aggregated receipts; release
    // the terminal record so the live registry only tracks active tasks.
    supervisor.unregisterSubagent(subagentId);
  }

  private deriveComplexity(objective: string, roles: SwarmRole[]): DynamicHierarchyComplexity {
    const normalized = objective.toLowerCase();
    const signalCount = [
      /\brefactor\b/,
      /\bmigrate\b/,
      /\bcross-surface\b/,
      /\bwatch mode\b/,
      /\bbrowser\b/,
      /\biot\b/,
      /\bsandbox\b/,
      /\bhousekeeping\b/,
      /\bapproval\b/,
      /\bqa\b/,
    ].filter((pattern) => pattern.test(normalized)).length;

    if (signalCount >= 3 || roles.length >= 4 || normalized.length >= 220) {
      return 'high';
    }
    if (signalCount >= 1 || roles.length >= 3 || normalized.length >= 120) {
      return 'medium';
    }
    return 'low';
  }

  private buildNode(input: {
    role: SwarmRole;
    depth: number;
    parentNodeId: string | null;
    lineage: string[];
  }): DynamicHierarchyRoleNode {
    return {
      nodeId: randomUUID(),
      parentNodeId: input.parentNodeId,
      depth: input.depth,
      roleId: input.role.id,
      label: input.role.label,
      systemPrompt: input.role.systemPrompt,
      lineage: input.lineage,
      children: [],
    };
  }

  private expandNode(
    node: DynamicHierarchyRoleNode,
    context: {
      complexity: DynamicHierarchyComplexity;
      maxDepth: number;
      maxLeafRoles: number;
      leafBudget: number;
    },
  ): number {
    if (node.depth >= context.maxDepth - 1) {
      return context.leafBudget;
    }
    const shouldExpand = node.depth === 0
      ? context.complexity !== 'low'
      : context.complexity === 'high';
    if (!shouldExpand) {
      return context.leafBudget;
    }

    const templates = this.resolveChildTemplates(node);
    const extraLeafSlots = Math.max(0, context.maxLeafRoles - context.leafBudget);
    const childCount = Math.min(templates.length, 1 + extraLeafSlots);
    if (childCount <= 1) {
      return context.leafBudget;
    }

    context.leafBudget += childCount - 1;
    node.children = templates.slice(0, childCount).map((template) => this.buildNode({
      role: {
        id: `${node.roleId}.${template.roleIdSuffix}`,
        label: template.label,
        systemPrompt: `${template.systemPrompt}\n\nParent context: ${node.label}.`,
      },
      depth: node.depth + 1,
      parentNodeId: node.nodeId,
      lineage: [...node.lineage, template.label],
    }));

    for (const child of node.children) {
      context.leafBudget = this.expandNode(child, context);
    }

    return context.leafBudget;
  }

  private resolveChildTemplates(node: DynamicHierarchyRoleNode): ChildRoleTemplate[] {
    const label = `${node.roleId} ${node.label}`.toLowerCase();
    if (label.includes('plan')) {
      return [
        {
          roleIdSuffix: 'scope',
          label: 'Scope Scout',
          systemPrompt: 'Discover subtasks, dependencies, and integration points for the mission.',
        },
        {
          roleIdSuffix: 'risk',
          label: 'Risk Mapper',
          systemPrompt: 'Map risks, rollback, and acceptance gates before execution.',
        },
      ];
    }
    if (label.includes('implement') || label.includes('coder') || label.includes('patch')) {
      return [
        {
          roleIdSuffix: 'patch',
          label: 'Patch Worker',
          systemPrompt: 'Focus on the main change while keeping the patch small and explicit.',
        },
        {
          roleIdSuffix: 'integration',
          label: 'Integration Guard',
          systemPrompt: 'Check contracts, compatibility, and cross-surface impact for the change.',
        },
      ];
    }
    if (label.includes('verify') || label.includes('qa') || label.includes('test')) {
      return [
        {
          roleIdSuffix: 'smoke',
          label: 'Smoke Auditor',
          systemPrompt: 'Plan and verify smoke checks/fixtures that validate final behavior.',
        },
        {
          roleIdSuffix: 'regression',
          label: 'Regression Auditor',
          systemPrompt: 'Find regressions, operational risk, and coverage gaps.',
        },
      ];
    }
    return [
      {
        roleIdSuffix: 'analysis',
        label: 'Analysis Worker',
        systemPrompt: 'Deepen a concrete slice of the mission with focus on clarity and evidence.',
      },
      {
        roleIdSuffix: 'synthesis',
        label: 'Synthesis Worker',
        systemPrompt: 'Consolidate the slice with focus on objective next steps and high signal.',
      },
    ];
  }

  private collectLeafRoles(nodes: DynamicHierarchyRoleNode[]): SwarmRole[] {
    const leaves: SwarmRole[] = [];
    const visit = (node: DynamicHierarchyRoleNode) => {
      if (node.children.length === 0) {
        leaves.push({
          id: node.roleId,
          label: node.lineage.join(' / '),
          systemPrompt: [
            `You represent the branch: ${node.lineage.join(' -> ')}.`,
            node.systemPrompt,
            'Deliver objective output without unnecessary shell noise.',
          ].join('\n'),
        });
        return;
      }
      node.children.forEach(visit);
    };
    nodes.forEach(visit);
    return leaves;
  }

  private countNodes(nodes: DynamicHierarchyRoleNode[]): number {
    return nodes.reduce((sum, node) => sum + 1 + this.countNodes(node.children), 0);
  }

  private createPlanReceipts(input: {
    objective: string;
    hierarchyId: string;
    leafRoles: SwarmRole[];
    budgetInput?: SubagentBudgetInput | null;
  }): SubagentResultReceipt[] {
    return input.leafRoles.map((role) => {
      const scope = createSubagentCapabilityScope({
        roleId: role.id,
        mode: 'tool_limited',
        allowedTools: role.command ? [role.command] : ['swarm-session'],
        allowedPaths: [],
        requiresApproval: true,
        metadata: {
          hierarchyId: input.hierarchyId,
          objective: input.objective,
          roleLabel: role.label,
        },
      });
      const budget = createSubagentBudget({
        maxToolCalls: input.budgetInput?.maxToolCalls ?? 0,
        maxWallClockMs: input.budgetInput?.maxWallClockMs ?? 120000,
        maxOutputBytes: input.budgetInput?.maxOutputBytes ?? 65536,
        policyTags: [
          ...(input.budgetInput?.policyTags ?? []),
          'dynamic-hierarchy-subagent-budget',
        ],
        metadata: {
          ...(input.budgetInput?.metadata ?? {}),
          hierarchyId: input.hierarchyId,
          objective: input.objective,
          roleLabel: role.label,
        },
      });
      const approvalBoundary = createSubagentApprovalBoundary({
        scope,
        budget,
        risk: 'attention',
        approvalReason: 'Dynamic hierarchy swarm role requires the existing swarm approval boundary before execution.',
        metadata: {
          hierarchyId: input.hierarchyId,
          objective: input.objective,
          roleLabel: role.label,
        },
      });

      return createSubagentResultReceipt({
        roleId: role.id,
        status: 'planned',
        summary: `Dynamic hierarchy subagent ${role.label} planned for existing Zavorth Ensemble execution.`,
        scope,
        budget,
        approvalBoundary,
        risks: ['approval-boundary-required'],
        policyTags: ['dynamic-hierarchy-subagent-receipt'],
        metadata: {
          hierarchyId: input.hierarchyId,
          objective: input.objective,
          roleLabel: role.label,
        },
      });
    });
  }
}
