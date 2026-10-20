/**
 * MetricNodeView — canvas-styled KPI: tabular monospace value, label and an
 * optional trend/delta indicator.
 */

import type { ReactElement } from 'react';
import { CanvasDesignTokens } from '../tokens.js';
import type { CanvasMetricNode } from '../../../../domain/surface/canvas/domain/CanvasNodeSchemas.js';

const TREND_GLYPH: Record<NonNullable<CanvasMetricNode['trend']>, string> = {
  up: '↑',
  down: '↓',
  flat: '→',
};

const TREND_COLOR: Record<NonNullable<CanvasMetricNode['trend']>, string> = {
  up: CanvasDesignTokens.colors.status.positive,
  down: CanvasDesignTokens.colors.status.negative,
  flat: CanvasDesignTokens.colors.status.neutral,
};

export function MetricNodeView(props: { node: CanvasMetricNode }): ReactElement {
  const { node } = props;
  const valueText = typeof node.value === 'number' ? String(node.value) : node.value;
  return (
    <div
      data-canvas-type="metric"
      style={{
        background: CanvasDesignTokens.colors.surface.card,
        border: `1px solid ${CanvasDesignTokens.colors.border.subtle}`,
        borderRadius: CanvasDesignTokens.radii.md,
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        minWidth: 0,
      }}
    >
      <span
        style={{
          fontFamily: CanvasDesignTokens.typography.sans,
          fontSize: 11.5,
          fontWeight: 500,
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          color: CanvasDesignTokens.colors.text.muted,
        }}
      >
        {node.label}
      </span>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span
          style={{
            fontFamily: CanvasDesignTokens.typography.mono,
            fontVariantNumeric: 'tabular-nums',
            fontSize: 22,
            fontWeight: 600,
            color: CanvasDesignTokens.colors.text.primary,
          }}
        >
          {valueText}
        </span>
        {node.unit ? (
          <span
            style={{
              fontFamily: CanvasDesignTokens.typography.mono,
              fontSize: 12,
              color: CanvasDesignTokens.colors.text.secondary,
            }}
          >
            {node.unit}
          </span>
        ) : null}
        {node.trend ? (
          <span
            style={{
              fontFamily: CanvasDesignTokens.typography.mono,
              fontSize: 13,
              fontWeight: 600,
              color: TREND_COLOR[node.trend],
            }}
          >
            {TREND_GLYPH[node.trend]}
            {node.delta ? ` ${node.delta}` : ''}
          </span>
        ) : null}
      </div>
    </div>
  );
}
