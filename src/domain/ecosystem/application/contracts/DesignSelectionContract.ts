export const ZAVORTH_DESIGN_SELECTION_VERSION = '2026-05-12.z-selection-1' as const;

export type DesignAnchorKind =
  | 'stable-id'
  | 'css-path'
  | 'text-quote'
  | 'geometry';

export interface TextQuoteAnchor {
  readonly before: string;
  readonly match: string;
  readonly after: string;
}

export interface BoundingBoxRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface DesignSelection {
  readonly id: string;
  readonly attemptId: string;
  readonly round: number;
  readonly anchor: DesignAnchorKind;
  readonly selector: string;
  readonly stableId: string | null;
  readonly textQuote: TextQuoteAnchor | null;
  readonly rect: BoundingBoxRect;
  readonly tagName: string;
  readonly computedStyles: Readonly<Record<string, string>>;
  readonly capturedAt: string;
}

export interface DesignComment {
  readonly id: string;
  readonly attemptId: string;
  readonly round: number;
  readonly selectionId: string;
  readonly author: string;
  readonly body: string;
  readonly status: 'open' | 'applied' | 'dismissed';
  readonly createdAt: string;
  readonly resolvedAt: string | null;
  readonly resultingAttemptId: string | null;
}
