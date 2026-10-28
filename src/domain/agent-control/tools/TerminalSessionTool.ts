/**
 * TerminalSessionTool — native high-danger tool for governed shell execution
 * confined to the session's WorkspaceBinding.
 *
 * Execution pipeline (every run, no exceptions):
 * 1. Mandatory pre-execution evaluation through the SandboxedPathEnforcer:
 *    ephemeral sessions are structurally blocked with ZERO child_process
 *    spawn; unbound sessions are refused; blocklist hits are refused; cwd
 *    escapes are blocked when allowEscape is false and submitted to the
 *    AgentActionBarrier HITL (Ed25519 receipt with the canonical
 *    actionDigest) when allowEscape is true.
 * 2. The approved plan spawns through the WorkspaceBoundTerminalRuntime,
 *    which registers the pid in the PhysicalProcessPreemptor under the
 *    admission signal — takeWheel() physically kills the tree in <= 10ms.
 * 3. Lifecycle events flow through the runtime into the event bus and the
 *    durable journal (fire-and-forget).
 * 4. A bounded wait force-kills the registered process on timeout.
 */

import { z } from 'zod';
import type {
  IZavorthTool,
  ToolExecutionResult,
} from '../../ecosystem/tool-runtime/types/IZavorthTool.js';
import type {
  SandboxPathVerdict,
  SandboxedPathEnforcer,
} from '../../workspace/SandboxedPathEnforcer.js';
import type { WorkspaceEscapePayload } from '../../workspace/types.js';
import type {
  WorkspaceBoundTerminalRuntime,
  WorkspaceTerminalExitInfo,
  WorkspaceTerminalHandle,
} from '../../../infrastructure/execution/WorkspaceBoundTerminalRuntime.js';
import type { PhysicalProcessPreemptor } from '../../../infrastructure/execution/PhysicalProcessPreemptor.js';
import { extractSessionId } from './ProcessControlTool.js';

export const terminalSessionSchema = z.object({
  command: z
    .string()
    .min(1)
    .describe('Shell command or script line to execute (run through the system shell).'),
  cwd: z
    .string()
    .optional()
    .describe('Working directory relative to the workspace root or absolute inside it. Defaults to the workspace root.'),
  timeoutMs: z
    .number()
    .int()
    .positive()
    .max(120_000)
    .default(30_000)
    .describe('Maximum execution time in milliseconds (default 30000, maximum 120000); the process is force-killed on expiry.'),
  allowEscape: z
    .boolean()
    .default(false)
    .describe('When false (default), out-of-workspace working directories are blocked immediately; when true, the escape is submitted to the human barrier for approval.'),
  sessionId: z
    .string()
    .min(1)
    .optional()
    .describe('Session whose workspace jail governs the execution. Defaults to the active session from the execution context.'),
});

export interface TerminalSessionToolOptions {
  enforcer: SandboxedPathEnforcer;
  runtime: WorkspaceBoundTerminalRuntime;
  preemptor: PhysicalProcessPreemptor;
}

export class TerminalSessionTool implements IZavorthTool {
  public readonly name = 'terminal.session';
  public readonly description =
    'Executes a governed shell command inside the session\'s jailed workspace. Ephemeral sessions and '
    + 'out-of-workspace escapes are structurally refused (escapes may be routed to human approval when '
    + 'allowEscape is true). Every spawned process is preemptable via take-the-wheel.';

  public readonly schema = terminalSessionSchema;
  public readonly category = 'OS' as const;
  /** Closed danger typing: shell execution is dangerous by definition. */
  public readonly dangerLevel = 'dangerous' as const;
  public readonly requiresPermission = true;

  private readonly enforcer: SandboxedPathEnforcer;
  private readonly runtime: WorkspaceBoundTerminalRuntime;
  private readonly preemptor: PhysicalProcessPreemptor;

  constructor(options: TerminalSessionToolOptions) {
    this.enforcer = options.enforcer;
    this.runtime = options.runtime;
    this.preemptor = options.preemptor;
  }

  public async execute(
    params: Record<string, unknown>,
    context?: Record<string, unknown>,
  ): Promise<ToolExecutionResult> {
    const parsed = terminalSessionSchema.safeParse(params);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues.map((issue) => issue.message).join('; ') };
    }
    const sessionId = parsed.data.sessionId ?? extractSessionId(context);
    if (!sessionId) {
      return { success: false, error: 'A sessionId must be provided in the execution context.' };
    }

    // 1. Mandatory pre-execution evaluation (escape admission only when the
    // caller explicitly allowed it).
    const verdict = await this.enforcer.evaluate(sessionId, 'command', parsed.data.cwd, {
      admitEscapes: parsed.data.allowEscape,
    });
    const gate = this.interpretVerdict(verdict);
    if (!gate.ok) {
      return (gate as { ok: false; result: ToolExecutionResult }).result;
    }

    // 2. Jailed spawn through the bound runtime.
    let handle: WorkspaceTerminalHandle;
    try {
      handle = await this.runtime.spawn({
        sessionId,
        command: parsed.data.command,
        cwd: parsed.data.cwd,
        shell: true,
        preAdmittedEscape: gate.preAdmittedEscape,
      });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      return { success: false, error: `Terminal spawn refused: ${reason}` };
    }

    // 3. Bounded wait with force-kill on expiry.
    let timedOut = false;
    const exit = await this.awaitExit(handle, parsed.data.timeoutMs, sessionId, () => {
      timedOut = true;
    });

    return {
      success: exit.code === 0,
      message: `Terminal process ${handle.pid ?? 'unknown'} finished in ${exit.durationMs}ms.`,
      data: {
        pid: handle.pid,
        cwd: handle.cwd,
        exitCode: exit.code,
        signal: exit.signal ?? null,
        durationMs: exit.durationMs,
        interrupted: exit.interrupted,
        timedOut,
        dangerLevel: 'dangerous',
      },
      error: exit.code !== 0 ? `Process exited with code ${exit.code}.` : undefined,
    };
  }

  /** Maps an enforcer verdict to a gate outcome (proceed or structured refusal). */
  private interpretVerdict(
    verdict: SandboxPathVerdict,
  ): {
    ok: true;
    preAdmittedEscape?: WorkspaceEscapePayload['approvalDescriptor'];
  } | { ok: false; result: ToolExecutionResult } {
    switch (verdict.verdict) {
      case 'ALLOWED':
        return { ok: true };
      case 'BLOCKED_UNBOUND':
        return {
          ok: false,
          result: { success: false, error: 'Execution refused: the session is not bound to a workspace.' },
        };
      case 'BLOCKED_EPHEMERAL':
        return {
          ok: false,
          result: {
            success: false,
            error: 'Execution refused: the session is ephemeral (conversation-only); terminal spawn is structurally forbidden.',
          },
        };
      case 'BLOCKED_BY_POLICY':
        return {
          ok: false,
          result: {
            success: false,
            error: `Execution refused: blocked by workspace policy rule "${verdict.ruleId}".`,
          },
        };
      case 'ESCAPE_BLOCKED':
        return {
          ok: false,
          result: {
            success: false,
            error: 'Execution refused: the requested working directory is outside the workspace (fail-closed).',
          },
        };
      case 'ESCAPE_ADMITTED':
        if (verdict.decision !== 'approved') {
          return {
            ok: false,
            result: {
              success: false,
              error: `Execution refused: the human gatekeeper ${verdict.decision} the workspace escape.`,
              data: {
                hitl: {
                  decision: verdict.decision,
                  denialCount: verdict.denialCount ?? null,
                  circuitBreakerTripped: verdict.circuitBreakerTripped ?? false,
                },
              },
            },
          };
        }
        return { ok: true, preAdmittedEscape: verdict.escape.approvalDescriptor };
    }
  }

  /** Bounded exit wait: force-kills the registered process when time expires. */
  private async awaitExit(
    handle: WorkspaceTerminalHandle,
    timeoutMs: number,
    sessionId: string,
    onTimeout: () => void,
  ): Promise<WorkspaceTerminalExitInfo> {
    let timer: NodeJS.Timeout | undefined;
    const timeoutPromise = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), timeoutMs);
    });
    const outcome = await Promise.race([
      handle.exit.then((info) => ({ kind: 'exit' as const, info })),
      timeoutPromise.then(() => ({ kind: 'timeout' as const })),
    ]);
    clearTimeout(timer);
    if (outcome.kind === 'exit') {
      return outcome.info;
    }
    onTimeout();
    if (handle.pid !== null) {
      this.preemptor.terminate(handle.pid, sessionId, true);
    }
    return handle.exit;
  }
}
