/**
 * TickerNodeView — canvas-styled horizontal telemetry strip.
 */

import type { ReactElement } from 'react';
import { CanvasDesignTokens } from '../tokens.js';
import type { CanvasTickerNode } from '../../../../domain/surface/canvas/domain/CanvasNodeSchemas.js';

export function TickerNodeView(props: { node: CanvasTickerNode }): ReactElement {
  const { node } = props;
  return (
    <div
      data-canvas-type="ticker"
      style={{
        background: CanvasDesignTokens.colors.surface.elevated,
        border: `1px solid ${CanvasDesignTokens.colors.border.subtle}`,
        borderRadius: CanvasDesignTokens.radii.full,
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
              fontFamily: CanvasDesignTokens.typography.sans,
              fontSize: 11.5,
              color: CanvasDesignTokens.colors.text.secondary,
            }}
          >
            {item.label}
          </span>
          <span
            style={{
              fontFamily: CanvasDesignTokens.typography.mono,
              fontVariantNumeric: 'tabular-nums',
              fontSize: 12,
              fontWeight: 600,
              color: CanvasDesignTokens.colors.text.primary,
            }}
          >
            {item.value}
          </span>
          {index < node.items.length - 1 ? (
            <span
              style={{
                width: 4,
                height: 4,
                borderRadius: CanvasDesignTokens.radii.full,
                background: CanvasDesignTokens.colors.border.default,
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
