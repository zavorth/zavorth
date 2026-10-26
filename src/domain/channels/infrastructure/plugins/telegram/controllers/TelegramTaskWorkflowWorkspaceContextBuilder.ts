import { Task } from '../../../../../../contracts/core/TaskContract.js';
import { asRecordLike, readList, readString } from '../../../../../../utils/metadataAccess.js';
import type {
  WorkflowKind,
  WorkflowWorkspaceContext,
} from '../../../../../execution/application/WorkflowRunService.js';

interface RawWorkflowExecutorEntry {
  workflow?: unknown;
  executor?: unknown;
  success_count?: unknown;
  pending_count?: unknown;
  failed_count?: unknown;
  confidence?: unknown;
  rationale?: unknown;
}

interface RawWorkflowStageExecutorEntry extends RawWorkflowExecutorEntry {
  role?: unknown;
}

interface RawWorkflowFrictionEntry {
  workflow?: unknown;
  approval_pending_count?: unknown;
  blocked_count?: unknown;
  failed_count?: unknown;
  last_resume_stage_label?: unknown;
  confidence?: unknown;
  rationale?: unknown;
}

interface RawApprovalFrictionEntry {
  executor?: unknown;
  kind?: unknown;
  subtype?: unknown;
  pending_count?: unknown;
  rejected_count?: unknown;
  high_risk_count?: unknown;
  permission_count?: unknown;
  confidence?: unknown;
  rationale?: unknown;
}

export class TelegramTaskWorkflowWorkspaceContextBuilder {
  public build(task: Task): WorkflowWorkspaceContext | null {
    const metadata = task.metadata || {};
    const workspaceOperationalMemory = asRecordLike(metadata.workspace_operational_memory) ?? {};
    const activeFocus = readList(workspaceOperationalMemory, 'active_focuses')[0] ?? null;
    const recentArtifact = readList(workspaceOperationalMemory, 'recent_artifacts')[0] ?? null;
    const continuityRecommendation = readList(workspaceOperationalMemory, 'continuity_recommendations')[0] ?? null;
    const workflowExecutorRecommendations = readList(workspaceOperationalMemory, 'workflow_executor_recommendations')
      .map((entry) => {
          const raw = entry as RawWorkflowExecutorEntry;
          const workflow = this.normalizeWorkflowKind(raw?.workflow);
          const executor = String(raw?.executor || '').trim().toLowerCase();
          if (!workflow || !executor) {
            return null;
          }
          return {
            workflow,
            executor,
            success_count: Math.max(0, Number(raw?.success_count || 0)),
            pending_count: Math.max(0, Number(raw?.pending_count || 0)),
            failed_count: Math.max(0, Number(raw?.failed_count || 0)),
            confidence: this.normalizeConfidence(raw?.confidence),
            rationale: String(raw?.rationale || '').trim(),
          };
        })
        .filter((entry) => entry !== null)
    const workflowStageExecutorRecommendations = readList(workspaceOperationalMemory, 'workflow_stage_executor_recommendations')
        .map((entry) => {
          const raw = entry as RawWorkflowStageExecutorEntry;
          const workflow = this.normalizeWorkflowKind(raw?.workflow);
          const role = String(raw?.role || '').trim().toLowerCase();
          const executor = String(raw?.executor || '').trim().toLowerCase();
          if (!workflow || !role || !executor) {
            return null;
          }
          return {
            workflow,
            role,
            executor,
            success_count: Math.max(0, Number(raw?.success_count || 0)),
            pending_count: Math.max(0, Number(raw?.pending_count || 0)),
            failed_count: Math.max(0, Number(raw?.failed_count || 0)),
            confidence: this.normalizeConfidence(raw?.confidence),
            rationale: String(raw?.rationale || '').trim(),
          };
        })
        .filter((entry) => entry !== null)
    const workflowFrictionRecommendations = readList(workspaceOperationalMemory, 'workflow_friction_recommendations')
        .map((entry) => {
          const raw = entry as RawWorkflowFrictionEntry;
          const workflow = this.normalizeWorkflowKind(raw?.workflow);
          if (!workflow) {
            return null;
          }
          return {
            workflow,
            approval_pending_count: Math.max(0, Number(raw?.approval_pending_count || 0)),
            blocked_count: Math.max(0, Number(raw?.blocked_count || 0)),
            failed_count: Math.max(0, Number(raw?.failed_count || 0)),
            last_resume_stage_label: String(raw?.last_resume_stage_label || '').trim() || null,
            confidence: this.normalizeConfidence(raw?.confidence),
            rationale: String(raw?.rationale || '').trim(),
          };
        })
        .filter((entry) => entry !== null)
    const approvalFrictionRecommendations = readList(workspaceOperationalMemory, 'approval_friction_recommendations')
        .map((entry) => {
          const raw = entry as RawApprovalFrictionEntry;
          const executor = String(raw?.executor || '').trim().toLowerCase();
          if (!executor) {
            return null;
          }
          return {
            executor,
            kind: String(raw?.kind || 'general').trim() || 'general',
            subtype: String(raw?.subtype || 'general').trim() || 'general',
            pending_count: Math.max(0, Number(raw?.pending_count || 0)),
            rejected_count: Math.max(0, Number(raw?.rejected_count || 0)),
            high_risk_count: Math.max(0, Number(raw?.high_risk_count || 0)),
            permission_count: Math.max(0, Number(raw?.permission_count || 0)),
            confidence: this.normalizeConfidence(raw?.confidence),
            rationale: String(raw?.rationale || '').trim(),
          };
        })
        .filter((entry) => entry !== null)

    const activeFocusRecord = asRecordLike(activeFocus);
    const recentArtifactRecord = asRecordLike(recentArtifact);
    const continuityRecord = asRecordLike(continuityRecommendation);

    const context: WorkflowWorkspaceContext = {
      profile_summary: readString(metadata, 'workspace_profile_summary') || null,
      operational_summary: readString(metadata, 'workspace_operational_memory_summary') || null,
      profile_notes: readList(metadata, 'workspace_profile_notes').map((note) => String(note)),
      operational_notes: readList(metadata, 'workspace_operational_notes').map((note) => String(note)),
      active_focus: activeFocusRecord
        ? {
            summary: String(readString(activeFocusRecord, 'summary') || readString(activeFocusRecord, 'short_id') || 'Foco running').trim(),
            executor: readString(activeFocusRecord, 'executor') || null,
            status: readString(activeFocusRecord, 'status') || null,
          }
        : null,
      recent_artifact: recentArtifactRecord
        ? {
            name: String(readString(recentArtifactRecord, 'name') || 'recent-delivery').trim(),
            kind: readString(recentArtifactRecord, 'kind') || null,
            summary: readString(recentArtifactRecord, 'summary') || null,
          }
        : null,
      continuity_recommendation: continuityRecord
        ? {
            label: String(readString(continuityRecord, 'label') || 'Continue from the current context').trim(),
            reason: String(readString(continuityRecord, 'reason') || 'Recent operational context found.').trim(),
            executor: readString(continuityRecord, 'executor') || null,
          }
        : null,
      workflow_executor_recommendations: workflowExecutorRecommendations,
      workflow_stage_executor_recommendations: workflowStageExecutorRecommendations,
      workflow_friction_recommendations: workflowFrictionRecommendations,
      approval_friction_recommendations: approvalFrictionRecommendations,
    };

    const hasSignal = Boolean(
      context.profile_summary
      || context.operational_summary
      || context.profile_notes.length > 0
      || context.operational_notes.length > 0
      || context.active_focus
      || context.recent_artifact
      || context.continuity_recommendation
      || workflowExecutorRecommendations.length > 0
      || workflowStageExecutorRecommendations.length > 0
      || workflowFrictionRecommendations.length > 0
      || approvalFrictionRecommendations.length > 0,
    );

    return hasSignal ? context : null;
  }

  private normalizeWorkflowKind(input: unknown): WorkflowKind | null {
    const normalized = String(input || '').trim().toLowerCase();
    if (normalized === 'review' || normalized === 'ship' || normalized === 'research') {
      return normalized;
    }
    return null;
  }

  private normalizeConfidence(input: unknown): 'low' | 'medium' | 'high' {
    const normalized = String(input || '').trim().toLowerCase();
    if (normalized === 'high' || normalized === 'medium') {
      return normalized;
    }
    return 'low';
  }
}
