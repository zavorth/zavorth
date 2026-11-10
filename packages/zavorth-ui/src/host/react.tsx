import type { ReactElement, ReactNode } from 'react';
import { createContext, useContext, useMemo } from 'react';
import type { ZavorthHost } from './contract';

const HostContext = createContext<ZavorthHost | null>(null);

export interface HostProviderProps {
  /** The host every surface under this provider talks to. */
  readonly host: ZavorthHost;
  readonly children: ReactNode;
}

/**
 * Publishes the host to the tree.
 *
 * The provider is controlled: the host owns its capabilities and its
 * environment, and the UI package only reads them.
 */
export function HostProvider({ host, children }: HostProviderProps): ReactElement {
  const stable = useMemo(() => host, [host]);
  return <HostContext.Provider value={stable}>{children}</HostContext.Provider>;
}

/**
 * Reads the host of the nearest provider.
 *
 * Throws when there is no provider: a surface that silently falls back to
 * "this machine can do nothing" is a surface that fails without a trace.
 */
export function useHost(): ZavorthHost {
  const host = useContext(HostContext);
  if (!host) {
    throw new Error('useHost must be called inside a <HostProvider>');
  }
  return host;
}

/**
 * Reads the capabilities of the nearest provider.
 *
 * Prefer this over `useHost().capabilities` at a call site that only needs
 * to know what the machine can do.
 */
export function useHostCapabilities(): ZavorthHost['capabilities'] {
  return useHost().capabilities;
}
