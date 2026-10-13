/**
 * TickerNodeView — Beds-styled horizontal telemetry strip.
 */

import type { ReactElement } from 'react';
import { CanvasBedsTokens } from '../tokens.js';
import type { CanvasTickerNode } from '../../domain/CanvasNodeSchemas.js';

export function TickerNodeView(props: { node: CanvasTickerNode }): ReactElement {
  const { node } = props;
  return (
    <div
      data-canvas-type="ticker"
      style={{
        background: CanvasBedsTokens.color.elevated,
        border: `1px solid ${CanvasBedsTokens.color.borderSubtle}`,
        borderRadius: CanvasBedsTokens.radius.pill,
        padding: '6px 16px',
        display: 'flex',
        alignItems: 'center',
        gap: 18,
        overflow: 'hidden',
        minWidth: 0,
        whiteSpace: 'nowrap',
      }}
    >
      {node.items.map((item, index) => (
        <span key={`${index}-${item.label}`} style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
          <span
            style={{
              fontFamily: CanvasBedsTokens.font.sans,
              fontSize: 11.5,
              color: CanvasBedsTokens.color.textSecondary,
            }}
          >
            {item.label}
          </span>
          <span
            style={{
              fontFamily: CanvasBedsTokens.font.mono,
              fontVariantNumeric: 'tabular-nums',
              fontSize: 12,
              fontWeight: 600,
              color: CanvasBedsTokens.color.textPrimary,
            }}
          >
            {item.value}
          </span>
          {index < node.items.length - 1 ? (
            <span
              style={{
                width: 4,
                height: 4,
                borderRadius: CanvasBedsTokens.radius.pill,
                background: CanvasBedsTokens.color.borderStrong,
                marginLeft: 8,
                display: 'inline-block',
              }}
            />
          ) : null}
        </span>
      ))}
    </div>
  );
}
