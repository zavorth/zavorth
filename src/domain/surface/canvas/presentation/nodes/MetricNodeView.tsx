/**
 * MetricNodeView — Beds-styled KPI: tabular monospace value, label and an
 * optional trend/delta indicator.
 */

import type { ReactElement } from 'react';
import { CanvasBedsTokens } from '../tokens.js';
import type { CanvasMetricNode } from '../../domain/CanvasNodeSchemas.js';

const TREND_GLYPH: Record<NonNullable<CanvasMetricNode['trend']>, string> = {
  up: '↑',
  down: '↓',
  flat: '→',
};

const TREND_COLOR: Record<NonNullable<CanvasMetricNode['trend']>, string> = {
  up: CanvasBedsTokens.color.positive,
  down: CanvasBedsTokens.color.negative,
  flat: CanvasBedsTokens.color.neutral,
};

export function MetricNodeView(props: { node: CanvasMetricNode }): ReactElement {
  const { node } = props;
  const valueText = typeof node.value === 'number' ? String(node.value) : node.value;
  return (
    <div
      data-canvas-type="metric"
      style={{
        background: CanvasBedsTokens.color.card,
        border: `1px solid ${CanvasBedsTokens.color.borderSubtle}`,
        borderRadius: CanvasBedsTokens.radius.md,
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        minWidth: 0,
      }}
    >
      <span
        style={{
          fontFamily: CanvasBedsTokens.font.sans,
          fontSize: 11.5,
          fontWeight: 500,
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          color: CanvasBedsTokens.color.textMuted,
        }}
      >
        {node.label}
      </span>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span
          style={{
            fontFamily: CanvasBedsTokens.font.mono,
            fontVariantNumeric: 'tabular-nums',
            fontSize: 22,
            fontWeight: 600,
            color: CanvasBedsTokens.color.textPrimary,
          }}
        >
          {valueText}
        </span>
        {node.unit ? (
          <span
            style={{
              fontFamily: CanvasBedsTokens.font.mono,
              fontSize: 12,
              color: CanvasBedsTokens.color.textSecondary,
            }}
          >
            {node.unit}
          </span>
        ) : null}
        {node.trend ? (
          <span
            style={{
              fontFamily: CanvasBedsTokens.font.mono,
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
