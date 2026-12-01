import type { ReactElement, ReactNode } from 'react';
import { createContext, useContext } from 'react';

const PortalContext = createContext<HTMLElement | null>(null);

export interface PortalProviderProps {
  readonly container: HTMLElement | null;
  readonly children: ReactNode;
}

/**
 * Provides a shared DOM container node for portal-based overlays
 * (Dialog, Sheet, Popover, ContextMenu).
 */
export function PortalProvider({ container, children }: PortalProviderProps): ReactElement {
  return (
    <PortalContext.Provider value={container}>
      {children}
    </PortalContext.Provider>
  );
}

/**
 * Hook to retrieve the current portal container from context.
 * Falls back to `document.body` if available and not overridden.
 */
export function usePortalContainer(): HTMLElement | null {
  const context = useContext(PortalContext);
  if (context) {
    return context;
  }
  return typeof document !== 'undefined' ? document.body : null;
}
