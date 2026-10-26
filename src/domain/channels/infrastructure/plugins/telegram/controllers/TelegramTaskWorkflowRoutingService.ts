import { ParsedCommand } from '../../../../../../domain/channels/application/commands/ChannelCommandParser.js';
import { Task } from '../../../../../../contracts/core/TaskContract.js';
import { RouteIntent } from '../../../../../../domain/execution/orchestrator/IntentRouter.js';
import type { WorkspaceRoutingAdvice } from '../../../../../../runtime/domain/domain/memory/context/WorkspaceRoutingAdvisor.js';
import { readRecord, readString } from '../../../../../../utils/metadataAccess.js';
import type {
  WorkflowRunCreateOptions,
  WorkflowWorkspaceContext,
} from '../../../../../../services/WorkflowRunService.js';
import { TaskWorkflowRouteOutcomeService } from '../../../../../../runtime/domain/domain/memory/context/TaskWorkflowRouteOutcomeService.js';

import { TelegramTaskWorkflowWorkspaceContextBuilder } from './TelegramTaskWorkflowWorkspaceContextBuilder.js';

export type TelegramWorkspaceLearnedRoute = {
  executor: string;
  reason: string;
  source: 'workspace_learning';
  strategy: WorkspaceRoutingAdvice['source'] | 'workflow_recommendation';
  dispatchMode: 'execution';
  confidence: number;
} | null;

export class TelegramTaskWorkflowRoutingService {
  private readonly workspaceContextBuilder = new TelegramTaskWorkflowWorkspaceContextBuilder();
  private readonly routeOutcomeBuilder = new TaskWorkflowRouteOutcomeService();

  public buildWorkflowWorkspaceContext(task: Task): WorkflowWorkspaceContext | null {
    return this.workspaceContextBuilder.build(task);
  }

  public buildWorkflowLaunchOptions(task: Task): WorkflowRunCreateOptions {
    const metadata = task.metadata || {};
    return {
      origin: {
        origin_task_id: task.task_id,
        origin_user_id: task.user_id || null,
        runtime_user_id: String(
          metadata.runtime_user_id
          || metadata.surface_runtime_user_id
          || task.user_id
          || '',
        ).trim() || null,
        tenant_id: String(metadata.tenant_id || readString(readRecord(metadata, 'tenant_context'), 'tenant_id') || '').trim() || null,
        source_surface: String(metadata.surface_platform || task.source || '').trim() || null,
        route_strategy: String(
          metadata.auto_route_strategy
          || readString(readRecord(metadata, 'workspace_learned_route'), 'strategy')
          || metadata.route_dispatch_mode
          || '',
        ).trim() || null,
        route_source: String(
          metadata.auto_route_source
          || readString(readRecord(metadata, 'workspace_learned_route'), 'source')
          || readString(readRecord(metadata, 'workspace_routing_advice'), 'source')
          || '',
        ).trim() || null,
        parent_chat_id: String(task.chat_id || '').trim() || null,
      },
      trigger: {
        task_kind: String(metadata.route_task_kind || '').trim() || null,
        task_subtype: String(metadata.route_task_subtype || '').trim() || null,
      },
    };
  }

  public buildWorkspaceRouteOutcome(
    task: Task,
    route: RouteIntent,
    advice: WorkspaceRoutingAdvice,
    learnedRoute: TelegramWorkspaceLearnedRoute,
  ): Record<string, unknown> {
    return this.routeOutcomeBuilder.build(task, route, advice, learnedRoute);
  }

  public resolveWorkspaceLearnedRoute(
    parsed: ParsedCommand,
    route: RouteIntent,
    workspaceRoutingAdvice: WorkspaceRoutingAdvice,
  ): TelegramWorkspaceLearnedRoute {
    if (parsed.command_type !== '/auto') {
      return null;
    }

    if (route.dispatch_mode === 'execution' && route.executor_preference) {
      return null;
    }

    if (parsed.explicit_executor) {
      return null;
    }

    if (workspaceRoutingAdvice.workflow_recommendation) {
      return {
        executor: `workflow:${workspaceRoutingAdvice.workflow_recommendation.workflow}`,
        reason: workspaceRoutingAdvice.workflow_recommendation.rationale,
        source: 'workspace_learning',
        strategy: 'workflow_recommendation',
        dispatchMode: 'execution',
        confidence: workspaceRoutingAdvice.workflow_recommendation.confidence,
      };
    }

    if (!workspaceRoutingAdvice.executor) {
      return null;
    }

    return {
      executor: workspaceRoutingAdvice.executor,
      reason: workspaceRoutingAdvice.rationale[0]
        || `Workspace suggests ${workspaceRoutingAdvice.executor} as the preferred executor for ${workspaceRoutingAdvice.task_kind}.`,
      source: 'workspace_learning',
      strategy: workspaceRoutingAdvice.source,
      dispatchMode: 'execution',
      confidence: workspaceRoutingAdvice.confidence,
    };
  }
}
