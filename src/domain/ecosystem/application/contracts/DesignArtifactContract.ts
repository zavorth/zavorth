import { CONTRACTS } from '../../../../contracts/registry.js';
import type { CanvasFileSnapshot } from '../../../../contracts/runtime/ExecutionEngineContract.js';

export const ZAVORTH_DESIGN_CONTRACT_VERSION = CONTRACTS.ZAVORTH_DESIGN;

export type DesignArtifactKind =
  | 'design.screen'
  | 'design.component'
  | 'design.tokens'
  | 'design.slide'
  | 'design.export';

export type DesignViewport = {
  readonly name: string;
  readonly width: number;
  readonly height: number;
};

export type DesignTokenSet = {
  readonly id: string;
  readonly name: string;
  readonly color: Record<string, string>;
  readonly spacing: Record<string, string>;
  readonly typography: Record<string, string>;
  readonly radius: Record<string, string>;
  readonly shadow: Record<string, string>;
};

export type DesignVariant = {
  readonly id: string;
  readonly label: string;
  readonly rationale: string;
  readonly tokens: DesignTokenSet;
  readonly files: CanvasFileSnapshot[];
};

export type DesignCritique = {
  readonly variantId: string;
  readonly severity: 'blocker' | 'major' | 'minor';
  readonly observation: string;
  readonly evidenceRef: string;
  readonly proposedDelta: string;
};

/**
 * DesignReference — a visual reference attached to a design generation
 * request (mock, screenshot, wireframe). Provider-agnostic: carried as
 * inline image data; providers without vision reject it loudly instead of
 * silently ignoring it.
 */
export type DesignReference = {
  readonly mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  readonly base64: string;
  readonly label?: string;
};
