/**
 * FlowNodeView — Beds-styled progress flow: connected steps with per-status
 * visuals (pending / active / done / failed).
 */

import type { ReactElement } from 'react';
import { CanvasBedsTokens } from '../tokens.js';
import type { CanvasFlowNode, CanvasFlowNode as FlowModel } from '../../domain/CanvasNodeSchemas.js';

const STATUS_STYLE: Record<
  NonNullable<FlowModel['steps'][number]['status']>,
  { color: string; border: string; weight: number }
> = {
  pending: { color: CanvasBedsTokens.color.textMuted, border: CanvasBedsTokens.color.borderStrong, weight: 400 },
  active: { color: CanvasBedsTokens.color.textPrimary, border: 'rgba(255, 255, 255, 0.45)', weight: 600 },
  done: { color: CanvasBedsTokens.color.positive, border: 'rgba(84, 214, 144, 0.4)', weight: 500 },
  failed: { color: CanvasBedsTokens.color.negative, border: 'rgba(255, 107, 107, 0.4)', weight: 600 },
};

function StepPill(props: { label: string; status: NonNullable<FlowModel['steps'][number]['status']>; isLast: boolean }): ReactElement {
  const { label, status, isLast } = props;
  const style = STATUS_STYLE[status];
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
      <span
        style={{
          fontFamily: CanvasBedsTokens.font.sans,
          fontSize: 11.5,
          fontWeight: style.weight,
          color: style.color,
          border: `1px solid ${style.border}`,
          borderRadius: CanvasBedsTokens.radius.pill,
          padding: '3px 10px',
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </span>
      {!isLast ? (
        <span
          style={{
            width: 14,
            height: 1,
            background: CanvasBedsTokens.color.borderStrong,
            flexShrink: 0,
          }}
        />
      ) : null}
    </div>
  );
}

export function FlowNodeView(props: { node: CanvasFlowNode }): ReactElement {
  const { node } = props;
  const steps = node.steps;
  return (
    <div
      data-canvas-type="flow"
      style={{
        background: CanvasBedsTokens.color.card,
        border: `1px solid ${CanvasBedsTokens.color.borderSubtle}`,
        borderRadius: CanvasBedsTokens.radius.md,
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        minWidth: 0,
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
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        {steps.map((step, index) => (
          <StepPill
            key={`${index}-${step.label}`}
            label={step.label}
            status={step.status ?? 'pending'}
            isLast={index === steps.length - 1}
          />
        ))}
      </div>
    </div>
  );
}
