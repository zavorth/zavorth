/**
 * Inquiry surface decision port.
 *
 * Adapts the InteractiveInquiryCoordinator to the SurfaceDecisionPort
 * contract so any surface that already resolves decisions through the spine
 * can resolve inquiries without surface-specific code. Standard surface
 * choices map to the recommended option ('once'/'session'/'always') or
 * cancellation ('deny'); raw text maps to an option id or a write-in answer.
 */

type SurfaceDecisionPort = import('../../../../domain/governance/infrastructure/approvals/SurfaceDecisionPort.js').SurfaceDecisionPort;
type SurfaceDecisionPortDecideInput = import('../../../../domain/governance/infrastructure/approvals/SurfaceDecisionPort.js').SurfaceDecisionPortDecideInput;
type SurfaceDecisionPortDecideRawInput = import('../../../../domain/governance/infrastructure/approvals/SurfaceDecisionPort.js').SurfaceDecisionPortDecideRawInput;
type SurfaceDecisionReceipt = import('../../../../domain/governance/infrastructure/approvals/SurfaceDecisionContract.js').SurfaceDecisionReceipt;
import type { InteractiveInquiryCoordinator } from '../../../../application/interaction/index.js';
import type { InquiryPromptEntity } from './index.js';

export interface InquirySurfaceDecisionPortDeps {
  coordinator: InteractiveInquiryCoordinator;
  subjectId: string;
  workspaceId: string;
  autonomyLevel: string;
  postureCeilingMinutes: number | null;
}

export class InquirySurfaceDecisionPort implements SurfaceDecisionPort {
  private readonly deps: InquirySurfaceDecisionPortDeps;

  constructor(deps: InquirySurfaceDecisionPortDeps) {
    this.deps = deps;
  }

  public findPending(ref: string): boolean {
    return this.deps.coordinator.isActive(ref);
  }

  public async decide(input: SurfaceDecisionPortDecideInput): Promise<SurfaceDecisionReceipt> {
    const prompt = this.requireActivePrompt(input.ref);

    if (input.choice === 'deny') {
      this.deps.coordinator.cancelDecision(input.ref);
      return {
        resolved: true,
        receiptText: `Inquiry ${input.ref} cancelled by ${input.actorId ?? 'operator'}`,
        decidedBy: 'operator',
        dismissals: [],
      };
    }

    return this.resolveWithChoice(prompt, this.findRecommendedOptionId(prompt), input.ref, input.actorId);
  }

  public async decideRaw(input: SurfaceDecisionPortDecideRawInput): Promise<SurfaceDecisionReceipt> {
    const trimmed = String(input.rawArgs || '').trim();
    if (trimmed === 'defer' || trimmed === 'later') {
      const ref = this.requireLastActiveRef();
      const resolution = this.deps.coordinator.deferDecision(ref);
      return {
        resolved: true,
        receiptText: `Inquiry deferred: ${resolution.decision.status}`,
        decidedBy: 'operator',
        dismissals: [],
      };
    }

    const ref = this.requireLastActiveRef();
    if (trimmed === 'deny' || trimmed === 'cancel') {
      return this.decide({
        ref,
        choice: 'deny',
        actorId: input.actorId,
        surface: 'unknown',
        io: { reply: async () => null },
        chatId: input.chatId,
        transportContext: input.transportContext,
      });
    }

    const prompt = this.requireActivePrompt(ref);
    return this.resolveWithChoice(prompt, trimmed, ref, input.actorId);
  }

  public listPending(): string[] {
    return this.deps.coordinator.listActivePromptIds();
  }

  private resolveWithChoice(
    prompt: InquiryPromptEntity,
    choiceText: string,
    ref: string,
    actorId: string | null,
  ): SurfaceDecisionReceipt {
    const { selectedOptionIds, writeInTexts } = this.mapChoiceToAnswers(prompt, choiceText);
    const resolution = this.deps.coordinator.resolveDecision({
      promptId: ref,
      selectedOptionIds,
      writeInTexts,
      subjectId: this.deps.subjectId,
      workspaceId: this.deps.workspaceId,
      autonomyLevel: this.deps.autonomyLevel,
      postureCeilingMinutes: this.deps.postureCeilingMinutes,
    });

    return {
      resolved: true,
      receiptText: resolution.decision.status === 'resolved'
        ? `Inquiry ${ref} resolved by ${actorId ?? 'operator'}`
        : `Inquiry ${ref} ${resolution.decision.status}`,
      decidedBy: 'operator',
      dismissals: [],
    };
  }

  private requireActivePrompt(ref: string): InquiryPromptEntity {
    const prompt = this.deps.coordinator.getActivePrompt(ref);
    if (!prompt) {
      throw new Error(`Inquiry "${ref}" is not active.`);
    }
    return prompt;
  }

  private requireLastActiveRef(): string {
    const active = this.listPending();
    const ref = active[active.length - 1] ?? '';
    if (!ref) {
      throw new Error('No active inquiry to resolve.');
    }
    return ref;
  }

  private findRecommendedOptionId(prompt: InquiryPromptEntity): string {
    for (const question of prompt.questions) {
      const recommended = question.options.find((o) => o.isRecommended);
      if (recommended) {
        return recommended.id;
      }
    }
    const firstWithOption = prompt.questions.find((q) => q.options.length > 0);
    return firstWithOption ? firstWithOption.options[0].id : '';
  }

  private mapChoiceToAnswers(
    prompt: InquiryPromptEntity,
    choiceText: string,
  ): { selectedOptionIds: Record<string, string[]>; writeInTexts: Record<string, string> } {
    if (!choiceText) {
      return { selectedOptionIds: {}, writeInTexts: {} };
    }
    for (const question of prompt.questions) {
      if (question.options.some((o) => o.id === choiceText)) {
        return { selectedOptionIds: { [question.id]: [choiceText] }, writeInTexts: {} };
      }
    }
    for (const question of prompt.questions) {
      if (question.allowWriteIn) {
        return { selectedOptionIds: {}, writeInTexts: { [question.id]: choiceText } };
      }
    }
    return { selectedOptionIds: {}, writeInTexts: {} };
  }
}
