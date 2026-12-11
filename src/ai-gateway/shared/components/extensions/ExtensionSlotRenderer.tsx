'use client';

/**
 * ExtensionSlotRenderer — client boundary for UI extension slots.
 *
 * L9/E2E fix: this file previously imported the server-only
 * UiExtensionRegistry (node:fs/node:path) and the governance lifecycle bus
 * directly, which broke the client bundle (node builtins are not handled in
 * browser chunks) and crossed the Server/Client Component boundary with a
 * class component. The component is now a proper client component: extension
 * data is injected via props by the hosting surface (server parents read the
 * registry server-side; client hosts may pass their own source), and failure
 * reporting flows through the existing best-effort /api/extensions/failure
 * POST that was already part of the error boundary.
 */

import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import type {
  UiExtensionDescriptor,
  UiExtensionSlot,
} from '../../../../contracts/ui/UiExtensionContract.js';
import { clientLogger } from '@/shared/utils/clientLogger';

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
    try {
      if (typeof window !== 'undefined' && typeof fetch === 'function') {
        fetch('/api/extensions/failure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: this.props.extensionId,
            slot: this.props.slot,
            error: error.message,
          }),
        }).catch(() => {
          // Ignore network errors on reporting
        });
      }
    } catch (error) { clientLogger.debug('Best-effort reporting', error); }
  }

  public override render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div className="p-3 border border-error/30 rounded bg-error/20 text-xs text-error">
          <p className="font-semibold">Extension failed: {this.props.extensionId}</p>
          <p className="opacity-80">{this.state.error?.message || 'Rendering error'}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

export interface ExtensionSlotProps {
  readonly slot: UiExtensionSlot;
  readonly context?: Record<string, unknown>;
  readonly className?: string;
  /**
   * Extension descriptors for this slot, resolved by the hosting surface
   * (server parents read the registry server-side and pass them down).
   * Defaults to an empty set — the slot renders null, exactly as the
   * registry-backed implementation did when no extensions were registered.
   */
  readonly extensions?: readonly UiExtensionDescriptor[];
  /**
   * Optional client-injected dynamic compiler for descriptor componentCode.
   * When absent, code-based extensions are skipped with a console warning
   * (the server compiler cannot ship to the browser bundle).
   */
  readonly compileDynamic?: (code: string) => React.ComponentType<Record<string, unknown>> | null;
}

export const ExtensionSlotRenderer: React.FC<ExtensionSlotProps> = ({
  slot,
  context = {},
  className = '',
  extensions = [],
  compileDynamic,
}) => {
  if (extensions.length === 0) {
    return null;
  }

  return (
    <div className={`extension-slot extension-slot-${slot.replace('.', '-')} ${className}`.trim()}>
      {extensions.map((ext) => {
        const code =
          ext.componentCode ??
          (typeof ext.metadata?.componentCode === 'string' ? ext.metadata.componentCode : undefined);

        let renderedContent: React.ReactNode = null;
        if (typeof ext.render === 'function') {
          renderedContent = ext.render(context) as React.ReactNode;
        } else if (ext.component) {
          const Comp = ext.component as React.ComponentType<Record<string, unknown>>;
          renderedContent = <Comp {...context} />;
        } else if (code) {
          if (compileDynamic) {
            const Compiled = compileDynamic(code);
            if (Compiled) {
              renderedContent = <Compiled {...context} />;
            }
          } else {
            clientLogger.warn(
              `[ExtensionSlotRenderer] extension "${ext.id}" carries componentCode but no compileDynamic injector was provided; skipping.`,
            );
          }
        }

        return (
          <ExtensionErrorBoundary key={ext.id} extensionId={ext.id} slot={slot}>
            {renderedContent}
          </ExtensionErrorBoundary>
        );
      })}
    </div>
  );
};
