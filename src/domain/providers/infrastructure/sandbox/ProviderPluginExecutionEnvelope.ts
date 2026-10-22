/**
 * The execution envelope of a provider plugin session.
 *
 * The session is not a private mechanism: it is an execution of the platform,
 * described with the platform's own contract. The request says what the
 * plugin may touch (the isolation it declared, the paths, the command, the
 * timeout) and the receipt says what ran.
 */

import type { ExecutionRequest, ExecutionResult } from '../../../../contracts/runtime/ExecutionContract.js';
import { PROVIDER_PLUGIN_PROTOCOL_VERSION } from '../../../../contracts/providers/ProviderPluginProtocolContract.js';

export type ProviderPluginExecutionEnvelope = {
  providerId: string;
  pluginPath: string;
  pluginDir: string;
  isolation: ExecutionRequest['metadata']['isolation'];
  timeoutMs: number;
  /** The executor that served the session, recorded in the receipt. */
  executorId: string | null;
  /** Whether that executor satisfies the declared requirement. */
  requirementSatisfied: boolean;
};

export function buildProviderPluginExecutionRequest(
  envelope: ProviderPluginExecutionEnvelope,
): ExecutionRequest {
  return {
    execution_id: `provider-plugin-${envelope.providerId}`,
    task_id: `provider-plugin:${envelope.providerId}`,
    executor: 'provider-plugin',
    workspace: envelope.pluginDir,
    objective: 'Serve the provider plugin protocol session',
    instructions: [],
    allowed_paths: [envelope.pluginDir],
    blocked_paths: [],
    allowed_commands: [envelope.pluginPath],
    blocked_commands: [],
    timeout_seconds: Math.ceil(envelope.timeoutMs / 1000),
    dry_run: false,
    requires_backup: false,
    metadata: {
      isolation: envelope.isolation,
      providerId: envelope.providerId,
      protocol: PROVIDER_PLUGIN_PROTOCOL_VERSION,
    },
  };
}

export function buildProviderPluginExecutionResult(input: {
  envelope: ProviderPluginExecutionEnvelope;
  success: boolean;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  exitCode: number | null;
  stderr: string | null;
}): ExecutionResult {
  return {
    execution_id: `provider-plugin-${input.envelope.providerId}`,
    task_id: `provider-plugin:${input.envelope.providerId}`,
    executor: 'provider-plugin',
    success: input.success,
    started_at: input.startedAt,
    finished_at: input.finishedAt,
    timing: {
      startedAt: input.startedAt,
      finishedAt: input.finishedAt,
      durationMs: input.durationMs,
    },
    actions_executed: [],
    files_read: [],
    files_written: [],
    files_deleted: [],
    commands_executed: [input.envelope.pluginPath],
    stdout: null,
    stderr: input.stderr,
    diff_summary: null,
    artifacts: [],
    rollback_available: false,
    error_code: input.success ? null : 'provider_plugin_session_failed',
    error_message: input.errorMessage,
    metadata: {
      providerId: input.envelope.providerId,
      protocol: PROVIDER_PLUGIN_PROTOCOL_VERSION,
      exitCode: input.exitCode,
      isolation: input.envelope.isolation,
      executor: input.envelope.executorId ?? 'unknown',
      requirementSatisfied: input.envelope.requirementSatisfied,
    },
  };
}
