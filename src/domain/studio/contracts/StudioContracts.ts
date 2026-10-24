import { z } from 'zod';

const STUDIO_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/;
const CONTENT_TYPE_PATTERN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;

export const StudioIdentifierSchema = z.string().trim().regex(STUDIO_ID_PATTERN);
export type StudioIdentifier = z.infer<typeof StudioIdentifierSchema>;

export const StudioContentTypeSchema = z.string().trim().max(200).regex(CONTENT_TYPE_PATTERN);
export type StudioContentType = z.infer<typeof StudioContentTypeSchema>;

export const StudioActorKindSchema = z.enum(['user', 'agent', 'integration', 'system']);
export type StudioActorKind = z.infer<typeof StudioActorKindSchema>;

export const StudioActorSchema = z.object({
  kind: StudioActorKindSchema,
  actorId: StudioIdentifierSchema,
  displayName: z.string().trim().min(1).max(160).optional(),
}).strict();
export type StudioActor = z.infer<typeof StudioActorSchema>;

export const StudioPermissionRoleSchema = z.enum(['owner', 'editor', 'commenter', 'viewer']);
export type StudioPermissionRole = z.infer<typeof StudioPermissionRoleSchema>;

export const StudioSpaceSchema = z.object({
  id: StudioIdentifierSchema,
  name: z.string().trim().min(1).max(200),
  owner: StudioActorSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  isDefault: z.boolean(),
  currentRole: StudioPermissionRoleSchema,
  memberCount: z.number().int().nonnegative(),
}).strict();
export type StudioSpace = z.infer<typeof StudioSpaceSchema>;

export const StudioItemStatusSchema = z.enum(['active', 'archived']);
export type StudioItemStatus = z.infer<typeof StudioItemStatusSchema>;

export const StudioSpaceMemberRoleSchema = z.enum(['editor', 'commenter', 'viewer']);
export type StudioSpaceMemberRole = z.infer<typeof StudioSpaceMemberRoleSchema>;

export const StudioSpaceMemberSchema = z.object({
  actorId: StudioIdentifierSchema,
  role: StudioSpaceMemberRoleSchema,
  addedBy: StudioActorSchema,
  addedAt: z.string().datetime(),
}).strict();
export type StudioSpaceMember = z.infer<typeof StudioSpaceMemberSchema>;

export const StudioSpaceMemberListSchema = z.object({
  spaceId: StudioIdentifierSchema,
  members: z.array(StudioSpaceMemberSchema),
}).strict();
export type StudioSpaceMemberList = z.infer<typeof StudioSpaceMemberListSchema>;

export const StudioSpaceListRequestSchema = z.object({
  cursor: z.string().max(512).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}).strict();
export type StudioSpaceListRequest = z.infer<typeof StudioSpaceListRequestSchema>;

export const StudioSpacePageSchema = z.object({
  items: z.array(StudioSpaceSchema),
  nextCursor: z.string().nullable(),
}).strict();
export type StudioSpacePage = z.infer<typeof StudioSpacePageSchema>;

export const StudioSpaceCreateRequestSchema = z.object({
  name: z.string().trim().min(1).max(200),
}).strict();

export const StudioSpaceRenameRequestSchema = z.object({
  spaceId: StudioIdentifierSchema,
  name: z.string().trim().min(1).max(200),
}).strict();

export const StudioSpaceMemberAddRequestSchema = z.object({
  spaceId: StudioIdentifierSchema,
  actorId: StudioIdentifierSchema,
  role: StudioSpaceMemberRoleSchema,
}).strict();

export const StudioSpaceMemberRemoveRequestSchema = z.object({
  spaceId: StudioIdentifierSchema,
  actorId: StudioIdentifierSchema,
}).strict();

export const StudioPermissionGrantSchema = z.object({
  subject: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('actor'), actorId: StudioIdentifierSchema }).strict(),
    z.object({ kind: z.literal('group'), groupId: StudioIdentifierSchema }).strict(),
  ]),
  role: StudioPermissionRoleSchema,
}).strict();
export type StudioPermissionGrant = z.infer<typeof StudioPermissionGrantSchema>;

export const StudioItemSchema = z.object({
  id: StudioIdentifierSchema,
  spaceId: StudioIdentifierSchema,
  contentType: StudioContentTypeSchema,
  title: z.string().trim().min(1).max(300),
  status: StudioItemStatusSchema,
  permissions: z.array(StudioPermissionGrantSchema),
  currentRevisionId: StudioIdentifierSchema.nullable(),
  createdBy: StudioActorSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
}).strict();
export type StudioItem = z.infer<typeof StudioItemSchema>;

export const StudioRevisionSchema = z.object({
  id: StudioIdentifierSchema,
  spaceId: StudioIdentifierSchema,
  itemId: StudioIdentifierSchema,
  sequence: z.number().int().positive(),
  parentRevisionId: StudioIdentifierSchema.nullable(),
  snapshotRef: StudioIdentifierSchema,
  contentDigest: z.string().trim().min(1).max(256),
  summary: z.string().trim().max(1000).optional(),
  createdBy: StudioActorSchema,
  createdAt: z.string().datetime(),
}).strict();
export type StudioRevision = z.infer<typeof StudioRevisionSchema>;

export const StudioTargetPathSegmentSchema = z.union([
  z.string().min(1).max(500),
  z.number().int().nonnegative(),
]);

export const StudioTargetRangeSchema = z.object({
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
}).strict().superRefine((range, context) => {
  if (range.end < range.start) {
    context.addIssue({
      code: 'custom',
      message: 'The target range end must be greater than or equal to its start.',
      path: ['end'],
    });
  }
});
export type StudioTargetRange = z.infer<typeof StudioTargetRangeSchema>;

export const StudioTargetLocatorSchema = z.object({
  type: StudioIdentifierSchema,
  id: StudioIdentifierSchema.optional(),
  path: z.array(StudioTargetPathSegmentSchema).min(1).max(128).optional(),
  range: StudioTargetRangeSchema.optional(),
  fingerprint: z.string().trim().min(1).max(256).optional(),
}).strict().superRefine((locator, context) => {
  if (!locator.id && !locator.path && !locator.range && !locator.fingerprint) {
    context.addIssue({
      code: 'custom',
      message: 'A target locator needs a stable id, path, range, or fingerprint.',
      path: ['id'],
    });
  }
});
export type StudioTargetLocator = z.infer<typeof StudioTargetLocatorSchema>;

export const StudioContextTargetSchema = z.object({
  spaceId: StudioIdentifierSchema,
  itemId: StudioIdentifierSchema,
  contentType: StudioContentTypeSchema,
  revisionId: StudioIdentifierSchema,
  locator: StudioTargetLocatorSchema.nullable(),
}).strict();
export type StudioContextTarget = z.infer<typeof StudioContextTargetSchema>;

export const StudioAssetOriginSchema = z.enum(['upload', 'generated', 'connector']);
export type StudioAssetOrigin = z.infer<typeof StudioAssetOriginSchema>;

export const StudioAssetExtractionSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('not-started') }).strict(),
  z.object({ status: z.literal('processing'), startedAt: z.string().datetime() }).strict(),
  z.object({ status: z.literal('ready'), completedAt: z.string().datetime(), extractedTextDigest: z.string().trim().min(1).max(256) }).strict(),
  z.object({ status: z.literal('failed'), completedAt: z.string().datetime(), errorCode: StudioIdentifierSchema }).strict(),
  z.object({ status: z.literal('unsupported'), completedAt: z.string().datetime(), reasonCode: StudioIdentifierSchema }).strict(),
]);
export type StudioAssetExtraction = z.infer<typeof StudioAssetExtractionSchema>;

export const StudioAssetSchema = z.object({
  id: StudioIdentifierSchema,
  spaceId: StudioIdentifierSchema,
  itemId: StudioIdentifierSchema.nullable(),
  fileName: z.string().trim().min(1).max(500),
  mediaType: z.string().trim().min(1).max(255),
  sizeBytes: z.number().int().nonnegative(),
  contentDigest: z.string().trim().min(1).max(256),
  origin: StudioAssetOriginSchema,
  originRef: StudioIdentifierSchema.nullable(),
  extraction: StudioAssetExtractionSchema,
  storageRef: StudioIdentifierSchema,
  createdBy: StudioActorSchema,
  createdAt: z.string().datetime(),
}).strict();
export type StudioAsset = z.infer<typeof StudioAssetSchema>;

export const StudioThreadStatusSchema = z.enum(['open', 'resolved']);
export type StudioThreadStatus = z.infer<typeof StudioThreadStatusSchema>;

export const StudioThreadAnchorStatusSchema = z.enum(['located', 'unlocated']);
export type StudioThreadAnchorStatus = z.infer<typeof StudioThreadAnchorStatusSchema>;

export const StudioThreadAnchorEventSchema = z.object({
  action: z.enum(['lost', 'reanchored']),
  target: StudioContextTargetSchema,
  actor: StudioActorSchema,
  occurredAt: z.string().datetime(),
}).strict();
export type StudioThreadAnchorEvent = z.infer<typeof StudioThreadAnchorEventSchema>;

export const StudioThreadSchema = z.object({
  id: StudioIdentifierSchema,
  target: StudioContextTargetSchema,
  anchorStatus: StudioThreadAnchorStatusSchema,
  anchorHistory: z.array(StudioThreadAnchorEventSchema),
  status: StudioThreadStatusSchema,
  messageIds: z.array(StudioIdentifierSchema),
  createdBy: StudioActorSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  resolvedAt: z.string().datetime().nullable(),
}).strict().superRefine((thread, context) => {
  if (thread.target.locator === null) {
    context.addIssue({ code: 'custom', message: 'A thread anchor must retain its current or last-known locator.', path: ['target', 'locator'] });
  }

  const lastAnchorEvent = thread.anchorHistory.at(-1);
  if (thread.anchorStatus === 'unlocated' && lastAnchorEvent?.action !== 'lost') {
    context.addIssue({ code: 'custom', message: 'An unlocated thread must end its anchor history with a lost event.', path: ['anchorHistory'] });
  }

  if (thread.anchorStatus === 'located' && lastAnchorEvent?.action === 'lost') {
    context.addIssue({ code: 'custom', message: 'A located thread cannot end its anchor history with a lost event.', path: ['anchorHistory'] });
  }
  if (thread.status === 'resolved' && thread.resolvedAt === null) {
    context.addIssue({
      code: 'custom',
      message: 'A resolved thread must record when it was resolved.',
      path: ['resolvedAt'],
    });
  }

  if (thread.status === 'open' && thread.resolvedAt !== null) {
    context.addIssue({
      code: 'custom',
      message: 'An open thread cannot have a resolution timestamp.',
      path: ['resolvedAt'],
    });
  }
});
export type StudioThread = z.infer<typeof StudioThreadSchema>;

export const StudioThreadReactionSchema = z.object({
  emoji: z.string().trim().min(1).max(32),
  actorIds: z.array(StudioIdentifierSchema),
}).strict().superRefine((reaction, context) => {
  if (new Set(reaction.actorIds).size !== reaction.actorIds.length) {
    context.addIssue({ code: 'custom', message: 'A reaction cannot repeat an actor.', path: ['actorIds'] });
  }
});
export type StudioThreadReaction = z.infer<typeof StudioThreadReactionSchema>;

export const StudioThreadMessageSchema = z.object({
  id: StudioIdentifierSchema,
  threadId: StudioIdentifierSchema,
  body: z.string().trim().min(1).max(100_000),
  mentions: z.array(StudioActorSchema),
  reactions: z.array(StudioThreadReactionSchema),
  createdBy: StudioActorSchema,
  createdAt: z.string().datetime(),
}).strict();
export type StudioThreadMessage = z.infer<typeof StudioThreadMessageSchema>;

export const StudioProposalOperationSchema = z.object({
  id: StudioIdentifierSchema,
  type: StudioIdentifierSchema,
  schemaVersion: z.number().int().positive(),
  target: StudioTargetLocatorSchema.nullable(),
  payload: z.unknown(),
}).strict();
export type StudioProposalOperation = z.infer<typeof StudioProposalOperationSchema>;

export const StudioProposalStatusSchema = z.enum([
  'draft',
  'ready',
  'applying',
  'applied',
  'rejected',
  'changes-requested',
  'stale',
  'failed',
]);
export type StudioProposalStatus = z.infer<typeof StudioProposalStatusSchema>;

export const StudioProposalSchema = z.object({
  id: StudioIdentifierSchema,
  target: StudioContextTargetSchema,
  baseRevisionId: StudioIdentifierSchema,
  summary: z.string().trim().min(1).max(2000),
  operations: z.array(StudioProposalOperationSchema).min(1).max(100),
  status: StudioProposalStatusSchema,
  reviewFeedback: z.string().trim().max(20_000).optional(),
  appliedOperationIds: z.array(StudioIdentifierSchema).optional(),
  followupProposalId: StudioIdentifierSchema.optional(),
  createdBy: StudioActorSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
}).strict().superRefine((proposal, context) => {
  if (proposal.target.revisionId !== proposal.baseRevisionId) {
    context.addIssue({
      code: 'custom',
      message: 'The proposal target and base revision must match.',
      path: ['baseRevisionId'],
    });
  }

  const operationIds = proposal.operations.map((operation) => operation.id);
  if (new Set(operationIds).size !== operationIds.length) {
    context.addIssue({
      code: 'custom',
      message: 'Proposal operation ids must be unique.',
      path: ['operations'],
    });
  }
});
export type StudioProposal = z.infer<typeof StudioProposalSchema>;

export const StudioProposalDecisionSchema = z.discriminatedUnion('decision', [
  z.object({
    proposalId: StudioIdentifierSchema,
    decision: z.literal('accept'),
    expectedRevisionId: StudioIdentifierSchema,
    decidedBy: StudioActorSchema,
  }).strict(),
  z.object({
    proposalId: StudioIdentifierSchema,
    decision: z.literal('accept-selected'),
    operationIds: z.array(StudioIdentifierSchema).min(1),
    expectedRevisionId: StudioIdentifierSchema,
    decidedBy: StudioActorSchema,
  }).strict().superRefine((decision, context) => {
    if (new Set(decision.operationIds).size !== decision.operationIds.length) {
      context.addIssue({
        code: 'custom',
        message: 'Selected operation ids must be unique.',
        path: ['operationIds'],
      });
    }
  }),
  z.object({
    proposalId: StudioIdentifierSchema,
    decision: z.literal('reject'),
    expectedRevisionId: StudioIdentifierSchema,
    decidedBy: StudioActorSchema,
  }).strict(),
  z.object({
    proposalId: StudioIdentifierSchema,
    decision: z.literal('request-changes'),
    feedback: z.string().trim().min(1).max(20_000),
    expectedRevisionId: StudioIdentifierSchema,
    decidedBy: StudioActorSchema,
  }).strict(),
]);
export type StudioProposalDecision = z.infer<typeof StudioProposalDecisionSchema>;

export const StudioShareResourceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('space'),
    spaceId: StudioIdentifierSchema,
  }).strict(),
  z.object({
    kind: z.literal('item'),
    spaceId: StudioIdentifierSchema,
    itemId: StudioIdentifierSchema,
  }).strict(),
  z.object({
    kind: z.literal('revision'),
    spaceId: StudioIdentifierSchema,
    itemId: StudioIdentifierSchema,
    revisionId: StudioIdentifierSchema,
  }).strict(),
  z.object({
    kind: z.literal('preview'),
    spaceId: StudioIdentifierSchema,
    itemId: StudioIdentifierSchema,
    revisionId: StudioIdentifierSchema,
    previewId: StudioIdentifierSchema,
  }).strict(),
]);
export type StudioShareResource = z.infer<typeof StudioShareResourceSchema>;

export const StudioActivityTypeSchema = z.enum([
  'item-created', 'item-updated', 'revision-created', 'thread-created',
  'thread-replied', 'thread-resolved', 'proposal-created', 'proposal-decided',
  'asset-added', 'share-created', 'share-revoked', 'item-archived',
]);
export type StudioActivityType = z.infer<typeof StudioActivityTypeSchema>;

export const StudioActivitySchema = z.object({
  id: StudioIdentifierSchema,
  spaceId: StudioIdentifierSchema,
  itemId: StudioIdentifierSchema.nullable(),
  type: StudioActivityTypeSchema,
  actor: StudioActorSchema,
  occurredAt: z.string().datetime(),
  target: StudioTargetLocatorSchema.nullable(),
  relatedEntityIds: z.array(StudioIdentifierSchema),
  summary: z.string().trim().min(1).max(500),
}).strict();
export type StudioActivity = z.infer<typeof StudioActivitySchema>;

export const StudioSharePermissionSchema = z.enum(['view', 'comment']);
export type StudioSharePermission = z.infer<typeof StudioSharePermissionSchema>;

export const StudioShareAudienceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('identified-users'),
    userIds: z.array(StudioIdentifierSchema).min(1),
  }).strict().superRefine((audience, context) => {
    if (new Set(audience.userIds).size !== audience.userIds.length) {
      context.addIssue({
        code: 'custom',
        message: 'Share recipients must be unique.',
        path: ['userIds'],
      });
    }
  }),
  z.object({ kind: z.literal('link') }).strict(),
]);
export type StudioShareAudience = z.infer<typeof StudioShareAudienceSchema>;

export const StudioShareRequestSchema = z.object({
  resource: StudioShareResourceSchema,
  permission: StudioSharePermissionSchema,
  audience: StudioShareAudienceSchema,
  expiresAt: z.string().datetime().optional(),
  createdBy: StudioActorSchema,
}).strict();
export type StudioShareRequest = z.infer<typeof StudioShareRequestSchema>;

export const StudioShareRecordSchema = StudioShareRequestSchema.extend({
  id: StudioIdentifierSchema,
  expiresAt: z.string().datetime(),
  createdAt: z.string().datetime(),
  revokedAt: z.string().datetime().nullable(),
}).strict();
export type StudioShareRecord = z.infer<typeof StudioShareRecordSchema>;

export const StudioSurfaceCapabilitySchema = z.enum([
  'open',
  'current-revision',
  'agent-context',
  'proposal',
  'proposal-review',
]);
export type StudioSurfaceCapability = z.infer<typeof StudioSurfaceCapabilitySchema>;

export const StudioSurfaceDescriptorSchema = z.object({
  moduleId: StudioContentTypeSchema,
  displayNameKey: z.string().trim().min(1).max(200),
  version: z.number().int().positive(),
  contentTypes: z.array(StudioContentTypeSchema).min(1).readonly(),
  capabilities: z.array(StudioSurfaceCapabilitySchema).readonly(),
}).strict().superRefine((descriptor, context) => {
  if (!descriptor.capabilities.includes('open')) {
    context.addIssue({
      code: 'custom',
      message: 'Every Studio surface must declare the open capability.',
      path: ['capabilities'],
    });
  }

  if (descriptor.capabilities.includes('proposal') !== descriptor.capabilities.includes('proposal-review')) {
    context.addIssue({
      code: 'custom',
      message: 'Proposal creation and proposal review must be declared together.',
      path: ['capabilities'],
    });
  }

  if (new Set(descriptor.contentTypes).size !== descriptor.contentTypes.length) {
    context.addIssue({
      code: 'custom',
      message: 'A surface descriptor cannot repeat a content type.',
      path: ['contentTypes'],
    });
  }

  if (new Set(descriptor.capabilities).size !== descriptor.capabilities.length) {
    context.addIssue({
      code: 'custom',
      message: 'A surface descriptor cannot repeat a capability.',
      path: ['capabilities'],
    });
  }
});
export type StudioSurfaceDescriptor = z.infer<typeof StudioSurfaceDescriptorSchema>;

export const StudioAgentContextRequestSchema = z.object({
  target: StudioContextTargetSchema,
  instruction: z.string().trim().min(1).max(100_000),
  sourceAssetIds: z.array(StudioIdentifierSchema),
  threadId: StudioIdentifierSchema.optional(),
}).strict();
export type StudioAgentContextRequest = z.infer<typeof StudioAgentContextRequestSchema>;

export const StudioSurfaceScopeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('space'), spaceId: StudioIdentifierSchema }).strict(),
  z.object({ kind: z.literal('legacy'), source: StudioContentTypeSchema }).strict(),
]);
export type StudioSurfaceScope = z.infer<typeof StudioSurfaceScopeSchema>;

export const StudioSurfaceOpenRequestSchema = z.object({
  scope: StudioSurfaceScopeSchema,
  itemId: StudioIdentifierSchema,
  revisionId: StudioIdentifierSchema.optional(),
}).strict();
export type StudioSurfaceOpenRequest = z.infer<typeof StudioSurfaceOpenRequestSchema>;

export const StudioSurfaceCurrentRevisionRequestSchema = z.object({
  spaceId: StudioIdentifierSchema,
  itemId: StudioIdentifierSchema,
}).strict();
export type StudioSurfaceCurrentRevisionRequest = z.infer<typeof StudioSurfaceCurrentRevisionRequestSchema>;

export const StudioSurfaceCurrentRevisionSchema = z.object({
  itemId: StudioIdentifierSchema,
  revisionId: StudioIdentifierSchema,
  contentType: StudioContentTypeSchema,
}).strict();
export type StudioSurfaceCurrentRevision = z.infer<typeof StudioSurfaceCurrentRevisionSchema>;

export const StudioResolvedAgentContextSchema = z.object({
  target: StudioContextTargetSchema,
  contentType: StudioContentTypeSchema,
  text: z.string().max(1_000_000),
  assetIds: z.array(StudioIdentifierSchema),
  contentDigest: z.string().trim().min(1).max(256),
}).strict();
export type StudioResolvedAgentContext = z.infer<typeof StudioResolvedAgentContextSchema>;

export const StudioProposalReviewModelSchema = z.object({
  proposalId: StudioIdentifierSchema,
  contentType: StudioContentTypeSchema,
  presentationType: StudioIdentifierSchema,
  payload: z.unknown(),
}).strict();
export type StudioProposalReviewModel = z.infer<typeof StudioProposalReviewModelSchema>;

export const StudioProposalApplyRequestSchema = z.object({
  proposal: StudioProposalSchema,
  operationIds: z.array(StudioIdentifierSchema).min(1),
  expectedRevisionId: StudioIdentifierSchema,
}).strict().superRefine((request, context) => {
  if (new Set(request.operationIds).size !== request.operationIds.length) {
    context.addIssue({
      code: 'custom',
      message: 'Applied operation ids must be unique.',
      path: ['operationIds'],
    });
  }
});
export type StudioProposalApplyRequest = z.infer<typeof StudioProposalApplyRequestSchema>;

export const StudioOpenedSurfaceSchema = z.object({
  itemId: StudioIdentifierSchema,
  revisionId: StudioIdentifierSchema,
  contentType: StudioContentTypeSchema,
  content: z.unknown(),
}).strict();
export type StudioOpenedSurface = z.infer<typeof StudioOpenedSurfaceSchema>;
