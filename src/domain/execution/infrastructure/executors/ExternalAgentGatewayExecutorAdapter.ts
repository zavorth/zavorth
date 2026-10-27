/**
 * ExternalAgentGatewayExecutorAdapter — bridges the IExecutor contract to
 * the central External Agent Gateway. Every external agent (Gemini CLI,
 * Claude Code, Codex, etc.) is reached through this single adapter; the
 * profile ID selects which agent to invoke.
 *
 * This replaces vendor-specific executor classes: instead of one class per
 * vendor, there is one adapter that resolves through the gateway registry.
 */

import type { ExecutionRequest, ExecutionResult } from '../../../../contracts/runtime/ExecutionContract.js';
import type { IExecutor } from '../../../../contracts/core/IExecutor.js';
import type {
  ZavorthExternalAgentGatewayService,
  ZavorthExternalAgentInvokeInput,
} from '../../application/ZavorthExternalAgentGatewayService.js';

export interface ExternalAgentGatewayExecutorAdapterOptions {
  readonly profileId: string;
  readonly gateway: ZavorthExternalAgentGatewayService;
  readonly executorName?: string;
  readonly timeoutMs?: number;
}

export class ExternalAgentGatewayExecutorAdapter implements IExecutor {
  public readonly name: string;

  private readonly profileId: string;
  private readonly gateway: ZavorthExternalAgentGatewayService;
  private readonly timeoutMs: number;

  constructor(options: ExternalAgentGatewayExecutorAdapterOptions) {
    this.profileId = options.profileId;
    this.gateway = options.gateway;
    this.name = options.executorName ?? `external-agent:${options.profileId}`;
    this.timeoutMs = options.timeoutMs ?? 240_000;
  }

  public async execute(request: ExecutionRequest): Promise<ExecutionResult> {
    const startedAt = new Date().toISOString();
    const prompt = buildPromptFromRequest(request);
    const invocation: ZavorthExternalAgentInvokeInput = {
      profileId: this.profileId,
      prompt,
      requestedBy: 'execution-gateway',
      approvalGranted: true,
      timeoutMs: this.timeoutMs,
    };

    const receipt = await this.gateway.invoke(invocation);
    const success = receipt.status === 'completed';
    const outputText = receipt.output?.text ?? receipt.output?.stdout ?? '';

    return {
      execution_id: request.execution_id ?? `ext-agent-${this.profileId}-${Date.now()}`,
      task_id: request.task_id,
      executor: this.name,
      success,
      started_at: startedAt,
      finished_at: new Date().toISOString(),
      actions_executed: success ? [`external-agent:${this.profileId}`] : [],
      files_read: [],
      files_written: [],
      files_deleted: [],
      commands_executed: [],
      stdout: outputText,
      stderr: success ? '' : `External agent '${this.profileId}' did not complete (status: ${receipt.status}).`,
      diff_summary: null,
      artifacts: [],
      rollback_available: false,
      error_code: success ? null : `STATUS_${String(receipt.status).toUpperCase()}`,
      error_message: success ? null : `Status: ${receipt.status}`,
      metadata: {},
    } satisfies ExecutionResult;
  }

  public async inspectSession(sessionId: string): Promise<unknown> {
    const snapshot = this.gateway.buildZavorthControlSnapshot();
    return {
      sessionId,
      state: 'COMPLETED',
      summary: `External agent '${this.profileId}' session inspected`,
      status: snapshot.summary?.latestReceiptStatus ?? 'ready',
    };
  }

  public async isAvailable(): Promise<boolean> {
    try {
      const snapshot = this.gateway.buildZavorthControlSnapshot();
      const profile = snapshot.registry?.profiles?.find((p) => p.id === this.profileId);
      return profile !== null && profile !== undefined && profile.status === 'enabled';
    } catch {
      return false;
    }
  }
}

function buildPromptFromRequest(request: ExecutionRequest): string {
  const parts: string[] = [];
  if (Array.isArray(request.instructions) && request.instructions.length > 0) {
    parts.push(request.instructions.join('\n'));
  }
  const prompt = ((request as unknown) as Record<string, unknown>).prompt;
  if (prompt) {
    parts.push(String(prompt));
  }
  if (request.task_id) {
    parts.push(`\nTask: ${request.task_id}`);
  }
  if (request.workspace) {
    parts.push(`Workspace: ${request.workspace}`);
  }
  return parts.join('\n') || 'Execute the task.';
}
