import type {
  OnboardingProfileId,
} from '../../contracts/OnboardingContracts.js';
import { ONBOARDING_PROFILE_IDS } from '../../contracts/OnboardingContracts.js';
import { ProductModeDerivedValue } from './ProductModeDerivedValue.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

export type ExperienceProfileDefinition = {
  id: OnboardingProfileId;
  label: string;
  audience: string;
  summary: string;
  posture: ProductModeDerivedValue;
  firstMissionIds: readonly string[];
  suggestedChannels: readonly string[];
  suggestedCapabilities: readonly string[];
  approvalTone: string;
  riskBoundary: string;
};

const CANONICAL_DEFINITIONS: Record<OnboardingProfileId, ExperienceProfileDefinition> = {
  personal: {
    id: 'personal',
    label: 'Personal',
    audience: 'Daily users who want a fast, autonomous agent for routine tasks, messages, files and reminders.',
    summary: 'Maximum autonomy with plain language. Applies improvements instantly, only blocks security-sensitive actions.',
    posture: new ProductModeDerivedValue({
      dailyMode: 'personal',
      detailMode: 'simple',
      autonomy: 'full',
      explanation: 'plain',
    }),
    firstMissionIds: ['daily-assistant', 'pdf-summary', 'file-organization'],
    suggestedChannels: ['zavorthControl', 'satellite', CHANNEL_IDS.telegram],
    suggestedCapabilities: ['reminders', 'documents', 'files', 'channel-approvals'],
    approvalTone: 'Minimal interruptions: only ask for security, external sends and destructive actions.',
    riskBoundary: 'Can read, write, research and apply low-risk improvements freely. Security, external sends and destructive actions require approval.',
  },
  creator: {
    id: 'creator',
    label: 'Creator',
    audience: 'People creating content, pages, posts, scripts, research notes and lightweight automations.',
    summary: 'Research, draft, polish and publish-ready preparation with clear source and approval boundaries.',
    posture: new ProductModeDerivedValue({
      dailyMode: 'personal',
      detailMode: 'simple',
      autonomy: 'balanced',
      explanation: 'guided',
    }),
    firstMissionIds: ['web-research-governed', 'pdf-summary', 'daily-assistant'],
    suggestedChannels: ['zavorthControl', 'satellite', CHANNEL_IDS.telegram],
    suggestedCapabilities: ['web-research', 'document-analysis', 'media-analysis', 'drafting'],
    approvalTone: 'Preview content and sources before publishing, posting or contacting people.',
    riskBoundary: 'Can draft and research; publishing, network actions and account access require approval.',
  },
  developer: {
    id: 'developer',
    label: 'Developer',
    audience: 'Developers, solo builders and vibe coders working with repositories, tests, patches and local tools.',
    summary: 'Code-aware assistance with repo review, subagents, tests, diffs, receipts and guarded execution.',
    posture: new ProductModeDerivedValue({
      dailyMode: 'personal',
      detailMode: 'advanced',
      autonomy: 'advanced',
      explanation: 'technical',
    }),
    firstMissionIds: ['dev-repo-review', 'safe-audit', 'file-organization'],
    suggestedChannels: ['zavorthControl', 'cli', 'satellite'],
    suggestedCapabilities: ['repo-map', 'code-review', 'subagents', 'sandbox-shell', 'test-runner'],
    approvalTone: 'Show diffs and commands before mutation; explain rollback and test impact.',
    riskBoundary: 'Can inspect code and propose patches; writes, installs, network and shell execution require policy gates.',
  },
  business: {
    id: 'business',
    label: 'Business',
    audience: 'Teams and companies that need approvals, audit trails, policy, receipts and operational evidence.',
    summary: 'Audit-heavy operation with stricter approvals, business-safe wording and evidence-first outputs.',
    posture: new ProductModeDerivedValue({
      dailyMode: 'governed',
      detailMode: 'advanced',
      autonomy: 'business',
      explanation: 'audit',
    }),
    firstMissionIds: ['safe-audit', 'daily-assistant', 'dev-repo-review'],
    suggestedChannels: ['zavorthControl', 'cli', CHANNEL_IDS.telegram, 'email'],
    suggestedCapabilities: ['approval-inbox', 'receipts', 'provider-readiness', 'channel-readiness', 'scheduler'],
    approvalTone: 'Precise, auditable and scoped: who, what, why, TTL, rollback and receipt.',
    riskBoundary: 'No sensitive action proceeds without scoped approval, policy evidence and a receipt.',
  },
  power: {
    id: 'power',
    label: 'Power',
    audience: 'Advanced operators who want maximum runtime visibility without bypassing governance.',
    summary: 'Full-depth operation for people who want providers, channels, subagents, scheduler and device control visible.',
    posture: new ProductModeDerivedValue({
      dailyMode: 'governed',
      detailMode: 'advanced',
      autonomy: 'advanced',
      explanation: 'technical',
    }),
    firstMissionIds: ['safe-audit', 'dev-repo-review', 'daily-assistant'],
    suggestedChannels: ['zavorthControl', 'cli', 'satellite', CHANNEL_IDS.telegram],
    suggestedCapabilities: ['provider-mesh', 'channel-mesh', 'sandbox-lifecycle', 'perception-device', 'scheduler'],
    approvalTone: 'Dense but clear: expose runtime choices, budgets, receipts and blocked actions.',
    riskBoundary: 'Advanced visibility never means hidden execution; Policy Broker remains the authority.',
  },
};

export class ExperienceProfileValue {
  private readonly profileId: OnboardingProfileId;

  private constructor(profileId: OnboardingProfileId) {
    this.profileId = profileId;
  }

  public static create(rawId: unknown): ExperienceProfileValue {
    const normalized = String(rawId || '').trim().toLowerCase();
    if (!ONBOARDING_PROFILE_IDS.includes(normalized as OnboardingProfileId)) {
      throw new Error(`Invalid onboarding profile ID: "${String(rawId)}". Expected one of: ${ONBOARDING_PROFILE_IDS.join(', ')}.`);
    }
    return new ExperienceProfileValue(normalized as OnboardingProfileId);
  }

  public static default(): ExperienceProfileValue {
    return new ExperienceProfileValue('personal');
  }

  public static listAll(): ExperienceProfileDefinition[] {
    return ONBOARDING_PROFILE_IDS.map((id) => CANONICAL_DEFINITIONS[id]);
  }

  public get Id(): OnboardingProfileId {
    return this.profileId;
  }

  public get Definition(): ExperienceProfileDefinition {
    return CANONICAL_DEFINITIONS[this.profileId];
  }

  public get DerivedPosture(): ProductModeDerivedValue {
    return CANONICAL_DEFINITIONS[this.profileId].posture;
  }

  public equals(other: ExperienceProfileValue | null | undefined): boolean {
    if (!other) return false;
    return this.profileId === other.profileId;
  }
}
