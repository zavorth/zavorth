import { CONTRACTS } from '../../../../contracts/registry.js';
import type { CanvasAttemptUsage } from '../../../../contracts/runtime/ExecutionEngineContract.js';
import type { DesignAnchorKind } from './DesignSelectionContract.js';

export const ZAVORTH_DIRECT_EDIT_CONTRACT_VERSION = CONTRACTS.ZAVORTH_DIRECT_EDIT;

export interface DesignTextEdit {
  readonly id: string;
  readonly sessionId: string;
  readonly attemptId: string;
  readonly round: number;
  readonly anchor: DesignAnchorKind;
  readonly targetSelector: string;
  readonly stableId: string | null;
  readonly newText: string;
  readonly previousText: string | null;
  readonly sanitized: boolean;
  readonly appliedAt: string;
}

export interface DesignTextEditInput {
  readonly sessionId: string;
  readonly targetAnchor?: string;
  readonly elementId?: string;
  readonly selector?: string;
  readonly newText: string;
  readonly attemptId?: string;
  readonly previousText?: string | null;
  readonly author?: string;
  readonly summary?: string;
  readonly requestedBy?: string;
}

export interface DesignTextEditResult {
  readonly textEdit: DesignTextEdit;
  readonly sessionId: string;
  readonly previousAttemptId: string;
  readonly newAttemptId: string;
  readonly round: number;
  readonly previewUrl: string | null;
  readonly usage: CanvasAttemptUsage;
  readonly modifiedFile: string;
  readonly summary: string;
}

export interface DesignGeometryDelta {
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
  readonly margin?: string;
  readonly padding?: string;
  readonly transform?: string;
  readonly color?: string;
  readonly 'border-radius'?: string;
}

export interface DesignGeometryInput {
  readonly sessionId: string;
  readonly targetAnchor: string;
  readonly delta: DesignGeometryDelta;
  readonly attemptId?: string;
  readonly commit?: boolean;
  readonly summary?: string;
}

export interface DesignGeometryResult {
  readonly sessionId: string;
  readonly targetAnchor: string;
  readonly normalizedStyles: Record<string, string>;
  readonly tokenMutations?: Record<string, string>;
  readonly committedAttemptId?: string | null;
  readonly round?: number;
  readonly usage: CanvasAttemptUsage;
}

export interface DesignAlignGuide {
  readonly type: 'vertical' | 'horizontal';
  readonly position: number;
  readonly snapDistance: number;
  readonly label: string;
}

export interface BoundingBoxInput {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ComputeAlignGuidesInput {
  readonly targetRect: BoundingBoxInput;
  readonly siblingRects: readonly BoundingBoxInput[];
  readonly snapThreshold?: number;
}

export interface DesignGlobalApplyRequest {
  readonly sessionId: string;
  readonly attemptId?: string;
  readonly targetSelector?: string;
  readonly tokenKey?: string;
  readonly tokenValue?: string;
  readonly classTransform?: {
    readonly remove?: readonly string[];
    readonly add?: readonly string[];
  };
  readonly styleTransform?: Readonly<Record<string, string>>;
  readonly requireApproval?: boolean;
  readonly userApproved?: boolean;
  readonly mutationPlanId?: string;
  readonly summary?: string;
  readonly author?: string;
}

export interface DesignGlobalApplyResult {
  readonly sessionId: string;
  readonly previousAttemptId: string;
  readonly newAttemptId: string;
  readonly round: number;
  readonly matchedElementsCount: number;
  readonly modifiedFiles: readonly string[];
  readonly diffs: readonly string[];
  readonly usage: CanvasAttemptUsage;
  readonly mutationPlanId: string | null;
  readonly isApproved: boolean;
  readonly summary: string;
}
