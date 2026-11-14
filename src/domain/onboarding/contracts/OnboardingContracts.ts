import { z } from 'zod';
import { CHANNEL_IDS } from '../../channels/catalog/ChannelIdentifiers.js';

export const ONBOARDING_STATUSES = ['pending', 'in_progress', 'completed'] as const;
export type OnboardingStatus = (typeof ONBOARDING_STATUSES)[number];

export const ONBOARDING_STEPS = [1, 2, 3, 4] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export const ONBOARDING_SURFACES = ['desktop', CHANNEL_IDS.telegram, 'web', 'cli', 'channel'] as const;
export type OnboardingSurface = (typeof ONBOARDING_SURFACES)[number];

export const ONBOARDING_PROFILE_IDS = [
  'personal',
  'creator',
  'developer',
  'business',
  'power',
] as const;
export type OnboardingProfileId = (typeof ONBOARDING_PROFILE_IDS)[number];

export const ONBOARDING_DAILY_MODES = ['personal', 'governed'] as const;
export type OnboardingDailyMode = (typeof ONBOARDING_DAILY_MODES)[number];

export const ONBOARDING_DETAIL_MODES = ['simple', 'advanced'] as const;
export type OnboardingDetailMode = (typeof ONBOARDING_DETAIL_MODES)[number];

export const ONBOARDING_AUTONOMY_LEVELS = [
  'full',
  'conservative',
  'balanced',
  'advanced',
  'business',
] as const;
export type OnboardingAutonomyLevel = (typeof ONBOARDING_AUTONOMY_LEVELS)[number];

export const ONBOARDING_EXPLANATION_LEVELS = [
  'plain',
  'guided',
  'technical',
  'audit',
] as const;
export type OnboardingExplanationLevel = (typeof ONBOARDING_EXPLANATION_LEVELS)[number];

export const OnboardingLinkedProviderSchema = z.object({
  providerId: z.string().min(1),
  modelId: z.string().min(1).nullable().optional(),
  configuredAt: z.string(),
  source: z.enum(['discovered_env', 'discovered_loopback', 'user_selected', 'imported']),
});
export type OnboardingLinkedProvider = z.infer<typeof OnboardingLinkedProviderSchema>;

export const OnboardingDerivedPostureSchema = z.object({
  dailyMode: z.enum(ONBOARDING_DAILY_MODES),
  detailMode: z.enum(ONBOARDING_DETAIL_MODES),
  autonomy: z.enum(ONBOARDING_AUTONOMY_LEVELS),
  explanation: z.enum(ONBOARDING_EXPLANATION_LEVELS),
});
export type OnboardingDerivedPosture = z.infer<typeof OnboardingDerivedPostureSchema>;

export const OnboardingPersistedStateSchema = z.object({
  version: z.literal(1),
  status: z.enum(ONBOARDING_STATUSES),
  completed: z.boolean(),
  step: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  profileId: z.enum(ONBOARDING_PROFILE_IDS).nullable(),
  posture: OnboardingDerivedPostureSchema.nullable(),
  linkedProvider: OnboardingLinkedProviderSchema.nullable(),
  language: z.string().nullable(),
  surface: z.enum(ONBOARDING_SURFACES).nullable(),
  allowLearning: z.boolean().nullable(),
  startedAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable(),
});
export type OnboardingPersistedState = z.infer<typeof OnboardingPersistedStateSchema>;

export type OnboardingSnapshotView = {
  contractVersion: 'zavorth-onboarding/1';
  status: OnboardingStatus;
  completed: boolean;
  currentStep: OnboardingStep;
  headline: string;
  summary: string;
  profileId: OnboardingProfileId | null;
  posture: OnboardingDerivedPosture | null;
  linkedProvider: OnboardingLinkedProvider | null;
  language: string;
  surface: OnboardingSurface;
  allowLearning: boolean;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
  canAdvance: boolean;
};
