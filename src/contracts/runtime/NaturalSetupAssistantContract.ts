import { CONTRACTS } from '../registry.js';
import type { CapabilityHubItem } from '../capability/CapabilityHubContract.js';
import type { GovernanceRecipeExecutionReceipt, GovernanceRecipePlan } from '../core/GovernanceRecipeContract.js';

export const NATURAL_SETUP_ASSISTANT_CONTRACT_VERSION = CONTRACTS.NATURAL_SETUP_ASSISTANT;

export type NaturalSetupIntentAction = 'connect' | 'configure' | 'validate' | 'inspect' | 'unknown';

export type NaturalSetupReadinessStatus =
  | 'ready_for_preview'
  | 'needs_secret_input'
  | 'needs_manual_choice'
  | 'blocked'
  | 'unknown';

export type NaturalSetupSecretInput = {
  field: string;
  valuePreview: string;
  source: 'text' | 'providedSecrets';
  secretRef: string | null;
  acceptedForPersistence: false;
};

export type NaturalSetupAssistantInput = {
  text: string;
  actorLabel?: string | null;
  locale?: string | null;
  providedSecrets?: Record<string, string | null | undefined>;
  /** Structured capability id only — free text never keyword-selects a hub item. */
  preferredCapabilityId?: string | null;
  /** Structured intent action only — free text never keyword-selects product actions. */
  action?: NaturalSetupIntentAction | null;
  /** Structured hub kind filter only — free text never keyword-selects kinds. */
  kind?: CapabilityHubItem['kind'] | null;
  /** Structured pack id when the caller already chose a pack (not free-text NLU). */
  packId?: string | null;
  approvalId?: string | null;
  persistSecrets?: boolean;
};

export type NaturalSetupDetectedIntent = {
  action: NaturalSetupIntentAction;
  confidence: number;
  targetText: string | null;
  matchedAliases: string[];
};

export type NaturalSetupSecretPlan = {
  requiredRefs: string[];
  missingRefs: string[];
  providedRefs: string[];
  detectedSecretInputs: NaturalSetupSecretInput[];
  rawSecretValuesSerialized: false;
  persistenceMode: 'disabled' | 'explicit-only';
};

export type NaturalSetupReadinessCheck = {
  id: string;
  status: 'passed' | 'next' | 'missing' | 'blocked';
  summary: string;
};

export type NaturalSetupReadiness = {
  status: NaturalSetupReadinessStatus;
  checks: NaturalSetupReadinessCheck[];
  blockers: string[];
  nextSafeAction: string;
};

export type NaturalSetupConversation = {
  headline: string;
  explanation: string;
  questions: string[];
  simpleSteps: string[];
};

export type NaturalSetupSafety = {
  previewOnly: true;
  liveActivation: false;
  secretsSerialized: false;
  approvalRequired: boolean;
  ownerApprovalRequired: boolean;
  jargonHidden: boolean;
};

export type NaturalSetupAssistantSnapshot = {
  contractVersion: typeof NATURAL_SETUP_ASSISTANT_CONTRACT_VERSION;
  generatedAt: string;
  request: {
    inputText: string;
    redactedText: string;
    actorLabel: string | null;
  };
  detectedIntent: NaturalSetupDetectedIntent;
  selectedCapability: CapabilityHubItem | null;
  governancePlan: GovernanceRecipePlan | null;
  dryRunReceipt: GovernanceRecipeExecutionReceipt | null;
  secretPlan: NaturalSetupSecretPlan;
  readiness: NaturalSetupReadiness;
  conversation: NaturalSetupConversation;
  safety: NaturalSetupSafety;
};
