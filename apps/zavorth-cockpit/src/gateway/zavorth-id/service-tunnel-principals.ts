import type { ZavorthIdAuthority } from "./authority.js";
import { zavorthOriginOfRecord, setZavorthIdZavorthOriginResolver } from "./zavorth-origin.js";
import {
  setZavorthIdTunnelPrincipalLookup,
  setZavorthIdTunnelPrincipalResolver,
} from "./tunnel-principal.js";

/** Publishes local device authority independently of relay or Discovery availability. */
export function createTunnelPrincipalPublisher(params: {
  authority: () => Promise<ZavorthIdAuthority>;
  current: () => ZavorthIdAuthority | undefined;
  enabled: () => boolean;
  warn: (message: string) => void;
}) {
  return {
    publish(): void {
      if (!params.enabled()) {
        return;
      }
      setZavorthIdTunnelPrincipalResolver(async (peerKey) => {
        const owner = await params.authority();
        if (!params.enabled()) {
          return undefined;
        }
        const principal = await owner.resolvePeer(peerKey);
        if (principal) {
          void owner
            .recordSeen(peerKey)
            .catch((error: unknown) =>
              params.warn(`zavorth-id: could not record device activity: ${String(error)}`),
            );
        }
        return principal;
      });
      setZavorthIdTunnelPrincipalLookup(
        (peerKey) => (params.enabled() ? params.current()?.currentPeer(peerKey) : undefined),
        async () => {
          if (params.enabled()) {
            await params.authority();
          }
        },
      );
      setZavorthIdZavorthOriginResolver(() =>
        params.enabled() ? zavorthOriginOfRecord(params.current()?.current()) : undefined,
      );
    },
    stop(): void {
      setZavorthIdTunnelPrincipalResolver(undefined);
      setZavorthIdTunnelPrincipalLookup(undefined);
      setZavorthIdZavorthOriginResolver(undefined);
    },
  };
}
