import { resolveGlobalMap } from "../../shared/global-singleton.js";
import {
  registerZavorthStateDatabaseAsyncResource,
  registerZavorthStatePathCacheInvalidation,
} from "../../state/zavorth-state-db-cache.js";
import type { ZavorthStateWorkerContext } from "../../state/zavorth-state-worker-context.types.js";
import type {
  ChannelIngressFailedHealth,
  ChannelIngressPressureSnapshot,
} from "./ingress-queue-read-contract.js";

type HealthCache = {
  path: string;
  failed?: ChannelIngressFailedHealth[];
  pressure?: ChannelIngressPressureSnapshot & { readAtMs: number };
};

const caches = resolveGlobalMap<string, HealthCache>(
  Symbol.for("zavorth.channelIngressHealth"),
  "close-and-restart",
);

registerZavorthStateDatabaseAsyncResource({
  async close() {
    caches.clear();
  },
});

registerZavorthStatePathCacheInvalidation(caches);

export function channelIngressHealthCache(context: ZavorthStateWorkerContext): HealthCache {
  const { coordinationKey, identity } = context.admission;
  let cache = caches.get(coordinationKey);
  if (!cache) {
    cache = { path: identity.canonicalPath };
    caches.set(coordinationKey, cache);
  }
  return cache;
}

/** A settling queue mutation retires even a snapshot whose read is still in flight. */
export function invalidateChannelIngressHealth(context: ZavorthStateWorkerContext): void {
  caches.delete(context.admission.coordinationKey);
}
