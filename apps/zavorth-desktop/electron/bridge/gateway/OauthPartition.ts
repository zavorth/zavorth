/**
 * Per-connection cookie-jar isolation for cookie-authenticated (OAuth /
 * dashboard basic-auth) remote gateways.
 *
 * Historically every cookie-mode remote rode ONE Electron session partition
 * keyed on the auth *mode*, not the connection identity. Chromium cookie
 * jars scope by host and ignore the port, so two gateways on the same host
 * (one box, two dashboards) fought over the same cookies — and one
 * gateway's cookie was silently presented to the other.
 *
 * Rules:
 *  - A NON-primary `remote` entry with cookie auth (`authMode: 'oauth'`)
 *    gets its own partition derived from the connection id. Fail closed:
 *    its requests can never see another connection's cookies.
 *  - The primary and the v1 single-connection remote stay on the LEGACY
 *    shared partition, so existing signed-in users are not signed out by
 *    the upgrade (renaming a jar signs users out once).
 *  - `cloud` entries stay on the legacy partition: the silent per-agent
 *    cascade deliberately shares one jar with the portal session.
 *  - Token-auth remotes, portal URLs, and unmatched/malformed input fall
 *    back to the legacy partition.
 *
 * Pure (no Electron imports); the caller owns `session.fromPartition()`.
 */

export const LEGACY_OAUTH_PARTITION = 'persist:zavorth-remote-oauth';

// Colon-free ON PURPOSE: Electron escapes ':' in a partition name to '%3A' in
// the on-disk profile folder, and a Windows folder containing '%3A' gets a
// cookie store the network stack can neither read nor write (every request
// then 401s as no_cookie). The whole path component must stay within the
// characters Electron never percent-escapes — no ':' and no '%'.
const CONNECTION_PARTITION_PREFIX = `${LEGACY_OAUTH_PARTITION}-conn-`;

export interface PartitionRegistrySnapshot {
  primary?: unknown;
  connections?: unknown;
}

export interface ResolveOauthPartitionOptions {
  registry?: PartitionRegistrySnapshot | null;
  /** v1 single-connection remote URL, when set. */
  v1RemoteUrl?: unknown;
}

/**
 * Normalize a URL for base-url matching: lowercased scheme+host, trailing
 * slashes trimmed, query/fragment dropped. Null for non-http(s) input.
 */
function normalizeForMatch(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) {
    return null;
  }

  try {
    const parsed = new URL(raw.trim());

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }

    const path = parsed.pathname.replace(/\/+$/, '');

    return `${parsed.protocol}//${parsed.host}${path}`;
  } catch {
    return null;
  }
}

/**
 * True when `requestNorm` is the entry base URL itself or a path underneath
 * it. The '/' requirement stops `gw.example.com.evil.tld` matching
 * `gw.example.com`.
 */
function matchesBase(requestNorm: string, baseNorm: string): boolean {
  return requestNorm === baseNorm || requestNorm.startsWith(`${baseNorm}/`);
}

/** Partition names must stay printable/simple; connection ids are user data. */
function sanitizePartitionComponent(id: string): string {
  return encodeURIComponent(id).replace(/%/g, '_');
}

interface PartitionConnectionEntry {
  id?: unknown;
  kind?: unknown;
  authMode?: unknown;
  url?: unknown;
}

/** Decide the Electron session partition a cookie-authenticated request must ride. */
export function resolveOauthPartition(requestUrl: unknown, opts: ResolveOauthPartitionOptions = {}): string {
  const requestNorm = normalizeForMatch(requestUrl);

  if (!requestNorm) {
    return LEGACY_OAUTH_PARTITION;
  }

  const registry = opts.registry;

  if (!registry || typeof registry !== 'object' || !Array.isArray(registry.connections)) {
    return LEGACY_OAUTH_PARTITION;
  }

  const primaryId = typeof registry.primary === 'string' ? registry.primary : '';
  const v1Norm = normalizeForMatch(opts.v1RemoteUrl);

  let best: { baseNorm: string; id: string } | null = null;

  for (const entry of registry.connections as PartitionConnectionEntry[]) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }

    const id = typeof entry.id === 'string' ? entry.id.trim() : '';

    // Only NON-primary v2 `remote` entries with cookie-flow auth get their
    // own jar. Cloud needs the shared portal jar; token entries never use
    // cookies; the primary (and its v1 ancestor) keeps the legacy jar.
    if (!id || id === primaryId) {
      continue;
    }

    if (entry.kind !== 'remote' || entry.authMode !== 'oauth') {
      continue;
    }

    const baseNorm = normalizeForMatch(entry.url);

    if (!baseNorm || (v1Norm && baseNorm === v1Norm)) {
      continue;
    }

    if (!matchesBase(requestNorm, baseNorm)) {
      continue;
    }

    // Longest base-url prefix wins; identical URLs tie-break on the
    // lexicographically smallest id for deterministic choice.
    if (!best || baseNorm.length > best.baseNorm.length || (baseNorm.length === best.baseNorm.length && id < best.id)) {
      best = { baseNorm, id };
    }
  }

  if (!best) {
    return LEGACY_OAUTH_PARTITION;
  }

  return `${CONNECTION_PARTITION_PREFIX}${sanitizePartitionComponent(best.id)}`;
}
