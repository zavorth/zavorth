import fs from 'fs';
import path from 'path';
import { Task } from '../../../../contracts/core/TaskContract.js';
import { readProviderRuntimeConfig } from '../../../providers/domain/ports/ProviderRuntimeConfigPort.js';
import { WorkspaceResolver } from '../../../../domain/security/WorkspaceResolver.js';
import { createWorkflowRunLister, type WorkflowRunListerPort } from '../../../../contracts/runtime/MemoryRuntimePort.js';
import { WorkspaceOperationalMemoryNotesBuilder } from '../../infrastructure/workspace-operational-memory/WorkspaceOperationalMemoryNotesBuilder.js';
import type { PermissionServiceLike, TaskManagerLike, WorkspaceOperationalMemory } from '../../infrastructure/workspace-operational-memory/WorkspaceOperationalMemoryTypes.js';
import { buildWorkspaceOperationalMemoryMetadata, type WorkspaceOperationalMemoryMetadata } from '../../infrastructure/workspace-operational-memory/WorkspaceOperationalMemorySerialization.js';
import { buildApprovedPathsFromPolicies, collectApprovedPoliciesFromRequests } from '../../infrastructure/workspace-operational-memory/WorkspaceOperationalMemoryInsights.js';
import { buildWorkspaceOperationalMemorySnapshot } from '../../infrastructure/workspace-operational-memory/WorkspaceOperationalMemorySnapshotBuilder.js';

export type {
  WorkspaceOperationalMemory,
  TaskSubtypeRecommendation,
  TaskKindRecommendation,
  ActiveFocusAggregate,
  DirectResponseStyleRecommendation,
  TaskKindLlmRecommendation,
  TaskSubtypeLlmRecommendation,
  WorkflowExecutorRecommendationAggregate,
  ContinuityRecommendation,
  RecentArtifactAggregate,
  RouteOutcomeAggregate,
  ApprovedPolicyAggregate,
  WorkflowRecommendationAggregate,
  WorkflowFrictionRecommendationAggregate,
  ApprovalFrictionAggregate,
  WorkflowStageExecutorRecommendationAggregate,
} from '../../infrastructure/workspace-operational-memory/WorkspaceOperationalMemoryTypes.js';

export class WorkspaceOperationalMemoryService {
  private readonly notesBuilder = new WorkspaceOperationalMemoryNotesBuilder();

  private readonly workflowAnalytics: WorkflowRunListerPort;

  constructor(
    private readonly taskManager?: TaskManagerLike,
    private readonly permissionService?: PermissionServiceLike,
    private readonly memoryDir = readProviderRuntimeConfig().operationalMemoryDir,
    private readonly workflowRunService: WorkflowRunListerPort = createWorkflowRunLister(),
  ) {
    this.workflowAnalytics = this.workflowRunService;
  }

  public async getMemory(workspace: string | null | undefined, userId?: string): Promise<WorkspaceOperationalMemory | null> {
    if (!workspace || !this.taskManager || typeof this.permissionService?.listApprovedRequests !== 'function') {
      return null;
    }

    const resolvedWorkspace = WorkspaceResolver.resolve(workspace);
    const recentTasks = this.taskManager.getRecentTasks(120, userId).filter((task) => this.workspaceMemoryTaskBelongsToWorkspace(task, resolvedWorkspace));
    const approvedPolicies = collectApprovedPoliciesFromRequests(await this.permissionService.listApprovedRequests(undefined, undefined, resolvedWorkspace));
    const approvedPaths = buildApprovedPathsFromPolicies(approvedPolicies);
    const memory = buildWorkspaceOperationalMemorySnapshot({
      workspace: resolvedWorkspace,
      recentTasks,
      approvedPaths,
      approvedPolicies,
      workflowRunService: this.workflowAnalytics,
    });

    await fs.promises.mkdir(this.memoryDir, { recursive: true });
    await fs.promises.writeFile(
      path.join(this.memoryDir, `${memory.slug}.json`),
      JSON.stringify(memory, null, 2),
      'utf8',
    );

    return memory;
  }

  public buildTaskMetadata(memory: WorkspaceOperationalMemory): WorkspaceOperationalMemoryMetadata {
    return buildWorkspaceOperationalMemoryMetadata(memory);
  }
  public buildPlanNotes(
    memory: WorkspaceOperationalMemory | Record<string, unknown> | null | undefined): string[] {
    return this.notesBuilder.buildPlanNotes(memory);
  }

  private workspaceMemoryTaskBelongsToWorkspace(task: Task, workspace: string): boolean {
    const taskWorkspace = String(task.workspace || '').trim();
    if (!taskWorkspace) {
      return false;
    }

    return WorkspaceResolver.resolve(taskWorkspace) === workspace;
  }
}
