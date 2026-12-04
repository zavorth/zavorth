import { CONTRACTS } from '../registry.js';
import type { ApprovalPostureRiskLevel } from '../../domain/governance/posture/ApprovalPostureContract.js';

export const TRUST_LEDGER_CONTRACT_VERSION = CONTRACTS.TRUST_LEDGER;

export type TrustGraduationTier = 'base' | 'low' | 'medium' | 'high';

export interface TrustPromotionRule {
  readonly fromTier: TrustGraduationTier;
  readonly toTier: TrustGraduationTier;
  readonly promoteAfter: number;
  readonly maxAllowedRiskLevel: ApprovalPostureRiskLevel;
}

export interface TrustDemotionRule {
  readonly demoteOnFailure: boolean;
  readonly demoteOnDrift: boolean;
  readonly demoteOnAnomaly: boolean;
  readonly fallbackTier: TrustGraduationTier;
}

export interface TrustLedgerPolicy {
  readonly windowMs: number;
  readonly promoteAfter: readonly TrustPromotionRule[];
  readonly demoteOn: TrustDemotionRule;
  readonly postureCeilings: Readonly<Record<string, TrustGraduationTier>>;
}

export const DEFAULT_TRUST_LEDGER_POLICY: TrustLedgerPolicy = {
  windowMs: 7 * 24 * 60 * 60 * 1000,
  promoteAfter: [
    {
      fromTier: 'base',
      toTier: 'low',
      promoteAfter: 10,
      maxAllowedRiskLevel: 'low',
    },
    {
      fromTier: 'low',
      toTier: 'medium',
      promoteAfter: 30,
      maxAllowedRiskLevel: 'medium',
    },
  ],
  demoteOn: {
    demoteOnFailure: true,
    demoteOnDrift: true,
    demoteOnAnomaly: true,
    fallbackTier: 'base',
  },
  postureCeilings: {
    conservative: 'base',
    balanced: 'low',
    advanced: 'medium',
    business: 'medium',
    owner: 'high',
  },
};

export interface TrustReputationRecord {
  readonly entityId: string;
  readonly namespace: string;
  readonly currentTier: TrustGraduationTier;
  readonly cleanReceiptCount: number;
  readonly failureCount: number;
  readonly evidenceReceiptIds: readonly string[];
  readonly lastGraduatedAt: string | null;
  readonly lastDemotedAt: string | null;
  readonly lastEvaluatedAt: string;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export interface TrustEvaluationResult {
  readonly eligible: boolean;
  readonly entityId: string;
  readonly currentTier: TrustGraduationTier;
  readonly effectiveTier: TrustGraduationTier;
  readonly reason: string;
  readonly evidenceReceiptIds: readonly string[];
  readonly postureCeilingRespected: boolean;
}

export interface TrustUsageSignal {
  readonly entityId: string;
  readonly namespace?: string;
  readonly successes: number;
  readonly failures: number;
  readonly receiptIds?: readonly string[];
  readonly timestamp?: string;
}
