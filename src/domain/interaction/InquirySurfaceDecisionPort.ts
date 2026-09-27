/**
 * Inquiry surface decision port (Fase 31, Connection 2).
 *
 * Adapts the InteractiveInquiryCoordinator to the SurfaceDecisionPort
 * contract so any surface that already resolves decisions through the spine
 * can resolve inquiries without any surface-specific code. The projection
 * of the inquiry (rendering) is handled by projectInquiryPrompt() which
 * each surface adapter already consumes via SurfaceResponse.
 */

import type {
  SurfaceDecisionPort,
  SurfaceDecisionPortDecideInput,
  SurfaceDecisionPortDecideRawInput,
} from '../../services/approvals/SurfaceDecisionPort.js';
import type { SurfaceDecisionReceipt } from '../../services/approvals/SurfaceDecisionContract.js';
import type { InteractiveInquiryCoordinator } from '../../application/interaction/index.js';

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
    const resolution = this.deps.coordinator.resolveDecision({
      promptId: input.ref,
      selectedOptionIds: this.parseSelectedOptions(input),
      writeInTexts: this.parseWriteIns(input),
      subjectId: this.deps.subjectId,
      workspaceId: this.deps.workspaceId,
      autonomyLevel: this.deps.autonomyLevel,
      postureCeilingMinutes: this.deps.postureCeilingMinutes,
    });

    return {
      resolved: true,
      receiptText: resolution.decision.status === 'resolved'
        ? `Inquiry ${input.ref} resolved by ${input.actorId ?? 'operator'}`
        : `Inquiry ${input.ref} ${resolution.decision.status}`,
      decidedBy: 'operator',
      dismissals: [],
    };
  }

  public async decideRaw(input: SurfaceDecisionPortDecideRawInput): Promise<SurfaceDecisionReceipt> {
    const trimmed = String(input.rawArgs || '').trim();
    if (trimmed === 'defer' || trimmed === 'later') {
      const resolution = this.deps.coordinator.deferDecision(this.lastActiveRef());
      return {
        resolved: true,
        receiptText: `Inquiry deferred: ${resolution.decision.status}`,
        decidedBy: 'operator',
        dismissals: [],
      };
    }
    return this.decide({
      ref: this.lastActiveRef(),
      choice: trimmed === 'deny' ? 'deny' : 'once',
      actorId: input.actorId,
      surface: 'unknown',
      io: { reply: async () => null },
      chatId: input.chatId,
      transportContext: input.transportContext,
    });
  }

  public listPending(): string[] {
    const active: string[] = [];
    const coordinator = this.deps.coordinator as unknown as { active: Map<string, unknown> };
    for (const [id] of coordinator.active) {
      active.push(id);
    }
    return active;
  }

  private lastActiveRef(): string {
    const active = this.listPending();
    return active[active.length - 1] ?? '';
  }

  private parseSelectedOptions(input: SurfaceDecisionPortDecideInput): Record<string, string[]> {
    if (input.choice === 'deny') {
      return {};
    }
    const ref = input.ref;
    return { [ref]: [input.choice] };
  }

  private parseWriteIns(input: SurfaceDecisionPortDecideInput): Record<string, string> {
    void input;
    return {};
  }
}
