import type {
  ApprovalExecutorStat,
  ApprovedPolicyStat,
  ExecutorStat,
  ProductObservabilitySnapshot,
  SurfaceSourceStat,
  WeightedCount,
  WorkflowOverview,
  WorkflowResumeStageStat,
} from './types.js';
import { formatDurationMs } from './shared.js';

export function buildInsights(input: {
  scope: ProductObservabilitySnapshot['scope'];
  routeStrategies: WeightedCount[];
  workspaceStats: WeightedCount[];
  surfaceSources: SurfaceSourceStat[];
  workflowOverviews: WorkflowOverview[];
  executorStats: ExecutorStat[];
  approvalExecutorStats: ApprovalExecutorStat[];
  routeLearning: ProductObservabilitySnapshot['learning']['routes'];
  approvedPolicyLearning: ApprovedPolicyStat[];
  workflowResumeStages: WorkflowResumeStageStat[];
  approvals: ProductObservabilitySnapshot['approvals'];
  operatorCost: ProductObservabilitySnapshot['operatorCost'];
  totals: ProductObservabilitySnapshot['totals'];
}): string[] {
  const lines: string[] = [];
  if (input.scope.scoped) {
    const parts = [
      input.scope.workspace ? `workspace ${input.scope.workspace}` : null,
      input.scope.sourceSurface ? `surface ${input.scope.sourceSurface}` : null,
      input.scope.executor ? `executor ${input.scope.executor}` : null,
      input.scope.workflow ? `workflow ${input.scope.workflow}` : null,
    ].filter((value): value is string => Boolean(value));
    if (parts.length > 0) {
      lines.push(`Filtered view for ${parts.join(' | ')}.`);
    }
  } else if (input.workspaceStats[0]) {
    lines.push(`Most active recent workspace: ${input.workspaceStats[0].label} (${input.workspaceStats[0].count} event(s)).`);
  }
  if (input.routeStrategies[0]) {
    lines.push(`Dominant route in window: ${input.routeStrategies[0].label} (${input.routeStrategies[0].count} request(s)).`);
  }
  const resumable = input.workflowOverviews.find((run) => Boolean(run.resume_stage_label));
  if (resumable) {
    lines.push(`Workflow ready for resumption: ${resumable.workflow} in ${resumable.resume_stage_label}.`);
  }
  const recoveredWorkflow = input.workflowOverviews.find((run) => run.recovered_from_interruption);
  if (recoveredWorkflow) {
    lines.push(
      `Workflow resumed successfully recently: ${recoveredWorkflow.workflow}${recoveredWorkflow.last_interrupted_stage_label ? ` after ${recoveredWorkflow.last_interrupted_stage_label}` : ''}.`,
    );
  }
  if (input.executorStats[0]) {
    const topExecutor = input.executorStats[0];
    lines.push(`Most effective recent executor: ${topExecutor.executor} (${topExecutor.completed}/${topExecutor.total} completed).`);
  }
  if (input.routeLearning.topSuccessful[0]) {
    const topRoute = input.routeLearning.topSuccessful[0];
    lines.push(
      `Best recent route: ${topRoute.executor} for ${topRoute.kind}/${topRoute.subtype} `
      + `(${topRoute.completed}/${topRoute.total} completed)`
      + `${topRoute.gatedArtifactful > 0 ? `, with ${topRoute.gatedArtifactful} delivery/deliveries after approval` : ''}`
      + `${topRoute.workflowRecoveryArtifactful > 0 ? `, with ${topRoute.workflowRecoveryArtifactful} delivered resumption(s)` : ''}.`,
    );
  }
  if (input.routeLearning.highestOperatorCost[0]) {
    const costlyRoute = input.routeLearning.highestOperatorCost[0];
    lines.push(
      `Highest recent operational cost: ${costlyRoute.executor} in ${costlyRoute.kind}/${costlyRoute.subtype}`
      + `${costlyRoute.average_approval_wait_ms > 0 ? `, average wait ${formatDurationMs(costlyRoute.average_approval_wait_ms)}` : ''}`
      + `${costlyRoute.average_post_approval_recovery_ms > 0 ? `, average resume time ${formatDurationMs(costlyRoute.average_post_approval_recovery_ms)}` : ''}.`,
    );
  }
  if (
    input.operatorCost.averageApprovalWaitMs > 0
    || input.operatorCost.averageRecoveryMs > 0
    || input.operatorCost.averageArtifactDeliveryMs > 0
  ) {
    lines.push(
      `Average operator cost in window:`
      + `${input.operatorCost.averageApprovalWaitMs > 0 ? ` approval in ${formatDurationMs(input.operatorCost.averageApprovalWaitMs)}` : ''}`
      + `${input.operatorCost.averageRecoveryMs > 0 ? `${input.operatorCost.averageApprovalWaitMs > 0 ? ',' : ''} resumption in ${formatDurationMs(input.operatorCost.averageRecoveryMs)}` : ''}`
      + `${input.operatorCost.averageArtifactDeliveryMs > 0 ? `${input.operatorCost.averageApprovalWaitMs > 0 || input.operatorCost.averageRecoveryMs > 0 ? ',' : ''} final delivery in ${formatDurationMs(input.operatorCost.averageArtifactDeliveryMs)}` : ''}.`,
    );
  }
  if (input.approvalExecutorStats[0]) {
    const friction = input.approvalExecutorStats[0];
    if (friction.pending + friction.rejected + friction.high_risk + friction.permissions > 0) {
      lines.push(`Highest recent operational friction: ${friction.executor} (${friction.pending} pending, ${friction.rejected} rejection(s)).`);
    }
  }
  if (input.approvedPolicyLearning[0]) {
    lines.push(`Most recently approved policy: ${input.approvedPolicyLearning[0].kind} for ${input.approvedPolicyLearning[0].executor}.`);
  }
  if (input.surfaceSources[0]) {
    lines.push(`Most active recent surface: ${input.surfaceSources[0].label} (${input.surfaceSources[0].count} event(s)).`);
  }
  if (input.workflowResumeStages[0]) {
    lines.push(`Stage that keeps the most workflows safe: ${input.workflowResumeStages[0].workflow} in ${input.workflowResumeStages[0].stage_label}.`);
  }
  if (input.totals.artifacts > 0) {
    lines.push(`Observed deliveries in window: ${input.totals.artifacts}.`);
  }
  if (input.approvals.permissionPending > 0) {
    lines.push(`There are still ${input.approvals.permissionPending} pending permission(s) in the observed period.`);
  }
  return lines.slice(0, 10);
}
