import React from 'react';
import type { UiExtensionSlot } from '../../../../../src/contracts/ui/UiExtensionContract.js';
import { UiExtensionRegistry } from '../../../../../src/services/ui-extensions/UiExtensionRegistry.js';
import { ExtensionErrorBoundary } from './ExtensionErrorBoundary.js';

export interface ExtensionSlotProps {
  readonly slot: UiExtensionSlot;
  readonly context?: Record<string, unknown>;
  readonly className?: string;
}

export const ExtensionSlotRenderer: React.FC<ExtensionSlotProps> = ({
  slot,
  context = {},
  className = '',
}) => {
  const extensions = UiExtensionRegistry.getInstance().getExtensionsForSlot(slot);

  if (extensions.length === 0) {
    return null;
  }

  return (
    <div className={`extension-slot extension-slot-${slot.replace('.', '-')} ${className}`.trim()}>
      {extensions.map((ext) => {
        let renderedContent: React.ReactNode = null;
        if (typeof ext.render === 'function') {
          renderedContent = ext.render(context) as React.ReactNode;
        } else if (ext.component) {
          const Comp = ext.component as React.ComponentType<Record<string, unknown>>;
          renderedContent = <Comp {...context} />;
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
