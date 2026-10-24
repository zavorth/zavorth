import {
  StudioAssetExtractionSchema,
  StudioActivitySchema,
  StudioItemSchema,
  StudioProposalDecisionSchema,
  StudioProposalStatusSchema,
  StudioShareResourceSchema,
  StudioSurfaceCurrentRevisionRequestSchema,
  StudioSurfaceOpenRequestSchema,
  StudioThreadMessageSchema,
  StudioThreadSchema,
} from '../../../src/domain/studio/contracts/StudioContracts.js';

const actor = { kind: 'user' as const, actorId: 'user-1' };
const target = {
  spaceId: 'space-1',
  itemId: 'item-1',
  contentType: 'artifact.doc',
  revisionId: 'revision-1',
  locator: { type: 'paragraph', id: 'paragraph-1' },
};

describe('Studio public contracts', () => {
  it('requires an explicit Space or legacy source when opening an item', () => {
    expect(StudioSurfaceOpenRequestSchema.safeParse({ itemId: 'artifact-1' }).success).toBe(false);
    expect(StudioSurfaceOpenRequestSchema.parse({
      scope: { kind: 'legacy', source: 'desktop.artifact-registry' },
      itemId: 'artifact-1',
    }).scope.kind).toBe('legacy');
    expect(StudioSurfaceOpenRequestSchema.parse({
      scope: { kind: 'space', spaceId: 'space-1' },
      itemId: 'design-1',
    }).scope).toEqual({ kind: 'space', spaceId: 'space-1' });
    expect(StudioSurfaceOpenRequestSchema.safeParse({
      scope: { kind: 'space', spaceId: 'space-1' }, itemId: 'design-1', spaceId: undefined,
    }).success).toBe(false);
    expect(StudioSurfaceCurrentRevisionRequestSchema.safeParse({ itemId: 'design-1' }).success).toBe(false);
    expect(StudioSurfaceCurrentRevisionRequestSchema.safeParse({ itemId: 'design-1', spaceId: 'space-1' }).success).toBe(true);
  });

  it('accepts preview shares scoped to an immutable revision', () => {
    expect(StudioShareResourceSchema.parse({
      kind: 'preview',
      spaceId: 'space-1',
      itemId: 'item-1',
      revisionId: 'revision-1',
      previewId: 'preview-1',
    })).toMatchObject({ kind: 'preview', revisionId: 'revision-1' });
  });

  it('requires explicit item permissions and validates attributable activity events', () => {
    const item = {
      id: 'item-1', spaceId: 'space-1', contentType: 'artifact.doc', title: 'Plan',
      status: 'active', permissions: [{ subject: { kind: 'actor', actorId: 'user-1' }, role: 'owner' }],
      currentRevisionId: 'revision-1', createdBy: actor,
      createdAt: '2026-10-23T10:00:00.000Z', updatedAt: '2026-10-23T10:00:00.000Z',
    };
    expect(StudioItemSchema.safeParse(item).success).toBe(true);
    expect(StudioItemSchema.safeParse({ ...item, permissions: undefined }).success).toBe(false);
    expect(StudioActivitySchema.safeParse({
      id: 'activity-1', spaceId: 'space-1', itemId: 'item-1', type: 'revision-created',
      actor, occurredAt: '2026-10-23T10:00:00.000Z', target: null,
      relatedEntityIds: ['revision-1'], summary: 'A new revision was created.',
    }).success).toBe(true);
  });

  it('requires actionable feedback when requesting proposal changes', () => {
    expect(StudioProposalDecisionSchema.safeParse({
      proposalId: 'proposal-1',
      decision: 'request-changes',
      feedback: 'Clarify the second section.',
      expectedRevisionId: 'revision-1',
      decidedBy: actor,
    }).success).toBe(true);
    expect(StudioProposalDecisionSchema.safeParse({
      proposalId: 'proposal-1',
      decision: 'request-changes',
      feedback: ' ',
      expectedRevisionId: 'revision-1',
      decidedBy: actor,
    }).success).toBe(false);
    expect(StudioProposalStatusSchema.parse('changes-requested')).toBe('changes-requested');
  });

  it('marks a removed anchor as unlocated without dropping its last known target', () => {
    const thread = {
      id: 'thread-1', target, anchorStatus: 'unlocated',
      anchorHistory: [{ action: 'lost', target, actor, occurredAt: '2026-10-23T10:00:00.000Z' }],
      status: 'open',
      messageIds: [], createdBy: actor, createdAt: '2026-10-23T10:00:00.000Z',
      updatedAt: '2026-10-23T10:00:00.000Z', resolvedAt: null,
    };
    expect(StudioThreadSchema.parse(thread).target.locator).toEqual(target.locator);
    expect(StudioThreadSchema.safeParse({ ...thread, anchorStatus: 'located', target: { ...target, locator: null } }).success).toBe(false);
    expect(StudioThreadSchema.safeParse({ ...thread, anchorStatus: 'located' }).success).toBe(false);
    expect(StudioThreadSchema.safeParse({
      ...thread,
      anchorStatus: 'located',
      target: { ...target, locator: { type: 'paragraph', id: 'paragraph-2' } },
      anchorHistory: [
        ...thread.anchorHistory,
        { action: 'reanchored', target: { ...target, locator: { type: 'paragraph', id: 'paragraph-2' } }, actor, occurredAt: '2026-10-23T10:05:00.000Z' },
      ],
    }).success).toBe(true);
  });

  it('validates extraction lifecycle variants and rejects unknown states', () => {
    expect(StudioAssetExtractionSchema.parse({ status: 'processing', startedAt: '2026-10-23T10:00:00.000Z' }).status).toBe('processing');
    expect(StudioAssetExtractionSchema.safeParse({ status: 'ready', completedAt: '2026-10-23T10:00:00.000Z' }).success).toBe(false);
  });

  it('validates message reactions and rejects duplicate actors in one reaction', () => {
    const message = {
      id: 'message-1', threadId: 'thread-1', body: 'Please review.', mentions: [],
      reactions: [{ emoji: '👍', actorIds: ['user-1'] }], createdBy: actor,
      createdAt: '2026-10-23T10:00:00.000Z',
    };
    expect(StudioThreadMessageSchema.safeParse(message).success).toBe(true);
    expect(StudioThreadMessageSchema.safeParse({
      ...message,
      reactions: [{ emoji: '👍', actorIds: ['user-1', 'user-1'] }],
    }).success).toBe(false);
  });
});
