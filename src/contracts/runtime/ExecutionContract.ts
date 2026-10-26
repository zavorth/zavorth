import { ArtifactInput } from '../core/ArtifactContract.js';

/**
 * Execution isolation requirement declared by the producer of an
 * ExecutionRequest. Isolation is a harness/execution-tools concern: it exists
 * to protect the host when Zavorth runs arbitrary code (Python, Bash,
 * scripts, system tools). It is NEVER derived from the transport surface that
 * happened to deliver the request.
 */
export type ExecutionIsolationRequirement = 'none' | 'container' | 'microvm';

export type ExecutionIsolation = {
  /** Producer-declared requirement. Absent means unknown, which fails closed. */
  requirement?: ExecutionIsolationRequirement;
  /** Provenance, e.g. 'ingress:api' | 'tool:shell' | 'operator-override'. */
  basis?: string;
};

export interface ExecutionRequest {
  execution_id: string;
  task_id: string;
  executor: string;
  workspace: string;
  objective: string;
  instructions: string[];
  allowed_paths: string[];
  blocked_paths: string[];
  allowed_commands: string[];
  blocked_commands: string[];
  timeout_seconds: number;
  dry_run: boolean;
  requires_backup: boolean;
  metadata: Record<string, unknown>;
  /**
   * Cooperative cancellation for in-flight commands. Runtime-only: never
   * serialized into receipts, logs, or telemetry payloads.
   */
  signal?: AbortSignal | null;
}

export interface ExecutionTiming {
  startedAt: string;
  finishedAt: string;
  durationMs: number;
}

export interface ExecutionResult {
  execution_id: string;
  task_id: string;
  executor: string;
  success: boolean;
  started_at: string;
  finished_at: string;
  timing?: ExecutionTiming;
  actions_executed: string[];
  files_read: string[];
  files_written: string[];
  files_deleted: string[];
  commands_executed: string[];
  stdout: string | null;
  stderr: string | null;
  diff_summary: string | null;
  artifacts: ArtifactInput[];
  rollback_available: boolean;
  error_code: string | null;
  error_message: string | null;
  metadata: Record<string, unknown>;
}
