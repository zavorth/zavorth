/**
 * CanvasDocumentRenderer — Marco G6 polymorphic dispatcher: walks the
 * validated CanvasDocument tree and renders each node family through its
 * canonical Beds-styled component, with per-node error isolation.
 */

import type { ReactElement } from 'react';
import type { CanvasDocument, CanvasNode } from '../domain/CanvasNodeSchemas.js';
import { CanvasBedsTokens } from './tokens.js';
import { CanvasErrorBoundary } from './CanvasErrorBoundary.js';
import { CardNodeView } from './nodes/CardNodeView.js';
import { ContainerNodeView } from './nodes/ContainerNodeView.js';
import { FlowNodeView } from './nodes/FlowNodeView.js';
import { MetricNodeView } from './nodes/MetricNodeView.js';
import { TickerNodeView } from './nodes/TickerNodeView.js';

export interface CanvasDocumentRendererProps {
  document: CanvasDocument;
}

function renderNode(node: CanvasNode): ReactElement {
  switch (node.type) {
    case 'container':
      return (
        <ContainerNodeView node={node}>
          {node.children.map((child) => (
            <CanvasErrorBoundary key={child.id} nodeId={child.id}>
              {renderNode(child)}
            </CanvasErrorBoundary>
          ))}
        </ContainerNodeView>
      );
    case 'card':
      return <CardNodeView node={node} />;
    case 'metric':
      return <MetricNodeView node={node} />;
    case 'flow':
      return <FlowNodeView node={node} />;
    case 'ticker':
      return <TickerNodeView node={node} />;
  }
}

function renderNodeWithBoundary(node: CanvasNode): ReactElement {
  return (
    <CanvasErrorBoundary key={node.id} nodeId={node.id}>
      {renderNode(node)}
    </CanvasErrorBoundary>
  );
}

export function CanvasDocumentRenderer(props: CanvasDocumentRendererProps): ReactElement {
  const { document: canvasDocument } = props;
  return (
    <div
      data-canvas-root={canvasDocument.canvasId}
      data-canvas-schema-version={canvasDocument.schemaVersion}
      style={{
        background: CanvasBedsTokens.color.background,
        borderRadius: '14px',
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        fontFamily: CanvasBedsTokens.font.sans,
        minWidth: 0,
      }}
    >
      <span
        style={{
          fontFamily: CanvasBedsTokens.font.sans,
          fontSize: 15,
          fontWeight: 700,
          color: CanvasBedsTokens.color.textPrimary,
        }}
      >
        {canvasDocument.title}
      </span>
      {canvasDocument.nodes.map((node) => renderNodeWithBoundary(node))}
    </div>
  );
}
