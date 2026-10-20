/**
 * CanvasDocumentRenderer — Marco G6 polymorphic dispatcher: walks the
 * validated CanvasDocument tree and renders each node family through its
 * canonical canvas-styled component, with per-node error isolation.
 */

import type { ReactElement } from 'react';
import type { CanvasDocument, CanvasNode } from '../../../domain/surface/canvas/domain/CanvasNodeSchemas.js';
import { CanvasDesignTokens } from './tokens.js';
import { CanvasErrorBoundary } from './CanvasErrorBoundary.js';
import { CardNodeView } from './nodes/CardNodeView.js';
import { ContainerNodeView } from './nodes/ContainerNodeView.js';
import { FlowNodeView } from './nodes/FlowNodeView.js';
import { MetricNodeView } from './nodes/MetricNodeView.js';
import { TickerNodeView } from './nodes/TickerNodeView.js';

export interface CanvasDocumentRendererProps {
  document: CanvasDocument;
  /** G9.3: callback for retrying a failed node. */
  onRetryNode?: (nodeId: string) => void;
}

function renderNode(node: CanvasNode, onRetry?: (nodeId: string) => void): ReactElement {
  switch (node.type) {
    case 'container':
      return (
        <ContainerNodeView node={node}>
          {node.children.map((child) => (
            <CanvasErrorBoundary key={child.id} nodeId={child.id}>
              {renderNode(child, onRetry)}
            </CanvasErrorBoundary>
          ))}
        </ContainerNodeView>
      );
    case 'card':
      return <CardNodeView node={node} onRetry={onRetry ? () => onRetry(node.id) : undefined} />;
    case 'metric':
      return <MetricNodeView node={node} />;
    case 'flow':
      return <FlowNodeView node={node} />;
    case 'ticker':
      return <TickerNodeView node={node} />;
  }
}

function renderNodeWithBoundary(node: CanvasNode, onRetry?: (nodeId: string) => void): ReactElement {
  return (
    <CanvasErrorBoundary key={node.id} nodeId={node.id}>
      {renderNode(node, onRetry)}
    </CanvasErrorBoundary>
  );
}

export function CanvasDocumentRenderer(props: CanvasDocumentRendererProps): ReactElement {
  const { document: canvasDocument, onRetryNode } = props;
  return (
    <div
      data-canvas-root={canvasDocument.canvasId}
      data-canvas-schema-version={canvasDocument.schemaVersion}
      style={{
        background: CanvasDesignTokens.colors.surface.background,
        borderRadius: '14px',
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        fontFamily: CanvasDesignTokens.typography.sans,
        minWidth: 0,
      }}
    >
      <span
        style={{
          fontFamily: CanvasDesignTokens.typography.sans,
          fontSize: 15,
          fontWeight: 700,
          color: CanvasDesignTokens.colors.text.primary,
        }}
      >
        {canvasDocument.title}
      </span>
      {canvasDocument.nodes.map((node) => renderNodeWithBoundary(node, onRetryNode))}
    </div>
  );
}
