// The linked zavorth's own browser origin, https://<binding hostname> (OCF-276). The loader serves the
// Control UI there and its WebSocket reaches the Gateway only through the Zavorth ID tunnel, so the
// Gateway accepts that origin for tunnel connections without a gateway.controlUi.allowedOrigins entry
// and without writing config. The hostname comes from the current owner-signed ServerBinding. The
// Zavorth ID service publishes the resolver while remote access runs and it reads the live zavorth
// record, so a link adds the origin at once and a re-link or unlink replaces or removes it.

import type { StoredZavorth } from "./zavorth-store.js";

/** Returns the linked zavorth's origin, or undefined while the zavorth is not linked. */
export type ZavorthIdZavorthOriginResolver = () => string | undefined;

let resolver: ZavorthIdZavorthOriginResolver | undefined;

/** Publishes or clears the resolver (the Zavorth ID service does this while it is on). */
export function setZavorthIdZavorthOriginResolver(
  next: ZavorthIdZavorthOriginResolver | undefined,
): void {
  resolver = next;
}

/**
 * The origin of a stored zavorth record: https://<hostname> from its owner-signed ServerBinding once the
 * zavorth is linked (it has an authority and a binding). A hostname only prepared for a link does not count.
 */
export function zavorthOriginOfRecord(
  record:
    | (Pick<StoredZavorth, "authority"> & {
        binding: { body: { hostname: string } } | null;
      })
    | undefined,
): string | undefined {
  const hostname = record?.authority ? record.binding?.body.hostname : undefined;
  return hostname ? `https://${hostname}` : undefined;
}

// Normalizes an origin string for comparison; undefined for anything that is not a URL origin.
function normalizedOrigin(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  try {
    const origin = new URL(value.trim()).origin;
    return origin === "null" ? undefined : origin.toLowerCase();
  } catch {
    return undefined;
  }
}

/** True when `origin` is the linked zavorth's own origin. */
export function isZavorthIdZavorthOrigin(origin: string | undefined): boolean {
  const zavorth = normalizedOrigin(resolver?.());
  return zavorth !== undefined && normalizedOrigin(origin) === zavorth;
}
