/**
 * PTC interpreter facade.
 *
 * Version 1 keeps its original parser, reference semantics, result shape and
 * fail-fast runner. Version 2 is dispatched to a separate strict parser and
 * evaluator. Both versions use the same governed tool executor and emit the
 * same `ptc.step` audit contract for real tool attempts.
 */

import { randomBytes } from 'node:crypto';
import { logger } from '../../../../logger.js';
import {
  parsePtcScript,
  DEFAULT_PTC_SCRIPT_LIMITS,
  type PtcScript,
  type PtcScriptLimits,
} from './PtcScriptParser.js';
import {
  parsePtcV2Script,
  DEFAULT_PTC_V2_LIMITS,
  PTC_V2_SCRIPT_CONTRACT_VERSION,
  type PtcV2Limits,
} from './PtcV2ScriptParser.js';
import { PtcV2Interpreter } from './PtcV2Interpreter.js';
import type {
  PtcRunResult,
  PtcStepOutcome,
  PtcToolExecutor,
} from './PtcContracts.js';
import type { SessionEventJournal } from '../sessions/SessionEventJournal.js';

export type {
  PtcRunResult,
  PtcStepOutcome,
  PtcToolExecutor,
} from './PtcContracts.js';

export interface PtcRunOptions {
  readonly executor: PtcToolExecutor;
  readonly allowedTools?: readonly string[];
  readonly eventLog?: SessionEventJournal;
  readonly sessionId?: string | null;
  /** Existing version 1 option retained for API compatibility. */
  readonly limits?: Partial<PtcScriptLimits>;
  /** Version 2 parser and runtime limits; these never alter v1 behavior. */
  readonly v2Limits?: Partial<PtcV2Limits>;
}

export class PtcInterpreter {
  private readonly limits: PtcScriptLimits;
  private readonly v2Limits: PtcV2Limits;
  private readonly v2Interpreter = new PtcV2Interpreter();

  constructor(
    limits: Partial<PtcScriptLimits> = {},
    v2Limits: Partial<PtcV2Limits> = {},
  ) {
    this.limits = { ...DEFAULT_PTC_SCRIPT_LIMITS, ...limits };
    this.v2Limits = mergeV2Limits(v2Limits);
  }

  public async run(scriptText: string, options: PtcRunOptions): Promise<PtcRunResult> {
    const runId = `ptc_${randomBytes(4).toString('hex')}`;
    if (this.isV2Script(scriptText, options)) {
      return this.runV2(scriptText, runId, options);
    }
    return this.runV1(scriptText, runId, options);
  }

  private async runV1(
    scriptText: string,
    runId: string,
    options: PtcRunOptions,
  ): Promise<PtcRunResult> {
    const parsed = parsePtcScript(scriptText, this.limits);
    if (parsed.ok === false) {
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

  private async runV2(
    scriptText: string,
    runId: string,
    options: PtcRunOptions,
  ): Promise<PtcRunResult> {
    const limits = mergeV2Limits({
      ...this.v2Limits,
      ...options.v2Limits,
    });
    const parsed = parsePtcV2Script(scriptText, limits);
    if (parsed.ok === false) {
      return { ok: false, runId, steps: [], stoppedAtStepIndex: 0, error: parsed.error };
    }

    return this.v2Interpreter.run(parsed.script, {
      executor: options.executor,
      ...(options.allowedTools ? { allowedTools: options.allowedTools } : {}),
      limits,
      runId,
      onToolAttempt: (outcome, stepIndex) => {
        this.auditStep(outcome, stepIndex, runId, options);
      },
    });
  }

  private isV2Script(scriptText: string, options: PtcRunOptions): boolean {
    const maximumConfiguredLength = Math.max(
      this.limits.maxScriptChars,
      this.v2Limits.maxScriptChars,
      options.v2Limits?.maxScriptChars ?? 0,
    );
    if (scriptText.length > maximumConfiguredLength) return false;

    try {
      const parsed: unknown = JSON.parse(scriptText);
      return isPlainObject(parsed) && parsed.version === PTC_V2_SCRIPT_CONTRACT_VERSION;
    } catch {
      return false;
    }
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
  private resolveStepArgs(
    step: PtcScript['steps'][number],
    resultsById: Map<string, string>,
  ): Record<string, unknown> | string {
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
  private auditStep(
    outcome: PtcStepOutcome,
    stepIndex: number,
    runId: string,
    options: PtcRunOptions,
  ): void {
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

function mergeV2Limits(limits: Partial<PtcV2Limits>): PtcV2Limits {
  return {
    maxScriptChars: limits.maxScriptChars ?? DEFAULT_PTC_V2_LIMITS.maxScriptChars,
    maxTopLevelSteps: limits.maxTopLevelSteps ?? DEFAULT_PTC_V2_LIMITS.maxTopLevelSteps,
    maxNodes: limits.maxNodes ?? DEFAULT_PTC_V2_LIMITS.maxNodes,
    maxDepth: limits.maxDepth ?? DEFAULT_PTC_V2_LIMITS.maxDepth,
    maxIterationsPerLoop:
      limits.maxIterationsPerLoop ?? DEFAULT_PTC_V2_LIMITS.maxIterationsPerLoop,
    maxIterations: limits.maxIterations ?? DEFAULT_PTC_V2_LIMITS.maxIterations,
    maxDispatches: limits.maxDispatches ?? DEFAULT_PTC_V2_LIMITS.maxDispatches,
    maxToolResultBytes:
      limits.maxToolResultBytes ?? DEFAULT_PTC_V2_LIMITS.maxToolResultBytes,
  };
}

function isRefObject(value: unknown): value is { $ref: string } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const entries = Object.entries(value as Record<string, unknown>);
  return entries.length === 1 && entries[0][0] === '$ref' && typeof entries[0][1] === 'string';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
