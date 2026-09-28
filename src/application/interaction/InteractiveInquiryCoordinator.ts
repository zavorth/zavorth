/**
 * Interactive inquiry coordinator (Fase 31, F31.2).
 *
 * Orchestrates the lifecycle of an inquiry prompt: open, await the
 * operator's decision (asynchronously with timeout and cancellation),
 * and resolve with a typed InquiryDecisionResult. Idempotent — the same
 * prompt cannot be opened twice; the same decision cannot be resolved twice.
 */

import { randomUUID } from 'node:crypto';
import {
  InquiryPromptEntityZod,
  type InquiryDecisionResult,
  type InquiryOption,
  type InquiryPromptEntity,
} from '../../domain/interaction/index.js';
import { InquiryLeaseBridge, type InquiryLeaseOutcome } from './InquiryLeaseBridge.js';

export interface InteractiveInquiryCoordinatorDeps {
  leaseBridge: InquiryLeaseBridge;
  now?: () => Date;
  setTimeoutFn?: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (handle: ReturnType<typeof setTimeout>) => void;
}

export type InquiryOpenResult = {
  prompt: InquiryPromptEntity;
  opened: boolean;
  reason: string;
};

export type InquiryResolution = {
  decision: InquiryDecisionResult;
  lease: InquiryLeaseOutcome | null;
};

export class InteractiveInquiryCoordinator {
  private readonly deps: InteractiveInquiryCoordinatorDeps;
  private readonly active = new Map<string, { prompt: InquiryPromptEntity; resolve: (result: InquiryDecisionResult) => void; timer: ReturnType<typeof setTimeout> | null }>();
  private readonly resolved = new Set<string>();
  private readonly leases = new Map<string, InquiryLeaseOutcome | null>();

  constructor(deps: InteractiveInquiryCoordinatorDeps) {
    this.deps = deps;
  }

  public open(rawPrompt: unknown): InquiryOpenResult {
    const parsed = InquiryPromptEntityZod.safeParse(rawPrompt);
    if (!parsed.success) {
      throw new Error(
        `Invalid inquiry prompt: ${parsed.error.issues
          .map((issue: { path: ReadonlyArray<string | number | symbol>; message: string }) =>
            `${String(issue.path.join('.'))}: ${issue.message}`)
          .join('; ')}`,
      );
    }
    const prompt = parsed.data;
    if (this.active.has(prompt.id) || this.resolved.has(prompt.id)) {
      return { prompt, opened: false, reason: `Inquiry "${prompt.id}" is already active or resolved.` };
    }
    const timer = this.deps.setTimeoutFn
      ? this.deps.setTimeoutFn(() => this.timeoutPrompt(prompt.id), prompt.timeoutMs)
      : null;
    this.active.set(prompt.id, { prompt, resolve: () => undefined, timer });
    return { prompt, opened: true, reason: `Inquiry "${prompt.id}" opened.` };
  }

  public async awaitDecision(promptId: string): Promise<InquiryDecisionResult> {
    const entry = this.active.get(promptId);
    if (!entry) {
      throw new Error(`Inquiry "${promptId}" is not active.`);
    }
    return new Promise<InquiryDecisionResult>((resolve) => {
      entry.resolve = resolve;
    });
  }

  public resolveDecision(params: {
    promptId: string;
    selectedOptionIds: Record<string, string[]>;
    writeInTexts: Record<string, string>;
    subjectId: string;
    workspaceId: string;
    autonomyLevel: string;
    postureCeilingMinutes: number | null;
  }): InquiryResolution {
    const entry = this.active.get(params.promptId);
    if (this.resolved.has(params.promptId)) {
      throw new Error(`Inquiry "${params.promptId}" has already been resolved.`);
    }
    if (!entry) {
      throw new Error(`Inquiry "${params.promptId}" is not active.`);
    }

    const answers = entry.prompt.questions.map((question) => ({
      questionId: question.id,
      selectedOptionIds: params.selectedOptionIds[question.id] ?? [],
      writeInText: params.writeInTexts[question.id],
    }));

    const decision: InquiryDecisionResult = {
      promptId: params.promptId,
      status: 'resolved',
      answers,
    };

    this.finalize(params.promptId, decision);

    const firstOption = this.findFirstOption(entry.prompt, answers);
    const lease = this.deps.leaseBridge.processDecision({
      decision,
      option: firstOption,
      writeInText: answers.find((a) => a.writeInText)?.writeInText ?? null,
      subjectId: params.subjectId,
      workspaceId: params.workspaceId,
      autonomyLevel: params.autonomyLevel,
      postureCeilingMinutes: params.postureCeilingMinutes,
    });
    this.leases.set(params.promptId, lease);

    return { decision, lease };
  }

  public deferDecision(promptId: string): InquiryResolution {
    const entry = this.active.get(promptId);
    if (!entry) {
      throw new Error(`Inquiry "${promptId}" is not active.`);
    }
    const decision: InquiryDecisionResult = {
      promptId,
      status: 'deferred',
      answers: [],
    };
    this.finalize(promptId, decision);
    return { decision, lease: null };
  }

  public cancelDecision(promptId: string): InquiryResolution {
    const entry = this.active.get(promptId);
    if (!entry) {
      throw new Error(`Inquiry "${promptId}" is not active.`);
    }
    const decision: InquiryDecisionResult = {
      promptId,
      status: 'cancelled',
      answers: [],
    };
    this.finalize(promptId, decision);
    return { decision, lease: null };
  }

  public isActive(promptId: string): boolean {
    return this.active.has(promptId);
  }

  public getActivePrompt(promptId: string): InquiryPromptEntity | null {
    const entry = this.active.get(promptId);
    return entry ? entry.prompt : null;
  }

  public listActivePromptIds(): string[] {
    return [...this.active.keys()];
  }

  public getLease(promptId: string): InquiryLeaseOutcome | null | undefined {
    return this.leases.get(promptId);
  }

  private timeoutPrompt(promptId: string): void {
    const entry = this.active.get(promptId);
    if (!entry) {
      return;
    }
    const decision: InquiryDecisionResult = {
      promptId,
      status: 'timeout',
      answers: [],
    };
    this.finalize(promptId, decision);
  }

  private finalize(promptId: string, decision: InquiryDecisionResult): void {
    const entry = this.active.get(promptId);
    if (entry) {
      if (entry.timer && this.deps.clearTimeoutFn) {
        this.deps.clearTimeoutFn(entry.timer);
      }
      entry.resolve(decision);
      this.active.delete(promptId);
    }
    this.resolved.add(promptId);
    this.leases.set(promptId, null);
  }

  private findFirstOption(
    prompt: InquiryPromptEntity,
    answers: Array<{ questionId: string; selectedOptionIds: string[] }>,
  ): InquiryOption | null {
    for (const question of prompt.questions) {
      const answer = answers.find((a) => a.questionId === question.id);
      if (!answer || answer.selectedOptionIds.length === 0) {
        continue;
      }
      const option = question.options.find((o) => o.id === answer.selectedOptionIds[0]);
      if (option) {
        return option;
      }
    }
    return null;
  }
}

export function createInquiryPromptId(): string {
  return `inquiry-${randomUUID()}`;
}
