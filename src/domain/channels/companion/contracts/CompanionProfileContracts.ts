import { z } from 'zod';

/**
 * Companion profile contracts (U0.5 onboarding).
 *
 * The discovery ladder ends in ONE proposal card and ONE "yes"; this module
 * pins the persisted profile shape, the discovery source port the ladder
 * runs, and the proposal the operator answers.
 */

export const HH_MM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const DEFAULT_BRIEF_TIME = '08:00';

export const DEFAULT_QUIET_HOURS = { start: '23:00', end: '07:00' } as const;

export const COMPANION_PROFILE_SCHEMA = z
  .object({
    version: z.literal(1),
    watchSources: z.array(z.string().trim().min(1)),
    briefTime: z.string().regex(HH_MM_PATTERN),
    quietHours: z
      .object({
        start: z.string().regex(HH_MM_PATTERN),
        end: z.string().regex(HH_MM_PATTERN),
      }),
    onboardedAt: z.string(),
    notes: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export type CompanionProfile = z.infer<typeof COMPANION_PROFILE_SCHEMA>;

export interface CompanionDiscoveryCandidate {
  readonly kind: 'connector' | 'repository';
  readonly id: string;
  readonly label: string;
}

export interface ICompanionDiscoverySource {
  readonly sourceKind: CompanionDiscoveryCandidate['kind'];
  discover(): Promise<CompanionDiscoveryCandidate[]>;
}

export interface CompanionSetupProposal {
  readonly candidates: readonly CompanionDiscoveryCandidate[];
  readonly questions: readonly string[];
  readonly card: string;
}

export class CompanionProfileValidationError extends Error {
  public readonly issues: string[];

  public constructor(issues: string[], message: string = `Invalid companion profile: ${issues.join('; ')}`) {
    super(message);
    this.name = 'CompanionProfileValidationError';
    this.issues = issues;
  }
}
