import type { CanvasAttemptUsage } from '../runtime/ExecutionEngineContract.js';
import type { DesignCritique } from './DesignArtifactContract.js';
import type { ZavorthVisionArtifactRef, ZavorthVisionPolicyDecision } from '../ZavorthVisionControlPlaneContract.js';

export const ZAVORTH_DESIGN_CRITIQUE_CONTRACT_VERSION = '2026-05-12.z-critique-1' as const;

export interface ContrastAuditItem {
  readonly elementSelector: string;
  readonly textColor: string;
  readonly backgroundColor: string;
  readonly contrastRatio: number;
  readonly requiredRatio: number;
  readonly passesAA: boolean;
  readonly passesAAA: boolean;
  readonly suggestedColor?: string;
}

export interface TapTargetAuditItem {
  readonly elementSelector: string;
  readonly width: number;
  readonly height: number;
  readonly minimumDimension: number;
  readonly passes: boolean;
}

export interface SemanticAuditItem {
  readonly issue: string;
  readonly elementSelector: string;
  readonly severity: 'blocker' | 'major' | 'minor';
  readonly suggestion: string;
}

export interface DeterministicA11yAudit {
  readonly score: number; // 0 to 100
  readonly passed: boolean;
  readonly contrastIssues: readonly ContrastAuditItem[];
  readonly tapTargetIssues: readonly TapTargetAuditItem[];
  readonly semanticIssues: readonly SemanticAuditItem[];
  readonly focusIssues: readonly string[];
  readonly colorBlindWarnings: readonly string[];
}

export interface DesignCritiqueOptions {
  readonly sessionId: string;
  readonly attemptId?: string;
  readonly variantId?: string;
  readonly captureScreenshot?: boolean;
  readonly autoFix?: boolean;
}

export interface DesignCritiqueResult {
  readonly sessionId: string;
  readonly attemptId: string;
  readonly variantId: string;
  readonly critiques: readonly DesignCritique[];
  readonly a11yAudit: DeterministicA11yAudit;
  readonly visionArtifactRef: ZavorthVisionArtifactRef | null;
  readonly visionPolicyDecision?: ZavorthVisionPolicyDecision;
  readonly promptInjectionDetected: boolean;
  readonly autoFixApplied: boolean;
  readonly autoFixAttemptId: string | null;
  readonly round: number;
  readonly usage: CanvasAttemptUsage;
  readonly summary: string;
}
