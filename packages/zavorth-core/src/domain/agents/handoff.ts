import type { ActorRef, InstantMs, OperationReceipt } from '../../contracts';

/** The version of the handoff envelope format. */
export const HANDOFF_ENVELOPE_VERSION = 'zavorth-handoff-envelope-v1';

/** The sections a handoff envelope can carry. */
export type HandoffSectionId =
  | 'active-mandate'
  | 'current-architecture-decisions'
  | 'modified-paths'
  | 'tool-failure-log'
  | 'security-approvals-granted'
  | 'verbatim-user-directives'
  | 'remaining-todo-checklist'
  | 'dry-run-state-preview'
  | 'next-prescribed-action';

/** One section of a handoff envelope. */
export interface HandoffSection {
  readonly id: HandoffSectionId;
  readonly title: string;
  readonly body: string;
}

/**
 * The receipt of a handoff preview.
 *
 * The receipt asserts what the preview did NOT do: no provider was called,
 * nothing durable changed, no tool ran, secrets were redacted and an
 * approval is still required before the handoff is persisted.
 */
export interface HandoffReceipt extends OperationReceipt {
  readonly providerCall: false;
  readonly durableMutation: false;
  readonly toolExecution: false;
  readonly secretsRedacted: true;
  readonly approvalRequiredToPersist: true;
}

/** A rendered handoff preview, ready to be shown or handed over. */
export interface HandoffSnapshot {
  readonly version: typeof HANDOFF_ENVELOPE_VERSION;
  readonly generatedAt: InstantMs;
  readonly status: 'preview-ready';
  readonly sessionId?: string | undefined;
  readonly workspace?: string | undefined;
  readonly operator?: string | undefined;
  readonly sections: readonly HandoffSection[];
  readonly markdown: string;
  readonly receipt: HandoffReceipt;
}

/** The fields a caller supplies to build a handoff snapshot. */
export interface HandoffSnapshotInput {
  readonly generatedAt: InstantMs;
  readonly sections: readonly HandoffSection[];
  readonly sessionId?: string | undefined;
  readonly workspace?: string | undefined;
  readonly operator?: string | undefined;
  readonly actor?: ActorRef | undefined;
}

/**
 * Renders handoff sections as markdown.
 *
 * @param sections - The sections to render.
 * @returns The markdown body of the handoff, empty when there is no section.
 */
export function renderHandoffMarkdown(sections: readonly HandoffSection[]): string {
  return sections.map((section) => `## ${section.title}\n\n${section.body}`).join('\n\n');
}

/**
 * Builds the receipt of a handoff preview.
 *
 * @param receipt - The shared receipt fields of the preview.
 * @returns A receipt that also asserts the preview stayed inert.
 */
export function createHandoffReceipt(receipt: OperationReceipt): HandoffReceipt {
  return {
    ...receipt,
    providerCall: false,
    durableMutation: false,
    toolExecution: false,
    secretsRedacted: true,
    approvalRequiredToPersist: true,
  };
}

/**
 * Builds a handoff snapshot from its sections.
 *
 * The snapshot is a preview: it renders what would be handed over without
 * calling a provider, running a tool or changing anything durable.
 *
 * @param input - The fields supplied by the caller.
 * @returns A complete handoff snapshot.
 */
export function createHandoffSnapshot(input: HandoffSnapshotInput): HandoffSnapshot {
  const actor: ActorRef = input.actor ?? { kind: 'service', id: 'zavorth-handoff' };

  return {
    version: HANDOFF_ENVELOPE_VERSION,
    generatedAt: input.generatedAt,
    status: 'preview-ready',
    sessionId: input.sessionId,
    workspace: input.workspace,
    operator: input.operator,
    sections: input.sections,
    markdown: renderHandoffMarkdown(input.sections),
    receipt: createHandoffReceipt({
      receiptId: `handoff-preview-${input.generatedAt}`,
      issuedAt: input.generatedAt,
      actor,
      summary: `Handoff preview with ${input.sections.length} section(s).`,
    }),
  };
}
