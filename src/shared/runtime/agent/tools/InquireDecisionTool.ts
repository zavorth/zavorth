/**
 * Inquire decision tool (ask_user).
 *
 * The native tool that gives the LLM the prerogative to ask the operator
 * structured questions during a turn. The LLM formulates the inquiry with
 * as many questions and options as the context calls for (rule 21); the
 * turn suspends cleanly until the operator responds; the typed
 * InquiryDecisionResult flows back without hallucination.
 */

import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import {
  InquiryPromptEntityZod,
  type InquiryDecisionResult,
  type InquiryPromptEntity,
} from '../../../../domain/surface/interaction/index.js';
import type { ToolDefinition } from '../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import {
  InteractiveInquiryCoordinator,
  InquiryLeaseBridge,
  type InquiryLeaseOutcome,
} from '../../../../application/interaction/index.js';
import { ClarificationDecisionStore } from '../../../../domain/memory/application/ClarificationDecisionStore.js';
import { logger } from '../../../../logger.js';

const INQUIRE_DECISION_TOOL_NAME = 'ask_user';

const AskUserArgsZod = z.object({
  title: z.string().min(1),
  purpose: z.enum(['approval', 'batch_permissions', 'clarification', 'solution_picker', 'custom_config']),
  description: z.string().optional(),
  timeoutMs: z.number().int().min(5000).max(600000).default(120000),
  allowDefer: z.boolean().default(true),
  questions: z.array(z.object({
    id: z.string().min(1),
    question: z.string().min(1),
    isMultiSelect: z.boolean().default(false),
    options: z.array(z.object({
      id: z.string().min(1),
      label: z.string().min(1),
      description: z.string().optional(),
      isRecommended: z.boolean().optional(),
      toolName: z.string().optional(),
      riskLevel: z.enum(['safe', 'low', 'medium', 'high', 'critical']).optional(),
      suggestedDurationMinutes: z.number().int().min(1).optional(),
    })).min(0),
    allowWriteIn: z.boolean().default(false),
    writeInPlaceholder: z.string().optional(),
  })).min(1),
});

export type AskUserArgs = z.infer<typeof AskUserArgsZod>;

export type AskUserResult = {
  promptId: string;
  status: InquiryDecisionResult['status'];
  answers: Array<{
    questionId: string;
    selectedOptionIds: string[];
    writeInText?: string;
  }>;
  lease?: {
    leaseId: string;
    durationMinutes: number;
    postureWarning: string | null;
  } | null;
  writeInText: string | null;
  reason: string;
};

export interface InquireDecisionToolDeps {
  coordinator?: InteractiveInquiryCoordinator;
  leaseBridge?: InquiryLeaseBridge;
  subjectId?: string;
  workspaceId?: string;
  autonomyLevel?: string;
  postureCeilingMinutes?: number | null;
  workspaceRoot?: string;
  now?: () => Date;
}

function buildPrompt(args: AskUserArgs, correlationId: string): InquiryPromptEntity {
  return {
    id: `inquiry-${randomUUID()}`,
    correlationId,
    purpose: args.purpose,
    title: args.title,
    ...(args.description ? { description: args.description } : {}),
    questions: args.questions.map((q) => ({
      id: q.id,
      question: q.question,
      isMultiSelect: q.isMultiSelect,
      options: q.options.map((o) => ({
        id: o.id,
        label: o.label,
        ...(o.description ? { description: o.description } : {}),
        ...(o.isRecommended !== undefined ? { isRecommended: o.isRecommended } : {}),
        ...(o.toolName
          ? {
              actionPayload: {
                toolName: o.toolName,
                ...(o.riskLevel ? { riskLevel: o.riskLevel } : {}),
                ...(o.suggestedDurationMinutes ? { suggestedDurationMinutes: o.suggestedDurationMinutes } : {}),
              },
            }
          : {}),
      })),
      allowWriteIn: q.allowWriteIn,
      ...(q.writeInPlaceholder ? { writeInPlaceholder: q.writeInPlaceholder } : {}),
    })),
    timeoutMs: args.timeoutMs,
    allowDefer: args.allowDefer,
  };
}

export function createInquireDecisionToolDefinition(): ToolDefinition {
  return {
    name: INQUIRE_DECISION_TOOL_NAME,
    description:
      'Ask the operator a structured question with selectable options. Use when you need clarification, approval with specific parameters, or a decision among multiple approaches. The turn pauses until the operator answers.',
    category: 'governance',
    dangerLevel: 'info',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short headline for the inquiry' },
        purpose: {
          type: 'string',
          enum: ['approval', 'batch_permissions', 'clarification', 'solution_picker', 'custom_config'],
          description: 'Why you are asking',
        },
        description: { type: 'string', description: 'Optional context for the operator' },
        timeoutMs: { type: 'number', description: 'How long to wait (ms, 5000-600000, default 120000)' },
        allowDefer: { type: 'boolean', description: 'Whether to show a Defer button (default true)' },
        questions: {
          type: 'array',
          description:
            'Questions to ask. Each question: {id, question, isMultiSelect, options: [{id, label, description?, isRecommended?, toolName?, riskLevel?, suggestedDurationMinutes?}], allowWriteIn, writeInPlaceholder?}',
        },
      },
      required: ['title', 'purpose', 'questions'],
    },
  };
}

export class InquireDecisionTool {
  public readonly name = INQUIRE_DECISION_TOOL_NAME;
  public readonly definition = createInquireDecisionToolDefinition();
  private readonly deps: InquireDecisionToolDeps;
  private readonly coordinator: InteractiveInquiryCoordinator;

  constructor(deps: InquireDecisionToolDeps = {}) {
    this.deps = deps;
    const leaseBridge =
      deps.leaseBridge ??
      new InquiryLeaseBridge({
        vault: { createLease: () => undefined },
        harness: {
          recordDecisionReceipt: (params) => ({
            receiptId: `receipt-${randomUUID()}`,
            approvalId: params.approvalId,
            target: params.actionName,
            choice: params.choice,
            scope: params.scope,
            resolvedBy: params.resolvedBy,
            resolvedAt: (deps.now ?? (() => new Date))().toISOString(),
          }),
        },
        now: deps.now,
      });
    this.coordinator = deps.coordinator ?? new InteractiveInquiryCoordinator({ leaseBridge, now: deps.now });
  }

  public async execute(rawArgs: unknown, correlationId: string): Promise<AskUserResult> {
    const parsed = AskUserArgsZod.safeParse(rawArgs);
    if (!parsed.success) {
      throw new Error(
        `Invalid ask_user arguments: ${parsed.error.issues
          .map((issue: { path: ReadonlyArray<string | number | symbol>; message: string }) =>
            `${String(issue.path.join('.'))}: ${issue.message}`)
          .join('; ')}`,
      );
    }
    const args = parsed.data;
    const prompt = buildPrompt(args, correlationId);
    const promptParse = InquiryPromptEntityZod.safeParse(prompt);
    if (!promptParse.success) {
      throw new Error(`Generated inquiry prompt failed validation: ${promptParse.error.issues.map((i) => i.message).join('; ')}`);
    }

    const openResult = this.coordinator.open(prompt);
    if (!openResult.opened) {
      return {
        promptId: prompt.id,
        status: 'cancelled',
        answers: [],
        lease: null,
        writeInText: null,
        reason: openResult.reason,
      };
    }

    const decision = await this.coordinator.awaitDecision(prompt.id);
    if (decision.answers.length > 0 && this.deps.workspaceRoot) {
      try {
        new ClarificationDecisionStore(this.deps.workspaceRoot).saveDecision({
          topic: args.title,
          questions: decision.answers.map((answer) => ({
            prompt: args.questions.find((q) => q.id === answer.questionId)?.question ?? answer.questionId,
            answer: answer.writeInText || answer.selectedOptionIds.join(', ') || decision.status,
          })),
        });
      } catch (error: unknown) {
        logger.warn('[InquireDecisionTool] Non-blocking clarification persistence failed', error);
      }
    }
    const lease = this.coordinator.getLease(prompt.id) ?? undefined;
    return this.toResult(decision, lease);
  }

  public resolveFromOutside(params: {
    promptId: string;
    selectedOptionIds: Record<string, string[]>;
    writeInTexts: Record<string, string>;
  }): AskUserResult {
    const resolution = this.coordinator.resolveDecision({
      ...params,
      subjectId: this.deps.subjectId ?? 'operator',
      workspaceId: this.deps.workspaceId ?? 'default',
      autonomyLevel: this.deps.autonomyLevel ?? 'balanced',
      postureCeilingMinutes: this.deps.postureCeilingMinutes ?? null,
    });
    return this.toResult(resolution.decision, resolution.lease);
  }

  public deferFromOutside(promptId: string): AskUserResult {
    const resolution = this.coordinator.deferDecision(promptId);
    return this.toResult(resolution.decision);
  }

  private toResult(decision: InquiryDecisionResult, lease?: InquiryLeaseOutcome | null): AskUserResult {
    const writeInText = decision.answers.map((a) => a.writeInText).find((t) => t !== undefined) ?? null;
    return {
      promptId: decision.promptId,
      status: decision.status,
      answers: decision.answers.map((a) => ({
        questionId: a.questionId,
        selectedOptionIds: a.selectedOptionIds,
        ...(a.writeInText !== undefined ? { writeInText: a.writeInText } : {}),
      })),
      ...(lease
        ? {
            lease: {
              leaseId: lease.leaseId ?? '',
              durationMinutes: lease.durationMinutes ?? 0,
              postureWarning: lease.postureWarning,
            },
          }
        : {}),
      writeInText,
      reason:
        writeInText !== null
          ? 'Operator wrote a custom answer. Interpret the write-in text and grant the structured lease.'
          : decision.status === 'resolved'
            ? 'Operator resolved the inquiry.'
            : decision.status === 'deferred'
              ? 'Operator deferred the decision.'
              : decision.status === 'cancelled'
                ? 'Operator cancelled the inquiry.'
                : 'Inquiry timed out.',
    };
  }
}
