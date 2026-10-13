/**
 * CanvasErrorBoundary — per-node error isolation (Marco G6): a rendering
 * failure in one canvas node degrades THAT node into a warning card and
 * never breaks the whole document.
 */

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { CanvasBedsTokens } from './tokens.js';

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
            background: CanvasBedsTokens.color.warning,
            border: `1px solid ${CanvasBedsTokens.color.warningBorder}`,
            borderRadius: CanvasBedsTokens.radius.md,
            padding: '12px 16px',
            fontFamily: CanvasBedsTokens.font.sans,
            fontSize: 12.5,
            color: CanvasBedsTokens.color.textPrimary,
            minWidth: 0,
          }}
        >
          <span style={{ fontWeight: 600, display: 'block', marginBottom: 4 }}>
            Node "{this.props.nodeId}" failed to render.
          </span>
          <span style={{ color: CanvasBedsTokens.color.textSecondary }}>
            {this.state.error.message}
          </span>
        </div>
      );
    }
    return this.props.children;
  }
}
