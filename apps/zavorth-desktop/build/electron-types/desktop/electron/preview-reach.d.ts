/**
 * Loopback reach for the in-app browser against a REMOTE gateway.
 *
 * The `<webview>` renders on the user's machine. The agent runs on the gateway
 * host. So when the agent says "your dev server is at http://localhost:5173",
 * that address is true *there* and meaningless *here* — locally it is usually
 * nothing at all, and occasionally somebody else's service on the same port.
 *
 * The fix is to make the address true here too: open a local→remote forward
 * over the transport we are ALREADY authenticated on, and hand the renderer a
 * `127.0.0.1:<localPort>` URL that lands on the gateway's port. No new
 * credentials, no new listening surface beyond one loopback-bound port.
 *
 * Only SSH-backed remotes can do this today: a `url`/`cloud` gateway is an HTTP
 * endpoint with no tunnel to borrow, so there is nothing to forward through.
 * Those callers get `null` and the pane keeps explaining the mismatch instead
 * of failing silently — see `isRemoteLoopbackUrl` in preview-pane.tsx.
 *
 * The lease/capability shape here is adapted from tuancookiez-hub's #87243,
 * which solved the same problem for Windows SSH previews.
 */
/** A forward is a live socket to someone else's machine; it should not outlive
 *  the user's attention on it. Refreshed on every reuse. */
export declare const PREVIEW_REACH_LEASE_MS: number;
export interface PreviewReachDeps {
    /** Tear the forward down. */
    cancel: (localPort: number, remotePort: number) => Promise<void>;
    /** Open it. Mirrors `SshConnection.forward`. */
    forward: (localPort: number, remotePort: number, remoteHost?: string) => Promise<void>;
    /** False once the connection that authorized this lease is gone. */
    isCurrent: () => boolean;
    /** Kernel-assigned free loopback port. */
    pickLocalPort: () => Promise<number>;
}
export interface PreviewReachLease {
    close: () => Promise<void>;
    expiresAt: number;
    localPort: number;
    remoteHost: string;
    remotePort: number;
    /** The address to hand the renderer. */
    url: string;
}
interface ParsedLoopback {
    host: string;
    port: number;
}
/**
 * The loopback target inside `rawUrl`, or null when the URL isn't one.
 *
 * Deliberately permissive about the port: a dev server is whatever the
 * framework picked (5173, 3000, 8080, 4321, …), and an allowlist just means
 * the next framework's default silently fails. The security boundary is the
 * transport — we can only ever reach a host we are already authenticated to —
 * not a guess about which ports are wholesome.
 */
export declare function loopbackTarget(rawUrl: string): null | ParsedLoopback;
/** Swap the authority for the local end of a forward, preserving everything
 *  else. Path, query, and hash are what make the URL useful. */
export declare function rewriteToLocalPort(rawUrl: string, localPort: number): string;
/**
 * Open a forward for `rawUrl`, or null when it isn't a loopback address.
 *
 * Failure to forward is thrown, not swallowed: the caller decides whether a
 * dead tunnel is worth surfacing, and a silent null here would be
 * indistinguishable from "this URL was fine all along".
 */
export declare function openPreviewReach(rawUrl: string, deps: PreviewReachDeps): Promise<null | PreviewReachLease>;
/**
 * Forwards currently open, keyed by the remote port they reach.
 *
 * One lease per remote port, not per URL: navigating around a dev server
 * (`/`, `/about`, `?q=1`) is the same tunnel, and minting a fresh one per page
 * would leak a socket per click.
 */
export declare class PreviewReachRegistry {
    private leases;
    /** Reuse a live lease for this port, else open one. */
    resolve(rawUrl: string, deps: PreviewReachDeps): Promise<null | string>;
    /** Drop every forward — the authorizing connection changed or went away. */
    closeAll(): Promise<void>;
    get size(): number;
}
export {};
