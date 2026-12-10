/**
 * UpdateStepsTool — Agentic real-time task/step progress tool.
 *
 * Lets the LLM dynamically create and update a structured checklist of steps
 * displayed at the top of the active chat surface. Language-agnostic by design:
 * step titles, details, and summaries are authored by the LLM in whatever
 * natural language the user is speaking.
 */

import { z } from 'zod';
import { BaseTool } from './BaseTool.js';
import { logger } from '../../../logger.js';

export const stepStatusSchema = z.enum([
  'pending',
  'in_progress',
  'completed',
  'failed',
  'skipped',
]);

export type AgentStepStatus = z.infer<typeof stepStatusSchema>;

export const stepItemSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  title: z.string().trim().min(1).max(160),
  status: stepStatusSchema,
  detail: z.string().trim().max(240).optional(),
});

export type AgentStepItem = z.infer<typeof stepItemSchema>;

export const updateStepsArgsSchema = z.object({
  steps: z.array(stepItemSchema).min(1).max(15),
  summary: z.string().trim().max(280).optional(),
  sessionId: z.string().trim().min(1).optional(),
});

export interface NormalizedStepItem {
  readonly id: string;
  readonly title: string;
  readonly status: AgentStepStatus;
  readonly detail?: string;
}

export interface UpdateStepsReceipt {
  readonly ok: boolean;
  readonly sessionId: string;
  readonly steps: readonly NormalizedStepItem[];
  readonly summary?: string;
  readonly completedCount: number;
  readonly totalCount: number;
  readonly allTerminal: boolean;
  readonly updatedAt: number;
}

export type UpdateStepsListener = (receipt: UpdateStepsReceipt) => void;

const stepUpdateListeners = new Set<UpdateStepsListener>();

/** Subscribes a runtime or gateway listener to live `update_steps` receipts across sessions. */
export function subscribeStepUpdates(listener: UpdateStepsListener): () => void {
  stepUpdateListeners.add(listener);
  return () => {
    stepUpdateListeners.delete(listener);
  };
}

export class UpdateStepsTool extends BaseTool {
  public readonly name = 'update_steps';
  public readonly description =
    'Creates or updates the live step-by-step task checklist shown at the top of the user chat. ' +
    'Use proactively for multi-step tasks (3+ distinct steps) and update step statuses in real time ' +
    '(pending, in_progress, completed, failed, skipped). Write all step titles and summary in the ' +
    'exact natural language the user is using. Skip for simple 1-turn questions.';

  public readonly parameters = {
    type: 'object' as const,
    properties: {
      steps: {
        type: 'array',
        description:
          'Ordered list of 1 to 15 concise steps in the user language. Mark active step in_progress.',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'Optional stable identifier for the step.' },
            title: { type: 'string', description: 'Short imperative step title in the user language.' },
            status: {
              type: 'string',
              enum: ['pending', 'in_progress', 'completed', 'failed', 'skipped'],
              description: 'Current execution status of the step.',
            },
            detail: { type: 'string', description: 'Optional short contextual detail for this step.' },
          },
          required: ['title', 'status'],
        },
      },
      summary: {
        type: 'string',
        description: 'Optional concise status line summarizing current progress or latest milestone.',
      },
      sessionId: {
        type: 'string',
        description: 'Optional session identifier; defaults to the active session.',
      },
    },
    required: ['steps'],
  };

  private readonly onUpdate?: UpdateStepsListener;

  constructor(onUpdate?: UpdateStepsListener) {
    super();
    this.onUpdate = onUpdate;
  }

  public async execute(
    args: Record<string, unknown>,
    context?: Record<string, unknown>,
  ): Promise<string> {
    const parsed = updateStepsArgsSchema.safeParse(args);
    if (!parsed.success) {
      return JSON.stringify({
        ok: false,
        error: `Invalid update_steps payload: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
      });
    }

    const ctxSessionId =
      context && typeof context.sessionId === 'string' && context.sessionId.trim().length > 0
        ? context.sessionId.trim()
        : undefined;
    const sessionId = parsed.data.sessionId ?? ctxSessionId ?? 'default-session';

    const steps: NormalizedStepItem[] = parsed.data.steps.map((step, index) => ({
      id: step.id ?? `step-${index + 1}`,
      title: step.title,
      status: step.status,
      ...(step.detail ? { detail: step.detail } : {}),
    }));

    const completedCount = steps.filter((s) => s.status === 'completed').length;
    const allTerminal = steps.every(
      (s) => s.status === 'completed' || s.status === 'failed' || s.status === 'skipped',
    );

    const receipt: UpdateStepsReceipt = {
      ok: true,
      sessionId,
      steps,
      ...(parsed.data.summary ? { summary: parsed.data.summary } : {}),
      completedCount,
      totalCount: steps.length,
      allTerminal,
      updatedAt: Date.now(),
    };

    if (this.onUpdate) {
      try {
        this.onUpdate(receipt);
      } catch (error) { logger.debug('Listener failures must never break tool execution.', error); }
    }

    for (const listener of stepUpdateListeners) {
      try {
        listener(receipt);
      } catch (error) { logger.debug('Runtime subscriber failures must never break tool execution.', error); }
    }

    return JSON.stringify(receipt);
  }
}
