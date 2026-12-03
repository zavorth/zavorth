import type {
  OnboardingDerivedPosture,
  OnboardingProfileId,
} from '../../../../../domain/onboarding/contracts/OnboardingContracts.js';
import type {
  ONBOARDING_JOURNEY_CONTRACT_VERSION,
  OnboardingActionReceipt,
  OnboardingFirstMissionReceipt,
  OnboardingJourneyEvidence,
  OnboardingJourneySnapshot,
  OnboardingJourneyStepId,
  OnboardingJourneyStepStatus,
  OnboardingJourneySurface,
  OnboardingOperationalStep,
  OnboardingPersonalizationAnswers,
  OnboardingScope,
  OnboardingUnifiedActionInput,
  OnboardingUnifiedActionName,
  OnboardingUnifiedActionResult,
} from '../../../../../domain/onboarding/contracts/OnboardingJourneyContracts.js';
import type { ProviderProtocol } from '../../../../../contracts/runtime/model/index.js';
import type { ProviderCatalogEntry } from '../../../../../domain/providers/catalog/UniversalProviderCatalog.js';
import type {
  PresetMcpProfile,
  PresetSecurityProfileId,
  PresetSkillAllowMode,
  PresetSkillTrustPolicyDefault,
  SecurityOperationalPresetId,
} from '../../../../../domain/security/SecurityOperationalPreset.js';
import type { ChannelIdValue } from '../../../../../domain/channels/catalog/ChannelIdentifiers.js';
import type {
  IntegrationCapability,
  IntegrationInstallMode,
  IntegrationQuestion,
  IntegrationSupportLevel,
} from '../../../../../contracts/core/IntegrationHubContract.js';
import type { ZavorthGuidedMissionTemplate } from '../../../../../contracts/release/ZavorthFirstRunProductJourneyContract.js';
import type { SupportedLocale } from '../../../../../i18n/localization/localeContracts.js';

export type {
  ChannelIdValue,
  IntegrationCapability,
  IntegrationInstallMode,
  IntegrationQuestion,
  IntegrationSupportLevel,
  OnboardingActionReceipt,
  OnboardingDerivedPosture,
  OnboardingFirstMissionReceipt,
  OnboardingJourneyEvidence,
  OnboardingJourneySnapshot,
  OnboardingJourneyStepId,
  OnboardingJourneyStepStatus,
  OnboardingJourneySurface,
  OnboardingOperationalStep,
  OnboardingPersonalizationAnswers,
  OnboardingProfileId,
  OnboardingScope,
  OnboardingUnifiedActionInput,
  OnboardingUnifiedActionName,
  OnboardingUnifiedActionResult,
  PresetMcpProfile,
  PresetSecurityProfileId,
  PresetSkillAllowMode,
  PresetSkillTrustPolicyDefault,
  ProviderProtocol,
  SecurityOperationalPresetId,
  SupportedLocale,
};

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

export type UnifiedOnboardingProviderCategory = ProviderCatalogEntry['category'];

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
  onboardingQuestions: IntegrationQuestion[];
  configured?: boolean;
}

export type UnifiedOnboardingMissionTemplateItem = ZavorthGuidedMissionTemplate;

export interface UnifiedOnboardingLocaleRegistrySummary {
  supported: SupportedLocale[];
  catalogBacked: SupportedLocale[];
  rtl: SupportedLocale[];
  endonyms: Record<SupportedLocale, string>;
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
