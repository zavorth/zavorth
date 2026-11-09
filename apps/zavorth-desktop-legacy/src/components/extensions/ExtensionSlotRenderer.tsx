import React, { useMemo, useState, useEffect } from 'react';
import type {
  UiExtensionDescriptor,
  UiExtensionSlot,
} from '../../../../../src/contracts/ui/UiExtensionContract.js';
import { UiExtensionRegistry } from '../../../../../src/domain/surface/ui-extensions/UiExtensionRegistry.js';
import { getSystemLifecycleBus } from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { compileDynamicComponent } from '../../../../../src/domain/surface/ui-extensions/DynamicComponentCompiler.js';
import { ExtensionErrorBoundary } from './ExtensionErrorBoundary.js';

export interface ExtensionSlotProps {
  readonly slot: UiExtensionSlot;
  readonly context?: Record<string, unknown>;
  readonly className?: string;
}

const DynamicComponentWrapper: React.FC<{
  code: string;
  context: Record<string, unknown>;
}> = ({ code, context }) => {
  const Component = useMemo(() => compileDynamicComponent(code), [code]);
  return <Component {...context} />;
};

export const ExtensionSlotRenderer: React.FC<ExtensionSlotProps> = ({
  slot,
  context = {},
  className = '',
}) => {
  const [extensions, setExtensions] = useState<readonly UiExtensionDescriptor[]>(() =>
    UiExtensionRegistry.getInstance().getExtensionsForSlot(slot),
  );

  useEffect(() => {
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

    const syncInterval = setInterval(() => {
      refresh();
    }, 2500);

    return () => {
      clearInterval(syncInterval);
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
