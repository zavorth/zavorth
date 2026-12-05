import type { ZavorthLocale } from '@zavorth/ui';

export const ONBOARDING_JOURNEY_CONTRACT_VERSION = 'zavorth-onboarding-journey/1' as const;
export const ONBOARDING_DEFAULT_WORKSPACE_ID = 'default' as const;

export const ONBOARDING_JOURNEY_SURFACES = [
  'desktop',
  'telegram',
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

export const ONBOARDING_PROFILE_IDS = [
  'personal',
  'creator',
  'developer',
  'business',
  'power',
] as const;

export const PERSONALIZATION_ANSWER_KEYS = [
  'agentName',
  'userName',
  'preferredAddress',
  'primaryLanguage',
  'preferredTone',
  'responseDensity',
  'initiativeLevel',
  'candorLevel',
  'challengePreference',
  'externalActionPosture',
  'domain',
  'learningStyle',
  'errorHandlingDefault',
  'outputFormatDefault',
  'weekendPolicy',
  'timezone',
] as const;

export type OnboardingJourneyStepId = (typeof ONBOARDING_JOURNEY_STEP_IDS)[number];
export type OnboardingJourneyIntentStatus = (typeof ONBOARDING_JOURNEY_INTENT_STATUSES)[number];
export type OnboardingJourneyStepStatus = OnboardingJourneyIntentStatus | 'done' | 'blocked';
export type OnboardingUnifiedActionName = (typeof ONBOARDING_UNIFIED_ACTION_NAMES)[number];
export type OnboardingJourneySurface = (typeof ONBOARDING_JOURNEY_SURFACES)[number];
export type OnboardingProfileId = (typeof ONBOARDING_PROFILE_IDS)[number];
export type PersonalizationAnswerKey = (typeof PERSONALIZATION_ANSWER_KEYS)[number];

export type SupportedLocale = ZavorthLocale | 'phi';

export type OnboardingDailyMode = 'personal' | 'governed';
export type OnboardingDetailMode = 'simple' | 'advanced';
export type OnboardingAutonomyLevel =
  | 'full'
  | 'conservative'
  | 'balanced'
  | 'advanced'
  | 'business';
export type OnboardingExplanationLevel = 'plain' | 'guided' | 'technical' | 'audit';

export interface OnboardingDerivedPosture {
  dailyMode: OnboardingDailyMode;
  detailMode: OnboardingDetailMode;
  autonomy: OnboardingAutonomyLevel;
  explanation: OnboardingExplanationLevel;
}

export interface OnboardingScope {
  subjectId: string;
  workspaceId: string;
}

/**
 * The answers the personalization step collects.
 *
 * The sixteen answer keys are the questions the step asks. The avatar is not
 * one of them: it is a choice the operator makes beside the questions, so it
 * travels with the answers but never becomes a question of its own.
 */
export type OnboardingPersonalizationAnswers = Partial<
  Record<PersonalizationAnswerKey, string | null>
> & {
  /**
   * The assistant's face: `emoji:<char>`, `preset:<id>` or `image:<artifactId>`.
   */
  readonly avatar?: string | null;
};

export type SecurityOperationalPresetId = 'personal' | 'professional' | 'enterprise';
export type PresetSecurityProfileId = 'personal' | 'professional' | 'enterprise';
export type PresetMcpProfile = 'safe' | 'trusted' | 'dangerous';
export type PresetSkillAllowMode = 'all' | 'explicit' | 'review' | 'none';
export type PresetSkillTrustPolicyDefault = 'allow' | 'deny';

export type ChannelIdValue =
  | 'telegram'
  | 'discord'
  | 'whatsapp'
  | 'instagram'
  | 'slack'
  | 'signal'
  | 'imessage'
  | 'teams'
  | 'email'
  | 'matrix'
  | 'feishu'
  | 'google-chat'
  | 'irc'
  | 'zalo'
  | 'wecom'
  | 'weixin'
  | 'yuanbao'
  | 'sms'
  | 'home-assistant'
  | 'voice-call'
  | 'google-meet'
  | 'line'
  | 'twitch'
  | 'qq'
  | 'nextcloud-talk'
  | 'mattermost'
  | 'synology-chat'
  | 'clickclack'
  | 'nostr'
  | 'a2a'
  | 'ntfy'
  | 'x'
  | 'twilio'
  | 'zulip';

export type ProviderProtocol =
  | 'openai_compatible'
  | 'anthropic'
  | 'anthropic_compatible'
  | 'claude_native'
  | 'gemini_native'
  | 'ollama_native'
  | 'local_openai_compatible'
  | 'gateway'
  | 'bespoke'
  | 'custom'
  | 'stdio';

export type IntegrationCapability =
  | 'chat'
  | 'code'
  | 'vision'
  | 'browser'
  | 'agents'
  | 'search'
  | 'automation'
  | 'memory';

export type IntegrationInstallMode = 'api' | 'cli' | 'docker' | 'browser' | 'mcp';
export type IntegrationSupportLevel = 'native' | 'recipe' | 'experimental' | 'manual' | 'template';

export type OnboardingJourneyDraft =
  | {
      step: 'provider';
      providerId: string;
      modelId?: string | null;
    }
  | {
      step: 'security';
      preset: SecurityOperationalPresetId;
    }
  | {
      step: 'channels';
      channelIds: ChannelIdValue[];
    }
  | {
      step: 'personalization';
      answers: OnboardingPersonalizationAnswers;
    }
  | {
      step: 'first-mission';
      templateId: string;
    };

export type OnboardingOperationalStep =
  | {
      step: 'provider';
      providerId: string;
      modelId?: string | null;
      credential?: string;
    }
  | {
      step: 'security';
      preset: SecurityOperationalPresetId;
    }
  | {
      step: 'channels';
      channelId: ChannelIdValue;
      mode?: string;
      answers: Record<string, string | string[] | boolean>;
      credentials: Record<string, string>;
    }
  | {
      step: 'personalization';
      answers: OnboardingPersonalizationAnswers;
    };

export interface OnboardingJourneyDrafts {
  provider: {
    providerId: string;
    modelId: string | null;
  } | null;
  security: {
    preset: SecurityOperationalPresetId;
  } | null;
  channels: {
    channelIds: string[];
  } | null;
  personalization: {
    answers: OnboardingPersonalizationAnswers;
  } | null;
  firstMission: {
    templateId: string;
  } | null;
}

export interface OnboardingFirstMissionReceipt {
  missionId: string;
  receiptId: string;
  recordedAt: string;
}

export interface OnboardingActionReceipt {
  actionId: string;
  action: OnboardingUnifiedActionName;
  requestHash: string;
  resultingRevision: number;
  occurredAt: string;
  outcome: 'applied';
  evidenceRefs: string[];
}

export interface OnboardingUnifiedActionEnvelope {
  actionId: string;
  expectedRevision: number;
  subjectId?: string;
  workspaceId?: string;
}

export type OnboardingUnifiedActionInput =
  | (OnboardingUnifiedActionEnvelope & {
      action: 'start';
      surface?: OnboardingJourneySurface;
      locale?: string;
    })
  | (OnboardingUnifiedActionEnvelope & {
      action: 'select_profile';
      profileId: OnboardingProfileId;
    })
  | (OnboardingUnifiedActionEnvelope & {
      action: 'save_draft';
      draft: OnboardingJourneyDraft;
    })
  | (OnboardingUnifiedActionEnvelope & {
      action: 'defer_step';
      stepId: OnboardingJourneyStepId;
    })
  | (OnboardingUnifiedActionEnvelope & {
      action: 'skip_step';
      stepId: OnboardingJourneyStepId;
    })
  | (OnboardingUnifiedActionEnvelope & {
      action: 'apply_step';
      operation: OnboardingOperationalStep;
    })
  | (OnboardingUnifiedActionEnvelope & {
      action: 'execute_first_mission';
      templateId: string;
    })
  | (OnboardingUnifiedActionEnvelope & {
      action: 'record_first_mission';
      missionId: string;
      receiptId: string;
    })
  | (OnboardingUnifiedActionEnvelope & {
      action: 'reset';
    });

export interface OnboardingJourneyChannelEvidence {
  configuredChannelIds: string[];
  readyChannelIds: string[];
  healthyChannelIds: string[];
  attentionChannelIds: string[];
  blocked?: boolean;
  evidenceRefs: string[];
}

export interface OnboardingJourneyEvidence {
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
}

export interface OnboardingJourneyStep {
  id: OnboardingJourneyStepId;
  status: OnboardingJourneyStepStatus;
  required: boolean;
  evidenceRefs: string[];
}

export interface OnboardingJourneySnapshot {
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
}

export interface OnboardingUnifiedActionResult {
  snapshot: OnboardingJourneySnapshot;
  receipt: OnboardingActionReceipt;
  replayed: boolean;
}

export interface UnifiedOnboardingProfileCatalogItem {
  id: OnboardingProfileId;
  label: string;
  audience: string;
  summary: string;
  posture: OnboardingDerivedPosture;
  firstMissionIds: string[];
  suggestedChannels: string[];
  suggestedCapabilities: string[];
  approvalTone: string;
  riskBoundary: string;
}

export interface UnifiedOnboardingProviderModelItem {
  id: string;
  name: string;
  description?: string;
  family?: string;
  contextLength?: number;
  maxInputTokens?: number;
  maxOutputTokens?: number;
  inputModalities?: string[];
  outputModalities?: string[];
  attachment?: boolean;
  parameterCount?: string | number;
  reasoning?: boolean;
  toolCall?: boolean;
  structuredOutput?: boolean;
  source: 'static' | 'dynamic';
}

export type UnifiedOnboardingProviderCategory =
  | 'cloud'
  | 'silicon'
  | 'asian_global'
  | 'search_rag'
  | 'local'
  | 'aggregator';

export type UnifiedOnboardingProviderRuntimeStatus =
  | 'ready'
  | 'missing_auth'
  | 'needs_probe'
  | 'configured'
  | 'unconfigured';

export interface UnifiedOnboardingProviderCatalogItem {
  id: string;
  name: string;
  category: UnifiedOnboardingProviderCategory;
  protocol: ProviderProtocol;
  runtimeSupported: boolean;
  selectableInDraft?: boolean;
  authType: string | null;
  configured?: boolean;
  runtimeStatus?: UnifiedOnboardingProviderRuntimeStatus;
  detectedModel?: string | null;
  models: UnifiedOnboardingProviderModelItem[];
}

export interface UnifiedOnboardingSecurityPresetSkillRule {
  sourceId: string;
  mode: PresetSkillAllowMode;
  skillNames?: string[];
  reason: string;
}

export interface UnifiedOnboardingSecurityPresetItem {
  id: SecurityOperationalPresetId;
  aliases: string[];
  label: string;
  audience: string;
  summary: string;
  securityProfile: PresetSecurityProfileId;
  mcpPolicy: {
    profile: PresetMcpProfile;
    allowlist: string[];
  };
  skillPolicy: {
    defaultPolicy: PresetSkillTrustPolicyDefault;
    allowedSourceIds: string[];
    rules: UnifiedOnboardingSecurityPresetSkillRule[];
  };
  continuousSecurity: {
    strictByDefault: boolean;
    requireBaseline: boolean;
  };
  operatorNotes: string[];
}

export interface UnifiedOnboardingChannelQuestion {
  id: string;
  label: string;
  type: 'single_choice' | 'multi_choice' | 'text' | 'boolean' | 'secret';
  required: boolean;
  help: string;
  choices?: Array<{ value: string; label: string; description: string }>;
}

export interface UnifiedOnboardingChannelCatalogItem {
  id: ChannelIdValue;
  label: string;
  aliases: string[];
  summary: string;
  description: string;
  hasManifest: boolean;
  supportLevel: IntegrationSupportLevel | null;
  category: 'remote' | 'local' | 'template' | null;
  tags: string[];
  capabilities: IntegrationCapability[];
  defaultMode: IntegrationInstallMode | null;
  safetyNotes: string[];
  goodFor: string[];
  requirementLabels?: string[];
  onboardingQuestions: UnifiedOnboardingChannelQuestion[];
  configured?: boolean;
}

export interface UnifiedOnboardingMissionTemplateItem {
  id: string;
  label: string;
  summary: string;
  prompt: string;
  defaultRisk: 'low' | 'medium' | 'high';
  requiresMutation: boolean;
  requiresNetwork: boolean;
  recommendedMode: OnboardingDailyMode;
  expectedArtifacts: string[];
}

export interface UnifiedOnboardingLocaleRegistrySummary {
  supported: SupportedLocale[];
  catalogBacked: SupportedLocale[];
  rtl: SupportedLocale[];
  endonyms: Record<string, string>;
}

export interface UnifiedOnboardingCatalogPayload {
  contractVersion: typeof ONBOARDING_JOURNEY_CONTRACT_VERSION;
  generatedAt: string;
  modelCatalog: {
    dynamicAvailable: boolean;
    usingStaticFallback: boolean;
  };
  profiles: UnifiedOnboardingProfileCatalogItem[];
  providers: UnifiedOnboardingProviderCatalogItem[];
  securityPresets: UnifiedOnboardingSecurityPresetItem[];
  channels: UnifiedOnboardingChannelCatalogItem[];
  missionTemplates: UnifiedOnboardingMissionTemplateItem[];
  locales: UnifiedOnboardingLocaleRegistrySummary;
}

export interface UnifiedOnboardingCatalogResponse {
  success: true;
  catalog: UnifiedOnboardingCatalogPayload;
}

export interface OnboardingModelPickerPayload {
  picker?: Record<string, unknown>;
  providerMeshOnboarding?: Record<string, unknown>;
  [key: string]: unknown;
}

export type UnifiedOnboardingClientErrorKind =
  | 'auth'
  | 'validation'
  | 'conflict'
  | 'network'
  | 'internal';

export interface UnifiedOnboardingClientError {
  kind: UnifiedOnboardingClientErrorKind;
  status: number;
  code: string;
  message: string;
}
