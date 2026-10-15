import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { UiExtensionRegistry } from '../../../../services/ui-extensions/UiExtensionRegistry.js';
import type {
  UiExtensionDescriptor,
  UiExtensionSlot,
} from '../../../../contracts/ui/UiExtensionContract.js';
import { getSystemLifecycleBus } from '../../../../domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';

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
    } catch {
      // Best-effort reporting
    }
  }

  public override render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div className="p-3 border border-red-500/30 rounded bg-red-950/20 text-xs text-red-300">
          <p className="font-semibold">Extension failed: {this.props.extensionId}</p>
          <p className="opacity-80">{this.state.error?.message || 'Rendering error'}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

import { compileDynamicComponent } from '../../../../services/ui-extensions/DynamicComponentCompiler.js';

export interface ExtensionSlotProps {
  readonly slot: UiExtensionSlot;
  readonly context?: Record<string, unknown>;
  readonly className?: string;
}

const DynamicComponentWrapper: React.FC<{
  code: string;
  context: Record<string, unknown>;
}> = ({ code, context }) => {
  const Component = React.useMemo(() => compileDynamicComponent(code), [code]);
  return <Component {...context} />;
};

export const ExtensionSlotRenderer: React.FC<ExtensionSlotProps> = ({
  slot,
  context = {},
  className = '',
}) => {
  const [extensions, setExtensions] = React.useState<readonly UiExtensionDescriptor[]>(() =>
    UiExtensionRegistry.getInstance().getExtensionsForSlot(slot),
  );

  React.useEffect(() => {
    const refresh = (): void => {
      setExtensions(UiExtensionRegistry.getInstance().getExtensionsForSlot(slot));
    };

    refresh();

    let busUnsub: (() => void) | undefined;
    try {
      const bus = getSystemLifecycleBus();
      const onRegistered = (event: unknown): void => {
        const payload = event as { slot?: string };
        if (!payload?.slot || payload.slot === slot) {
          refresh();
        }
      };
      const onUnregistered = (): void => {
        refresh();
      };

      const unsubReg = bus.subscribe('ui:extension_registered', onRegistered);
      const unsubUnreg = bus.subscribe('ui:extension_unregistered', onUnregistered);

      busUnsub = () => {
        unsubReg();
        unsubUnreg();
      };
    } catch {
      // Safe fallback if lifecycle bus is not accessible in this context
    }

    return () => {
      if (busUnsub) {
        busUnsub();
      }
    };
  }, [slot]);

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
          renderedContent = <DynamicComponentWrapper code={code} context={context} />;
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
