/**
 * CardNodeView — Beds-styled informational card. When the card came from
 * the G4 partial salvage (title carries the canonical diagnostic prefix) it
 * renders with a subtle warning border so partial recoveries are visible.
 */

import type { ReactElement } from 'react';
import { CanvasBedsTokens } from '../tokens.js';
import { DIAGNOSTIC_CARD_TITLE_PREFIX } from './diagnostic.js';
import type { CanvasCardNode } from '../../domain/CanvasNodeSchemas.js';

export function CardNodeView(props: { node: CanvasCardNode }): ReactElement {
  const { node } = props;
  const isDiagnostic = node.title.startsWith(DIAGNOSTIC_CARD_TITLE_PREFIX);
  return (
    <div
      data-canvas-type="card"
      style={{
        background: CanvasBedsTokens.color.card,
        border: `1px solid ${isDiagnostic ? CanvasBedsTokens.color.warningBorder : CanvasBedsTokens.color.borderSubtle}`,
        borderRadius: CanvasBedsTokens.radius.md,
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        minWidth: 0,
        ...(isDiagnostic ? { background: CanvasBedsTokens.color.warning } : {}),
      }}
    >
      <span
        style={{
          fontFamily: CanvasBedsTokens.font.sans,
          fontSize: 13,
          fontWeight: 600,
          color: CanvasBedsTokens.color.textPrimary,
        }}
      >
        {node.title}
      </span>
      <span
        style={{
          fontFamily: CanvasBedsTokens.font.sans,
          fontSize: 12.5,
          lineHeight: 1.5,
          color: CanvasBedsTokens.color.textSecondary,
          whiteSpace: 'pre-wrap',
        }}
      >
        {node.body}
      </span>
    </div>
  );
}
