import { z } from 'zod';
import { CHANNEL_IDS, isKnownChannelId } from '../../channels/catalog/ChannelIdentifiers.js';
import { resolveLocaleTag, type SupportedLocale } from '../../../i18n/localization/localeContracts.js';
import { isAssistantAvatarValue } from '../../avatar/AssistantAvatarValue.js';
import { containsOnboardingCredentialMaterial } from './OnboardingCredentialPolicy.js';
import { CONTRACTS } from '../../../contracts/registry.js';

export const ONBOARDING_JOURNEY_CONTRACT_VERSION = CONTRACTS.ONBOARDING_JOURNEY;
export const ONBOARDING_DEFAULT_WORKSPACE_ID = 'default' as const;
export const ONBOARDING_JOURNEY_SURFACES = [
  'desktop',
  CHANNEL_IDS.telegram,
  'web',
  'cli',
  'channel',
] as const;
export const ONBOARDING_JOURNEY_STEP_IDS = [
  'installation',
  'profile',
  'provider',
  'security',
  'channels',
  'personalization',
  'first-mission',
] as const;
export const ONBOARDING_JOURNEY_INTENT_STATUSES = [
  'pending',
  'in_progress',
  'deferred',
  'skipped',
] as const;
export const ONBOARDING_UNIFIED_ACTION_NAMES = [
  'start',
  'select_profile',
  'save_draft',
  'defer_step',
  'skip_step',
  'apply_step',
  'execute_first_mission',
  'record_first_mission',
  'reset',
] as const;

export type OnboardingJourneyStepId = (typeof ONBOARDING_JOURNEY_STEP_IDS)[number];
export type OnboardingJourneyIntentStatus = (typeof ONBOARDING_JOURNEY_INTENT_STATUSES)[number];
export type OnboardingJourneyStepStatus = OnboardingJourneyIntentStatus | 'done' | 'blocked';
export type OnboardingUnifiedActionName = (typeof ONBOARDING_UNIFIED_ACTION_NAMES)[number];
export type OnboardingJourneySurface = (typeof ONBOARDING_JOURNEY_SURFACES)[number];

export function onboardingNonSecretString(maxLength: number) {
  return z.string().trim().min(1).max(maxLength).refine(
    (value) => !containsOnboardingCredentialMaterial(value),
    'Credential material is not allowed in onboarding state.',
  );
}

const identifierSchema = onboardingNonSecretString(120);
const safeTextSchema = onboardingNonSecretString(500);
const optionalAnswerSchema = onboardingNonSecretString(1000).nullable().optional();
const avatarAnswerSchema = onboardingNonSecretString(512).refine(
  isAssistantAvatarValue,
  'Unsupported avatar selection.',
);
const onboardingLocaleSchema = onboardingNonSecretString(64).transform((value, context) => {
  const locale = resolveLocaleTag(value);
  if (!locale) {
    context.addIssue({ code: 'custom', message: 'Unsupported onboarding locale.' });
    return z.NEVER;
  }
  return locale;
});

export const OnboardingScopeSchema = z.object({
  subjectId: identifierSchema,
  workspaceId: identifierSchema,
}).strict();
export type OnboardingScope = z.infer<typeof OnboardingScopeSchema>;

export const OnboardingPersonalizationAnswersSchema = z.object({
  agentName: optionalAnswerSchema,
  avatar: avatarAnswerSchema.nullable().optional(),
  userName: optionalAnswerSchema,
  preferredAddress: optionalAnswerSchema,
  primaryLanguage: optionalAnswerSchema,
  preferredTone: optionalAnswerSchema,
  responseDensity: optionalAnswerSchema,
  initiativeLevel: optionalAnswerSchema,
  candorLevel: optionalAnswerSchema,
  challengePreference: optionalAnswerSchema,
  externalActionPosture: optionalAnswerSchema,
  domain: optionalAnswerSchema,
  learningStyle: optionalAnswerSchema,
  errorHandlingDefault: optionalAnswerSchema,
  outputFormatDefault: optionalAnswerSchema,
  weekendPolicy: optionalAnswerSchema,
  timezone: optionalAnswerSchema,
}).strict();
export type OnboardingPersonalizationAnswers = z.infer<typeof OnboardingPersonalizationAnswersSchema>;

export const OnboardingJourneyDraftSchema = z.discriminatedUnion('step', [
  z.object({
    step: z.literal('provider'),
    providerId: identifierSchema,
    modelId: identifierSchema.nullable().optional(),
  }).strict(),
  z.object({
    step: z.literal('security'),
    preset: z.enum(['personal', 'professional', 'enterprise']),
  }).strict(),
  z.object({
    step: z.literal('channels'),
    channelIds: z.array(
      identifierSchema.refine(isKnownChannelId, 'Unknown channel identifier.'),
    ).max(32),
  }).strict(),
  z.object({
    step: z.literal('personalization'),
    answers: OnboardingPersonalizationAnswersSchema,
  }).strict(),
  z.object({
    step: z.literal('first-mission'),
    templateId: identifierSchema,
  }).strict(),
]);
export type OnboardingJourneyDraft = z.infer<typeof OnboardingJourneyDraftSchema>;

const transientCredentialSchema = z.string().min(1).max(16_384);
const publicChannelAnswerSchema = z.union([
  onboardingNonSecretString(1000),
  z.array(onboardingNonSecretString(1000)).max(64),
  z.boolean(),
]);

/**
 * Operational input is never persisted as a draft. Only the explicitly named
 * credential fields may contain secrets; they are consumed by the vault/channel
 * adapter and excluded from request hashes and receipts.
 */
export const OnboardingOperationalStepSchema = z.discriminatedUnion('step', [
  z.object({
    step: z.literal('provider'),
    providerId: identifierSchema,
    modelId: identifierSchema.nullable().optional(),
    credential: transientCredentialSchema.optional(),
  }).strict(),
  z.object({
    step: z.literal('security'),
    preset: z.enum(['personal', 'professional', 'enterprise']),
  }).strict(),
  z.object({
    step: z.literal('channels'),
    channelId: identifierSchema.refine(isKnownChannelId, 'Unknown channel identifier.'),
    mode: identifierSchema.optional(),
    answers: z.record(identifierSchema, publicChannelAnswerSchema).default({}),
    credentials: z.record(identifierSchema, transientCredentialSchema).default({}),
  }).strict(),
  z.object({
    step: z.literal('personalization'),
    answers: OnboardingPersonalizationAnswersSchema,
  }).strict(),
]);
export type OnboardingOperationalStep = z.infer<typeof OnboardingOperationalStepSchema>;

export const OnboardingJourneyDraftsSchema = z.object({
  provider: z.object({
    providerId: identifierSchema,
    modelId: identifierSchema.nullable(),
  }).strict().nullable(),
  security: z.object({
    preset: z.enum(['personal', 'professional', 'enterprise']),
  }).strict().nullable(),
  channels: z.object({
    channelIds: z.array(
      identifierSchema.refine(isKnownChannelId, 'Unknown channel identifier.'),
    ).max(32),
  }).strict().nullable(),
  personalization: z.object({
    answers: OnboardingPersonalizationAnswersSchema,
  }).strict().nullable(),
  firstMission: z.object({
    templateId: identifierSchema,
  }).strict().nullable(),
}).strict();
export type OnboardingJourneyDrafts = z.infer<typeof OnboardingJourneyDraftsSchema>;

export const OnboardingJourneyStepIntentsSchema = z.object({
  installation: z.enum(ONBOARDING_JOURNEY_INTENT_STATUSES),
  profile: z.enum(ONBOARDING_JOURNEY_INTENT_STATUSES),
  provider: z.enum(ONBOARDING_JOURNEY_INTENT_STATUSES),
  security: z.enum(ONBOARDING_JOURNEY_INTENT_STATUSES),
  channels: z.enum(ONBOARDING_JOURNEY_INTENT_STATUSES),
  personalization: z.enum(ONBOARDING_JOURNEY_INTENT_STATUSES),
  'first-mission': z.enum(ONBOARDING_JOURNEY_INTENT_STATUSES),
}).strict();
export type OnboardingJourneyStepIntents = z.infer<typeof OnboardingJourneyStepIntentsSchema>;

export const OnboardingFirstMissionReceiptSchema = z.object({
  missionId: identifierSchema,
  receiptId: identifierSchema,
  recordedAt: z.string().datetime(),
}).strict();
export type OnboardingFirstMissionReceipt = z.infer<typeof OnboardingFirstMissionReceiptSchema>;

export const OnboardingJourneyStateSchema = z.object({
  startedAt: z.string().datetime().nullable(),
  surface: z.enum(ONBOARDING_JOURNEY_SURFACES),
  locale: onboardingLocaleSchema,
  stepIntents: OnboardingJourneyStepIntentsSchema,
  drafts: OnboardingJourneyDraftsSchema,
  firstMissionReceipt: OnboardingFirstMissionReceiptSchema.nullable(),
}).strict();
export type OnboardingJourneyState = z.infer<typeof OnboardingJourneyStateSchema>;

export const OnboardingActionReceiptSchema = z.object({
  actionId: identifierSchema,
  action: z.enum(ONBOARDING_UNIFIED_ACTION_NAMES),
  requestHash: z.string().regex(/^[a-f0-9]{64}$/),
  resultingRevision: z.number().int().nonnegative(),
  occurredAt: z.string().datetime(),
  outcome: z.literal('applied'),
  evidenceRefs: z.array(safeTextSchema).max(16),
}).strict();
export type OnboardingActionReceipt = z.infer<typeof OnboardingActionReceiptSchema>;

const actionEnvelopeSchema = z.object({
  actionId: identifierSchema,
  expectedRevision: z.number().int().nonnegative(),
  subjectId: identifierSchema.default('local-user'),
  workspaceId: identifierSchema.default(ONBOARDING_DEFAULT_WORKSPACE_ID),
}).strict();

export const OnboardingUnifiedActionSchema = z.discriminatedUnion('action', [
  actionEnvelopeSchema.extend({
    action: z.literal('start'),
    surface: z.enum(ONBOARDING_JOURNEY_SURFACES).optional(),
    locale: onboardingLocaleSchema.optional(),
  }).strict(),
  actionEnvelopeSchema.extend({
    action: z.literal('select_profile'),
    profileId: z.enum(['personal', 'creator', 'developer', 'business', 'power']),
  }).strict(),
  actionEnvelopeSchema.extend({
    action: z.literal('save_draft'),
    draft: OnboardingJourneyDraftSchema,
  }).strict(),
  actionEnvelopeSchema.extend({
    action: z.literal('defer_step'),
    stepId: z.enum(ONBOARDING_JOURNEY_STEP_IDS),
  }).strict(),
  actionEnvelopeSchema.extend({
    action: z.literal('skip_step'),
    stepId: z.enum(ONBOARDING_JOURNEY_STEP_IDS),
  }).strict(),
  actionEnvelopeSchema.extend({
    action: z.literal('apply_step'),
    operation: OnboardingOperationalStepSchema,
  }).strict(),
  actionEnvelopeSchema.extend({
    action: z.literal('execute_first_mission'),
    templateId: identifierSchema,
  }).strict(),
  actionEnvelopeSchema.extend({
    action: z.literal('record_first_mission'),
    missionId: identifierSchema,
    receiptId: identifierSchema,
  }).strict(),
  actionEnvelopeSchema.extend({
    action: z.literal('reset'),
  }).strict(),
]);
export type OnboardingUnifiedAction = z.infer<typeof OnboardingUnifiedActionSchema>;
export type OnboardingUnifiedActionInput = z.input<typeof OnboardingUnifiedActionSchema>;

export type OnboardingJourneyChannelEvidence = {
  configuredChannelIds: string[];
  readyChannelIds: string[];
  healthyChannelIds: string[];
  attentionChannelIds: string[];
  blocked?: boolean;
  evidenceRefs: string[];
};

export type OnboardingJourneyEvidence = {
  channels?: OnboardingJourneyChannelEvidence;
  provider: {
    ready: boolean;
    blocked?: boolean;
    status: 'ready' | 'missing_auth' | 'needs_probe' | 'attention' | 'blocked';
    activeProvider: string | null;
    activeModel: string | null;
    readyProviderCount: number;
    evidenceRefs: string[];
  };
  security: {
    ready: boolean;
    blocked?: boolean;
    activePreset: string | null;
    evidenceRefs: string[];
  };
  personalization: {
    ready: boolean;
    blocked?: boolean;
    identityName: string | null;
    missingFields: string[];
    evidenceRefs: string[];
  };
};

export type OnboardingJourneyEvidencePort = {
  inspect(scope: OnboardingScope): OnboardingJourneyEvidence;
};

export type OnboardingJourneyStep = {
  id: OnboardingJourneyStepId;
  status: OnboardingJourneyStepStatus;
  required: boolean;
  evidenceRefs: string[];
};

export type OnboardingJourneySnapshot = {
  contractVersion: typeof ONBOARDING_JOURNEY_CONTRACT_VERSION;
  scope: OnboardingScope;
  revision: number;
  generatedAt: string;
  startedAt: string | null;
  surface: OnboardingJourneySurface;
  locale: SupportedLocale;
  status: 'in_progress' | 'ready' | 'attention';
  currentStep: OnboardingJourneyStepId | null;
  steps: OnboardingJourneyStep[];
  drafts: OnboardingJourneyDrafts;
  provider: OnboardingJourneyEvidence['provider'];
  channels: OnboardingJourneyChannelEvidence;
  personalization: OnboardingJourneyEvidence['personalization'];
  firstMissionReceipt: OnboardingFirstMissionReceipt | null;
  availableActions: OnboardingUnifiedActionName[];
};

export type OnboardingUnifiedActionResult = {
  snapshot: OnboardingJourneySnapshot;
  receipt: OnboardingActionReceipt;
  replayed: boolean;
};
