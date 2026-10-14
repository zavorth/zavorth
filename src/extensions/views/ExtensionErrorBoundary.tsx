import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { getSystemLifecycleBus } from '../../services/lifecycle/SystemLifecycleBus.js';
import { UIViewExtensionRegistry } from './UIViewExtensionRegistry.js';
import { logger } from '../../logger.js';

export interface ExtensionErrorBoundaryProps {
  readonly extensionId: string;
  readonly slotId?: string;
  readonly title?: string;
  readonly children: ReactNode;
  readonly onFallbackTriggered?: (error: Error) => void;
}

interface ExtensionErrorBoundaryState {
  readonly hasError: boolean;
  readonly error: Error | null;
}

export class ExtensionErrorBoundary extends Component<
  ExtensionErrorBoundaryProps,
  ExtensionErrorBoundaryState
> {
  public override state: ExtensionErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): ExtensionErrorBoundaryState {
    return { hasError: true, error };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    logger.error(`[ExtensionErrorBoundary] UI Extension "${this.props.extensionId}" crashed:`, {
      error: error.message,
      componentStack: errorInfo.componentStack,
    });

    try {
      getSystemLifecycleBus().emit('ui:extension_failed', {
        id: this.props.extensionId,
        slot: this.props.slotId,
        error: error.message,
      });
    } catch {}

    if (this.props.onFallbackTriggered) {
      this.props.onFallbackTriggered(error);
    }
  }

  private handleDisable = (): void => {
    UIViewExtensionRegistry.getInstance().disable(this.props.extensionId);
    this.setState({ hasError: false, error: null });
  };

  public override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            padding: '12px 16px',
            margin: '8px 0',
            backgroundColor: '#2a1215',
            border: '1px solid #7f1d1d',
            borderRadius: '6px',
            color: '#fca5a5',
            fontSize: '13px',
            fontFamily: 'system-ui, sans-serif',
          }}
        >
          <div style={{ fontWeight: 600, marginBottom: '4px', color: '#f87171' }}>
            UI Extension Error: {this.props.title || this.props.extensionId}
          </div>
          <div style={{ opacity: 0.85, marginBottom: '8px' }}>
            {this.state.error?.message || 'An unexpected render error occurred in this extension.'}
          </div>
          <button
            type="button"
            onClick={this.handleDisable}
            style={{
              padding: '4px 10px',
              backgroundColor: '#991b1b',
              border: 'none',
              borderRadius: '4px',
              color: '#fff',
              fontSize: '12px',
              cursor: 'pointer',
            }}
          >
            Disable Extension
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
