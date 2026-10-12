/**
 * ProcessControlTool — native high-danger tool for deterministic inspection
 * and termination of OS processes registered under the current session.
 *
 * Policies:
 * - list (moderate): returns the live pid inventory of the session from the
 *   PhysicalProcessPreemptor.
 * - terminate (dangerous): requires AgentActionBarrier admission (fail-closed
 *   while the human holds the wheel) and validates pid membership against the
 *   session inventory — terminating OS processes outside the session's
 *   registered tree is forbidden.
 *
 * Implements the canonical IZavorthTool contract with a strict Zod schema.
 */

import { z } from 'zod';
import type {
  IZavorthTool,
  ToolExecutionResult,
} from '../../ecosystem/tool-runtime/types/IZavorthTool.js';
import type { AgentActionBarrier } from '../AgentActionBarrier.js';
import type { PhysicalProcessPreemptor } from '../../../infrastructure/execution/PhysicalProcessPreemptor.js';

export const processControlSchema = z
  .object({
    action: z
      .enum(['list', 'terminate'])
      .describe("Action to perform: 'list' returns the session's live process ids; 'terminate' kills one of them."),
    pid: z
      .number()
      .int()
      .positive()
      .optional()
      .describe('Process id to terminate. Required when action is "terminate"; ignored when listing.'),
    force: z
      .boolean()
      .default(false)
      .describe('When true, sends SIGKILL directly instead of the cooperative SIGTERM.'),
    sessionId: z
      .string()
      .min(1)
      .optional()
      .describe('Session owning the process inventory. Defaults to the active session from the execution context.'),
  })
  .superRefine((value, ctx) => {
    if (value.action === 'terminate' && (value.pid === undefined || !Number.isFinite(value.pid))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['pid'],
        message: 'pid is required when action is "terminate".',
      });
    }
  });

export interface ProcessControlToolOptions {
  barrier: AgentActionBarrier;
  preemptor: PhysicalProcessPreemptor;
}

export class ProcessControlTool implements IZavorthTool {
  public readonly name = 'process.control';
  public readonly description =
    'Inspects and terminates OS processes registered under the current agent session. '
    + 'Listing is moderate; termination is dangerous and only allowed for session-owned pids '
    + 'while the agent holds the wheel.';

  public readonly schema = processControlSchema;
  public readonly category = 'OS' as const;
  /** Closed danger typing: the tool is dangerous-capable (terminate). */
  public readonly dangerLevel = 'dangerous' as const;
  public readonly requiresPermission = true;

  private readonly barrier: AgentActionBarrier;
  private readonly preemptor: PhysicalProcessPreemptor;

  constructor(options: ProcessControlToolOptions) {
    this.barrier = options.barrier;
    this.preemptor = options.preemptor;
  }

  public async execute(
    params: Record<string, unknown>,
    context?: Record<string, unknown>,
  ): Promise<ToolExecutionResult> {
    const parsed = processControlSchema.safeParse(params);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues.map((issue) => issue.message).join('; ') };
    }
    const sessionId = parsed.data.sessionId ?? extractSessionId(context);
    if (!sessionId) {
      return { success: false, error: 'A sessionId must be provided in the execution context.' };
    }

    if (parsed.data.action === 'list') {
      // Moderate: read-only inventory of the session's registered processes.
      return {
        success: true,
        data: {
          dangerLevel: 'moderate',
          sessionId,
          processes: this.preemptor.activePids(sessionId),
        },
      };
    }

    // Dangerous: termination requires barrier admission (fail-closed while
    // the human holds the wheel).
    const admission = await this.barrier.admit(sessionId, {
      toolName: 'process.control.terminate',
      surface: 'terminal',
    });
    if (!admission) {
      return {
        success: false,
        error: 'Termination refused: the human holds the wheel for this session (fail-closed).',
      };
    }
    admission.release();

    const terminated = this.preemptor.terminate(parsed.data.pid as number, sessionId, parsed.data.force);
    if (!terminated) {
      return {
        success: false,
        error: 'Termination refused: the pid is not registered under this session (out-of-tree kill forbidden).',
      };
    }
    return {
      success: true,
      data: {
        dangerLevel: 'dangerous',
        sessionId,
        pid: parsed.data.pid,
        forced: parsed.data.force,
      },
    };
  }
}

/** Extracts the session id from the execution context without unsafe casts. */
export function extractSessionId(context?: Record<string, unknown>): string | null {
  const raw = context?.sessionId;
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;
}
