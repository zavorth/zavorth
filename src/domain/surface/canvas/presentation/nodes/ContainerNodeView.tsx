/**
 * ContainerNodeView — Beds-styled grouping node with grid, columns or stack
 * child layouts. Children are delegated back to the polymorphic dispatcher
 * (recursion happens at the renderer level, not here).
 */

import type { ReactElement, ReactNode } from 'react';
import { CanvasBedsTokens } from '../tokens.js';
import type { CanvasContainerNode } from '../../domain/CanvasNodeSchemas.js';

export type ContainerLayout = CanvasContainerNode['layout'];

const LAYOUT_STYLE: Record<ContainerLayout, React.CSSProperties> = {
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: 12,
    alignItems: 'stretch',
  },
  columns: {
    display: 'flex',
    flexDirection: 'row',
    gap: 12,
    alignItems: 'stretch',
  },
  stack: {
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    alignItems: 'stretch',
  },
};

export function ContainerNodeView(props: {
  node: CanvasContainerNode;
  children?: ReactNode;
}): ReactElement {
  const { node, children } = props;
  return (
    <div
      data-canvas-type="container"
      style={{
        background: CanvasBedsTokens.color.background,
        border: `1px solid ${CanvasBedsTokens.color.borderSubtle}`,
        borderRadius: CanvasBedsTokens.radius.md,
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        minWidth: 0,
      }}
    >
      {node.title ? (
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
      ) : null}
      <div style={LAYOUT_STYLE[node.layout]}>{props.children}</div>
    </div>
  );
}
