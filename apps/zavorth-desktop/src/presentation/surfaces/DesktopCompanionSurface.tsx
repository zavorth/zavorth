import React from 'react';
import { useStore } from '@nanostores/react';
import { CompanionApp } from '../../app/companion/CompanionApp';
import {
  companionSurfaceStateStore,
  hideFloatingSurface,
} from '../../core/surfaces/FloatingSurfaceBus';

export interface DesktopCompanionSurfaceProps {
  readonly standalone?: boolean;
}

/**
 * In-app Companion card.
 *
 * The dedicated window and this fallback render the same `CompanionApp`, so a
 * fix in the card (attachments, cancel, mute, errors) lands in both hosts
 * instead of only one.
 */
export const DesktopCompanionSurface: React.FC<DesktopCompanionSurfaceProps> = ({
  standalone = false,
}) => {
  const state = useStore(companionSurfaceStateStore);

  if (state === 'hidden') {
    return null;
  }

  const wrapperClass = standalone
    ? 'min-h-screen w-full flex items-center justify-center p-2 pointer-events-auto'
    : 'fixed bottom-12 right-8 z-50 pointer-events-auto';

  return (
    <div data-testid="floating-surface-companion" className={wrapperClass}>
      <CompanionApp
        manageWindowSize={false}
        onDismiss={() => hideFloatingSurface('companion', 'user-dismiss')}
      />
    </div>
  );
};
