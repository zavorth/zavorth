/**
 * PTC interpreter.
 *
 * Executes a parsed PTC script step by step through an injected tool executor
 * (the governed `ToolExecutor` seam in production). Args may embed references
 * to earlier step results as `{ "$ref": "stepId" }`. The run is sequential,
 * fail-fast, and every step leaves a `ptc.step` event in the session audit
 * log when a log and session id are bound.
 */

import { randomBytes } from 'node:crypto';
import { logger } from '../../../../logger.js';
import {
  parsePtcScript,
  DEFAULT_PTC_SCRIPT_LIMITS,
  type PtcScript,
  type PtcScriptLimits,
} from './PtcScriptParser.js';
import type { SessionEventLogService } from '../sessions/SessionEventLogService.js';

export type PtcToolExecutor = (toolName: string, args: Record<string, unknown>) => Promise<string>;

export interface PtcRunOptions {
  readonly executor: PtcToolExecutor;
  readonly allowedTools?: readonly string[];
  readonly eventLog?: SessionEventLogService;
  readonly sessionId?: string | null;
  readonly limits?: Partial<PtcScriptLimits>;
}

export interface PtcStepOutcome {
  readonly id: string;
  readonly tool: string;
  readonly ok: boolean;
  readonly result?: string;
  readonly error?: string;
  readonly durationMs: number;
}

export interface PtcRunResult {
  readonly ok: boolean;
  readonly runId: string;
  readonly steps: readonly PtcStepOutcome[];
  /** Index of the step that failed and stopped the run; null when all passed. */
  readonly stoppedAtStepIndex: number | null;
  readonly error?: string;
}

export class PtcInterpreter {
  private readonly limits: PtcScriptLimits;

  constructor(limits: Partial<PtcScriptLimits> = {}) {
    this.limits = { ...DEFAULT_PTC_SCRIPT_LIMITS, ...limits };
  }

  public async run(scriptText: string, options: PtcRunOptions): Promise<PtcRunResult> {
    const runId = `ptc_${randomBytes(4).toString('hex')}`;
    const parsed = parsePtcScript(scriptText, this.limits);
    if (!parsed.ok) {
      return { ok: false, runId, steps: [], stoppedAtStepIndex: 0, error: parsed.error };
    }

    const steps: PtcStepOutcome[] = [];
    const resultsById = new Map<string, string>();
    const allowedTools = options.allowedTools ? new Set(options.allowedTools) : null;

    for (const [stepIndex, step] of parsed.script.steps.entries()) {
      const outcome = await this.runStep(step, stepIndex, runId, {
        executor: options.executor,
        allowedTools,
        resultsById,
      });
      this.auditStep(outcome, stepIndex, runId, options);
      steps.push(outcome);

      if (!outcome.ok) {
        return { ok: false, runId, steps, stoppedAtStepIndex: stepIndex, error: outcome.error };
      }
      resultsById.set(step.id, outcome.result as string);
    }

    return { ok: true, runId, steps, stoppedAtStepIndex: null };
  }

  private async runStep(
    step: PtcScript['steps'][number],
    stepIndex: number,
    runId: string,
    context: {
      executor: PtcToolExecutor;
      allowedTools: Set<string> | null;
      resultsById: Map<string, string>;
    },
  ): Promise<PtcStepOutcome> {
    if (context.allowedTools && !context.allowedTools.has(step.tool)) {
      return {
        id: step.id,
        tool: step.tool,
        ok: false,
        error: `Tool '${step.tool}' is not in the allowed tool list for this PTC run.`,
        durationMs: 0,
      };
    }

    const resolvedArgs = this.resolveStepArgs(step, context.resultsById);
    if (typeof resolvedArgs === 'string') {
      return { id: step.id, tool: step.tool, ok: false, error: resolvedArgs, durationMs: 0 };
    }

    const startedAt = Date.now();
    try {
      const result = await context.executor(step.tool, resolvedArgs);
      return { id: step.id, tool: step.tool, ok: true, result, durationMs: Date.now() - startedAt };
    } catch (error) {
      return {
        id: step.id,
        tool: step.tool,
        ok: false,
        error: `PTC step '${step.id}' (index ${stepIndex}, run ${runId}) failed: ` +
          (error instanceof Error ? error.message : String(error)),
        durationMs: Date.now() - startedAt,
      };
    }
  }

  /** Returns the resolved args, or a plain error string when a ref is invalid. */
  private resolveStepArgs(step: PtcScript['steps'][number], resultsById: Map<string, string>): Record<string, unknown> | string {
    if (!step.args) return {};

    const resolved: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(step.args)) {
      if (!isRefObject(value)) {
        resolved[key] = value;
        continue;
      }
      const refStepId = value.$ref;
      if (!resultsById.has(refStepId)) {
        return `PTC step '${step.id}' references unknown or not-yet-executed step '${refStepId}'.`;
      }
      resolved[key] = resultsById.get(refStepId);
    }
    return resolved;
  }

  /**
   * Audit is observability: a log failure is logged with context and never
   * fails the run. Runs without a bound log/session simply leave no events.
   */
  private auditStep(outcome: PtcStepOutcome, stepIndex: number, runId: string, options: PtcRunOptions): void {
    if (!options.eventLog || !options.sessionId) return;
    try {
      options.eventLog.append(options.sessionId, {
        kind: 'ptc.step',
        runId,
        stepIndex,
        stepId: outcome.id,
        tool: outcome.tool,
        ok: outcome.ok,
        durationMs: outcome.durationMs,
        ...(outcome.error ? { error: outcome.error } : {}),
      });
    } catch (error) {
      logger.error(`PTC interpreter failed to append 'ptc.step' audit event for run '${runId}'`, error);
    }
  }
}

function isRefObject(value: unknown): value is { $ref: string } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const entries = Object.entries(value as Record<string, unknown>);
  return entries.length === 1 && entries[0][0] === '$ref' && typeof entries[0][1] === 'string';
}
