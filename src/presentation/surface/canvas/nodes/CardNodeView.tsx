/**
 * CardNodeView — canvas-styled informational card. When the card came from
 * the G4 partial salvage (title carries the canonical diagnostic prefix) it
 * renders with a subtle left-border accent so partial recoveries are
 * visually distinguishable without alarm. The error is stated transparently
 * — no eufemisms.
 */

import type { ReactElement } from 'react';
import { CanvasDesignTokens } from '../tokens.js';
import { DIAGNOSTIC_CARD_TITLE_PREFIX } from './diagnostic.js';
import type { CanvasCardNode } from '../../../../domain/surface/canvas/domain/CanvasNodeSchemas.js';

export function CardNodeView(props: {
  node: CanvasCardNode;
  /** G9.3: retry callback rendered only on diagnostic cards. */
  onRetry?: () => void;
}): ReactElement {
  const { node, onRetry } = props;
  const isDiagnostic = node.title.startsWith(DIAGNOSTIC_CARD_TITLE_PREFIX);
  return (
    <div
      data-canvas-type="card"
      data-canvas-diagnostic={isDiagnostic || undefined}
      style={{
        background: CanvasDesignTokens.colors.surface.card,
        border: `1px solid ${CanvasDesignTokens.colors.border.subtle}`,
        borderLeft: isDiagnostic ? `2px solid ${CanvasDesignTokens.colors.status.neutral}` : undefined,
        borderRadius: CanvasDesignTokens.radii.md,
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        minWidth: 0,
      }}
    >
      <span
        style={{
          fontFamily: CanvasDesignTokens.typography.sans,
          fontSize: 13,
          fontWeight: 600,
          color: CanvasDesignTokens.colors.text.primary,
        }}
      >
        {node.title}
      </span>
      <span
        style={{
          fontFamily: CanvasDesignTokens.typography.sans,
          fontSize: 12.5,
          lineHeight: 1.5,
          color: isDiagnostic
            ? CanvasDesignTokens.colors.text.muted
            : CanvasDesignTokens.colors.text.secondary,
          whiteSpace: 'pre-wrap',
        }}
      >
        {node.body}
      </span>
      {isDiagnostic && onRetry ? (
        <button
          type="button"
          data-canvas-retry="true"
          onClick={onRetry}
          style={{
            fontFamily: CanvasDesignTokens.typography.sans,
            fontSize: 11,
            fontWeight: 600,
            color: CanvasDesignTokens.colors.status.neutral,
            background: 'transparent',
            border: `1px solid ${CanvasDesignTokens.colors.border.default}`,
            borderRadius: CanvasDesignTokens.radii.sm,
            padding: '3px 10px',
            cursor: 'pointer',
            alignSelf: 'flex-start',
          }}
        >
          Retry this block
        </button>
      ) : null}
    </div>
  );
}
