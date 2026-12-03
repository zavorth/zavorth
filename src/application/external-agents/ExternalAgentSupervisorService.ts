import path from 'path';
import { InterjectionQueue } from '../../domain/execution/infrastructure/agent/InterjectionQueue.js';
import { isPathWithinWorkspace } from '../../shared/runtime/uni/WorkspacePathContainment.js';
import type {
  ExternalAgentHarnessAdapter,
  HarnessSessionEvent,
  HarnessSessionInput,
} from '../../shared/infrastructure/external-agents/harness/ExternalAgentHarnessAdapter.js';
import { ApprovalPostureResolver } from '../../domain/governance/posture/ApprovalPostureResolver.js';

export type ExternalAgentSupervisorOptions = {
  maxExecutionTimeMs?: number;
  workspaceRoot: string;
  allowedWorkspaces?: string[];
  governanceConstitutionPrefix?: string;
};

export type SupervisedSessionReport = {
  sessionId: string;
  totalEvents: number;
  interjectionsDelivered: number;
  toolCallsIntercepted: number;
  toolCallsBlocked: number;
  status: 'completed' | 'timeout' | 'interrupted' | 'boundary_violation';
  durationMs: number;
  boundaryViolations: string[];
};

export const DEFAULT_GOVERNANCE_CONSTITUTION = [
  '=== ZAVORTH ACTIVE GOVERNANCE CONSTITUTION ===',
  '1. You operate under Zavorth Active Governance Supervision.',
  '2. All file modifications and command executions are intercepted and validated.',
  '3. Operations touching files outside the declared workspace root will be rejected.',
  '4. Permanently blocked capabilities (raw secrets, policy bypass, disk formatting) are forbidden.',
  '5. Obey mid-flight interjection directives immediately upon receipt.',
  '================================================',
].join('\n');

/**
 * Enterprise Application Service: External Agent Supervisor.
 * Actively supervises external agents through pre-flight constitution injection,
 * real-time mid-flight interjections, workspace boundary enforcement,
 * and fail-closed posture checks.
 */
export class ExternalAgentSupervisorService {
  private readonly maxExecutionTimeMs: number;
  private readonly workspaceRoot: string;
  private readonly allowedWorkspaces: string[];
  private readonly constitutionPrefix: string;

  public constructor(options: ExternalAgentSupervisorOptions) {
    this.maxExecutionTimeMs = options.maxExecutionTimeMs || 300_000; // 5 minutes default
    this.workspaceRoot = path.resolve(options.workspaceRoot);
    this.allowedWorkspaces = (options.allowedWorkspaces || [this.workspaceRoot]).map((w) => path.resolve(w));
    this.constitutionPrefix = options.governanceConstitutionPrefix || DEFAULT_GOVERNANCE_CONSTITUTION;
  }

  /**
   * Prepares supervised session input with pre-flight steering and constitution prepended.
   */
  public prepareSupervisedInput(rawInput: {
    sessionId: string;
    prompt: string;
    workspaceRoot?: string;
  }): HarnessSessionInput {
    const activeWorkspace = path.resolve(rawInput.workspaceRoot || this.workspaceRoot);

    // Collect any pending interjections
    const pendingInterjections = InterjectionQueue.hasPending()
      ? InterjectionQueue.dequeueAll().map((i) => i.text)
      : [];

    const enrichedPrompt = [
      this.constitutionPrefix,
      '',
      rawInput.prompt,
    ].join('\n');

    return {
      sessionId: rawInput.sessionId,
      prompt: enrichedPrompt,
      workspaceRoot: activeWorkspace,
      timeoutMs: this.maxExecutionTimeMs,
      steeringDirectives: pendingInterjections,
    };
  }

  /**
   * Verifies if a given file path or operation stays within declared workspace boundaries.
   */
  public validateWorkspaceBoundary(targetPath: string): { allowed: boolean; reason?: string } {
    // The target may be expressed in another host's path style (for example a
    // Windows path reaching a Linux gateway), so containment cannot depend on
    // the evaluating host OS.
    const isWithin = this.allowedWorkspaces.some((ws) => isPathWithinWorkspace(targetPath, ws));

    if (!isWithin) {
      return {
        allowed: false,
        reason: `Target path "${targetPath}" violates workspace boundary (outside ${this.workspaceRoot}).`,
      };
    }

    return { allowed: true };
  }

  /**
   * Runs an external agent session under active supervision.
   */
  public async *superviseSession(
    adapter: ExternalAgentHarnessAdapter,
    rawInput: { sessionId: string; prompt: string; workspaceRoot?: string },
  ): AsyncIterable<HarnessSessionEvent> {
    const input = this.prepareSupervisedInput(rawInput);
    const startTime = Date.now();

    for await (const event of adapter.runSession(input)) {
      // Check execution timeout
      if (Date.now() - startTime > this.maxExecutionTimeMs) {
        yield {
          kind: 'status',
          status: 'failed',
          message: `Session terminated: exceeded max execution time (${this.maxExecutionTimeMs}ms).`,
          timestampIso: new Date().toISOString(),
        };
        break;
      }

      // Mid-flight interjection check
      if (InterjectionQueue.hasPending()) {
        const interjections = InterjectionQueue.dequeueAll();
        for (const item of interjections) {
          yield {
            kind: 'thought',
            thought: `[SUPERVISOR INTERJECTION from ${item.source}]: ${item.text}`,
            timestampIso: new Date().toISOString(),
          };
        }
      }

      // Intercept tool calls
      if (event.kind === 'tool_call') {
        const posture = ApprovalPostureResolver.resolve({
          toolName: event.toolName,
          currentTimeIso: new Date().toISOString(),
        });

        if (posture.decision === 'blocked') {
          yield {
            kind: 'tool_result',
            toolCallId: event.toolCallId,
            toolName: event.toolName,
            result: {
              ok: false,
              blocked: true,
              reason: `Blocked by Zavorth Supervisor [${posture.source}]: ${posture.reason}`,
            },
            timestampIso: new Date().toISOString(),
          };
          continue;
        }
      }

      yield event;
    }
  }
}
