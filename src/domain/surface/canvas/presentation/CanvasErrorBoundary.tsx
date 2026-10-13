/**
 * CanvasErrorBoundary — per-node error isolation (Marco G6): a rendering
 * failure in one canvas node degrades THAT node into a warning card and
 * never breaks the whole document.
 */

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { CanvasDesignTokens } from './tokens.js';

export interface CanvasErrorBoundaryProps {
  /** Node id being rendered (for diagnostics). */
  nodeId: string;
  children?: ReactNode;
}

interface CanvasErrorBoundaryState {
  error: Error | null;
}

export class CanvasErrorBoundary extends Component<
  CanvasErrorBoundaryProps,
  CanvasErrorBoundaryState
> {
  public state: CanvasErrorBoundaryState = { error: null };

  public static getDerivedStateFromError(error: Error): CanvasErrorBoundaryState {
    return { error };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    // Diagnostics ride in the DOM via the fallback card; no logger coupling
    // keeps the presentation layer pure.
    void info;
  }

  public render(): ReactNode {
    if (this.state.error) {
      return (
        <div
          data-canvas-error="true"
          style={{
            background: CanvasDesignTokens.colors.surface.card,
            border: `1px solid ${CanvasDesignTokens.colors.border.subtle}`,
            borderLeft: `2px solid ${CanvasDesignTokens.colors.status.neutral}`,
            borderRadius: CanvasDesignTokens.radii.md,
            padding: '12px 16px',
            fontFamily: CanvasDesignTokens.typography.sans,
            fontSize: 12.5,
            color: CanvasDesignTokens.colors.text.muted,
            minWidth: 0,
          }}
        >
          <span style={{ fontWeight: 600, display: 'block', marginBottom: 4 }}>
            Node "{this.props.nodeId}" failed to render.
          </span>
          <span style={{ color: CanvasDesignTokens.colors.text.secondary }}>
            {this.state.error.message}
          </span>
        </div>
      );
    }
    return this.props.children;
  }
}
