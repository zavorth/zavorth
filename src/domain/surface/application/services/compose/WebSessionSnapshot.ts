/**
 * Canonical web session snapshot view contract for the composer pipeline.
 *
 * Structural mirrors of the gateway session snapshot vocabulary published
 * by the legacy WebRealtimeService and GatewaySessionService. The legacy
 * files keep their own definitions until their owning drains land;
 * assignability is asserted by the compiler at every hand-off, so the
 * mirrors cannot drift silently.
 */
import type { ArtifactRecord } from '../../../../../contracts/core/ArtifactContract.js';
import type { WebComposerMention } from '../../../../../contracts/ui/WebComposer.js';
import type { WorkflowRunSnapshot } from '../../../../../contracts/workflow/WorkflowRunTypesContract.js';
import type { ExecutionLifecycleContextLink } from '../../../domain/contracts/context/SessionLifecycleCollaborators.js';
import type { SessionContinuitySnapshot } from '../session/SessionContinuityService.js';
import type { SessionReplaySnapshot } from '../session/SessionReplayService.js';
import type { SessionHandoffSnapshot } from '../session/SessionHandoffService.js';

type WebChatMessageRole = 'user' | 'assistant' | 'system';

export type WebChatMessage = {
  id: string;
  role: WebChatMessageRole;
  content: string;
  createdAt: string;
  taskId?: string | null;
  kind?: string | null;
  mentions?: WebComposerMention[];
};

export type GatewaySessionTaskSnapshot = {
  task_id: string;
  source: string | null;
  created_at: string | null;
  command_type: string | null;
  raw_message: string | null;
  status: string | null;
  risk_level: number | null;
  requires_approval: boolean;
  approval_status: string | null;
  executor_used: string | null;
  workspace: string | null;
  result_summary: string | null;
  error_summary: string | null;
  stdout_summary: string | null;
  stderr_summary: string | null;
  diff_summary: string | null;
  updated_at: string | null;
  pending_permission_id: string | null;
  actions_executed: Record<string, unknown>[];
  target_files: string[];
  artifacts: ArtifactRecord[];
  metadata: Record<string, unknown>;
  execution: ExecutionLifecycleContextLink | null;
};

export type GatewaySessionPermissionSnapshot = {
  permission_id: string;
  short_id: string;
  task_id: string | null;
  executor: string | null;
  kind: string | null;
  scope: string | null;
  status: string | null;
  reason: string | null;
  requested_value: string | null;
  resolved_value: string | null;
  workspace: string | null;
  updated_at: string | null;
  metadata: Record<string, unknown>;
};

export type ToolRunDiffPatch = {
  path: string | null;
  diff: string;
  summary: string | null;
};

export type ToolRunRecord = {
  runId: string;
  taskId: string | null;
  workflowRunId: string | null;
  source: string;
  executor: string | null;
  toolName: string;
  kind: string;
  status: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  workspace: string | null;
  summary: string | null;
  stdout: string | null;
  stderr: string | null;
  exitCode: number | null;
  filesTouched: string[];
  artifacts: Array<Record<string, unknown>>;
  diff: {
    summary: string | null;
    patches: ToolRunDiffPatch[];
  };
  approval: {
    required: boolean;
    status: string | null;
    permissionId: string | null;
  };
};

export type WebSessionSnapshot = {
  sessionId: string;
  chatId: string;
  messages: WebChatMessage[];
  tasks: GatewaySessionTaskSnapshot[];
  permissions: GatewaySessionPermissionSnapshot[];
  continuity: SessionContinuitySnapshot | null;
  replay: SessionReplaySnapshot | null;
  handoff: SessionHandoffSnapshot | null;
  workflowRuns: WorkflowRunSnapshot[];
  toolRuns: ToolRunRecord[];
};
