import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { UiExtensionRegistry } from '../../../../../src/domain/surface/ui-extensions/UiExtensionRegistry.js';
import type { UiExtensionSlot } from '../../../../../src/contracts/ui/UiExtensionContract.js';

export interface ExtensionErrorBoundaryProps {
  readonly extensionId: string;
  readonly slot: UiExtensionSlot;
  readonly children: ReactNode;
  readonly fallback?: ReactNode;
}

interface ExtensionErrorBoundaryState {
  readonly hasError: boolean;
  readonly error: Error | null;
}

export class ExtensionErrorBoundary extends Component<
  ExtensionErrorBoundaryProps,
  ExtensionErrorBoundaryState
> {
  public constructor(props: ExtensionErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  public static getDerivedStateFromError(error: Error): ExtensionErrorBoundaryState {
    return { hasError: true, error };
  }

  public override componentDidCatch(error: Error, _errorInfo: ErrorInfo): void {
    UiExtensionRegistry.getInstance().recordFailure(
      this.props.extensionId,
      this.props.slot,
      error,
    );

    try {
      if (typeof window !== 'undefined') {
        const desktopIpc = (window as unknown as { zavorthDesktop?: { send?: (ch: string, payload: unknown) => void } }).zavorthDesktop;
        if (desktopIpc?.send) {
          desktopIpc.send('ui:extension_failed', {
            id: this.props.extensionId,
            slot: this.props.slot,
            error: error.message,
          });
        }
      }
    } catch {
      // IPC dispatch is best-effort
    }
  }

  public override render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div className="extension-error-fallback p-3 border border-ui-red/30 rounded bg-ui-red/20 text-xs text-ui-red">
          <p className="font-semibold">Extension failed: {this.props.extensionId}</p>
          <p className="opacity-80">{this.state.error?.message || 'Rendering error'}</p>
        </div>
      );
    }
    return this.props.children;
  }
}
