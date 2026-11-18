import { CONTRACTS } from '../../../../contracts/registry.js';
import type { CanvasAttemptUsage } from '../../../../contracts/runtime/ExecutionEngineContract.js';
import type { DesignCritique, DesignTokenSet } from './DesignArtifactContract.js';
import type { ZavorthVisionArtifactRef, ZavorthVisionPolicyDecision } from '../../../../contracts/external/ZavorthVisionControlPlaneContract.js';
import type { DesignGeometryDelta } from './DesignDirectEditContract.js';

export const ZAVORTH_DESIGN_CRITIQUE_CONTRACT_VERSION = CONTRACTS.ZAVORTH_DESIGN_CRITIQUE;

export interface ContrastAuditItem {
  readonly elementSelector: string;
  readonly textColor: string;
  readonly backgroundColor: string;
  readonly contrastRatio: number;
  readonly requiredRatio: number;
  readonly passesAA: boolean;
  readonly passesAAA: boolean;
  readonly suggestedColor?: string;
  readonly targetElementId?: string;
}

export interface TapTargetAuditItem {
  readonly elementSelector: string;
  readonly width: number;
  readonly height: number;
  readonly minimumDimension: number;
  readonly passes: boolean;
  readonly targetElementId?: string;
}

export interface SemanticAuditItem {
  readonly issue: string;
  readonly elementSelector: string;
  readonly severity: 'blocker' | 'major' | 'minor';
  readonly suggestion: string;
  readonly targetElementId?: string;
}

export interface DirectEditMutationInput {
  readonly action: 'edit_text' | 'apply_geometry' | 'global_apply';
  readonly targetAnchor?: string;
  readonly targetSelector?: string;
  readonly newText?: string;
  readonly delta?: DesignGeometryDelta;
  readonly styleTransform?: Record<string, string>;
  readonly classTransform?: {
    readonly remove?: readonly string[];
    readonly add?: readonly string[];
  };
  readonly tokenKey?: string;
  readonly tokenValue?: string;
}

export interface DesignCritiqueIssue {
  readonly id: string;
  readonly severity: 'error' | 'warning' | 'info';
  readonly category: 'contrast' | 'touch_target' | 'typography' | 'token_consistency' | 'semantic';
  readonly targetElementId: string; // data-zv-id or CSS selector
  readonly message: string;
  readonly currentValue: string;
  readonly suggestedValue: string;
  readonly autoFixPayload?: DirectEditMutationInput; // Ready to dispatch to DesignDirectEditService
}

export interface DeterministicA11yAudit {
  readonly score: number; // 0 to 100
  readonly passed: boolean;
  readonly contrastIssues: readonly ContrastAuditItem[];
  readonly tapTargetIssues: readonly TapTargetAuditItem[];
  readonly semanticIssues: readonly SemanticAuditItem[];
  readonly focusIssues: readonly string[];
  readonly colorBlindWarnings: readonly string[];
  readonly issues?: readonly DesignCritiqueIssue[];
}

export interface DesignCritiqueOptions {
  readonly sessionId: string;
  readonly attemptId?: string;
  readonly variantId?: string;
  readonly captureScreenshot?: boolean;
  readonly autoFix?: boolean;
  readonly tokens?: DesignTokenSet;
  readonly chassis?: 'iphone-17-pro' | 'galaxy-s26-ultra' | 'xiaomi-15-pro' | 'desktop';
}

export interface DesignCritiqueResult {
  readonly sessionId: string;
  readonly attemptId: string;
  readonly variantId: string;
  readonly critiques: readonly DesignCritique[];
  readonly a11yAudit: DeterministicA11yAudit;
  readonly issues: readonly DesignCritiqueIssue[];
  readonly visionArtifactRef: ZavorthVisionArtifactRef | null;
  readonly visionPolicyDecision?: ZavorthVisionPolicyDecision;
  readonly promptInjectionDetected: boolean;
  readonly autoFixApplied: boolean;
  readonly autoFixAttemptId: string | null;
  readonly round: number;
  readonly usage: CanvasAttemptUsage;
  readonly summary: string;
}
