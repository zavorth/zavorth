/**
 * Loopback reach for the in-app browser against a REMOTE gateway.
 *
 * The webview renders on the user's machine; the agent's dev server runs
 * on the gateway host, so `http://localhost:5173` is true there and
 * meaningless here. The fix makes the address true here too: open a
 * local→remote forward over the already-authenticated SSH transport and
 * hand the renderer a `127.0.0.1:<localPort>` URL landing on the
 * gateway's port. Only SSH-backed remotes can do this; other callers get
 * null and the pane explains the mismatch instead of failing silently.
 *
 * A forward is a live socket to someone else's machine, so each lease
 * expires after 15 minutes (refreshed on reuse) and one lease serves a
 * remote port, not a URL.
 */

/** Hosts that mean "the machine this resolved on". */
const LOOPBACK_HOSTS = new Set(['0.0.0.0', '127.0.0.1', '::1', 'localhost']);

/** Lease lifetime for one forward; refreshed on every reuse. */
export const PREVIEW_REACH_LEASE_MS = 15 * 60 * 1000;

export interface PreviewReachDeps {
  /** Tear the forward down. */
  readonly cancel: (localPort: number, remotePort: number) => Promise<void>;
  /** Open it. Mirrors the SSH connection's forward. */
  readonly forward: (localPort: number, remotePort: number, remoteHost?: string) => Promise<void>;
  /** False once the connection that authorized this lease is gone. */
  readonly isCurrent: () => boolean;
  /** Kernel-assigned free loopback port. */
  readonly pickLocalPort: () => Promise<number>;
  /** Injectable clock for tests. */
  readonly now?: () => number;
}

export interface PreviewReachLease {
  readonly close: () => Promise<void>;
  readonly expiresAt: number;
  readonly localPort: number;
  readonly remoteHost: string;
  readonly remotePort: number;
  /** The address to hand the renderer. */
  readonly url: string;
}

interface ParsedLoopback {
  readonly host: string;
  readonly port: number;
}

/**
 * The loopback target inside `rawUrl`, or null when it isn't one.
 * Deliberately permissive about the port — the security boundary is the
 * authenticated transport, not a guess about wholesome ports.
 */
export function loopbackTarget(rawUrl: string): ParsedLoopback | null {
  let parsed: URL;

  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();

  if (!LOOPBACK_HOSTS.has(host)) {
    return null;
  }

  const port = Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80));

  return Number.isInteger(port) && port > 0 && port < 65_536 ? { host, port } : null;
}

/** Swap the authority for the local end of a forward, preserving the rest. */
export function rewriteToLocalPort(rawUrl: string, localPort: number): string {
  const parsed = new URL(rawUrl);

  parsed.hostname = '127.0.0.1';
  parsed.port = String(localPort);
  // The forward carries plain TCP to a dev server that is almost never
  // TLS-terminated; https would fail the handshake against it.
  parsed.protocol = 'http:';

  return parsed.toString();
}

/**
 * Open a forward for `rawUrl`, or null when it isn't a loopback address.
 * Forwarding failure is thrown, not swallowed: a silent null would be
 * indistinguishable from "this URL was fine all along".
 */
export async function openPreviewReach(
  rawUrl: string,
  deps: PreviewReachDeps,
): Promise<PreviewReachLease | null> {
  const target = loopbackTarget(rawUrl);

  if (!target) {
    return null;
  }

  const now = deps.now ?? Date.now;
  const localPort = await deps.pickLocalPort();

  if (!deps.isCurrent()) {
    return null;
  }

  await deps.forward(localPort, target.port, '127.0.0.1');

  let closed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const close = async (): Promise<void> => {
    if (closed) {
      return;
    }

    closed = true;

    if (timer) {
      clearTimeout(timer);
      timer = null;
    }

    await deps.cancel(localPort, target.port);
  };

  timer = setTimeout(() => void close(), PREVIEW_REACH_LEASE_MS);
  timer.unref?.();

  return {
    close,
    expiresAt: now() + PREVIEW_REACH_LEASE_MS,
    localPort,
    remoteHost: target.host,
    remotePort: target.port,
    url: rewriteToLocalPort(rawUrl, localPort),
  };
}

/**
 * Forwards currently open, keyed by the remote port they reach. One lease
 * per remote port: navigating around a dev server is the same tunnel.
 */
export class PreviewReachRegistry {
  readonly #leases = new Map<number, PreviewReachLease>();

  /** Reuse a live lease for this port, else open one. */
  async resolve(rawUrl: string, deps: PreviewReachDeps): Promise<string | null> {
    const now = deps.now ?? Date.now;
    const target = loopbackTarget(rawUrl);

    if (!target) {
      return null;
    }

    const existing = this.#leases.get(target.port);

    if (existing && existing.expiresAt > now()) {
      return rewriteToLocalPort(rawUrl, existing.localPort);
    }

    if (existing) {
      await existing.close().catch(() => undefined);
      this.#leases.delete(target.port);
    }

    const lease = await openPreviewReach(rawUrl, deps);

    if (!lease) {
      return null;
    }

    this.#leases.set(target.port, lease);
    return lease.url;
  }

  /** Drop every forward — the authorizing connection changed or went away. */
  async closeAll(): Promise<void> {
    const open = [...this.#leases.values()];
    this.#leases.clear();
    await Promise.allSettled(open.map((lease) => lease.close()));
  }

  get size(): number {
    return this.#leases.size;
  }
}
