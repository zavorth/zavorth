/**
 * Canonical registry route identity for Desktop.
 *
 * Identity is frozen before dialing, while the complete auth/transport
 * envelope still exists. Compatibility callers may reuse the same contract,
 * but must never reconstruct a stronger identity from post-dial metadata.
 */
import type { ConnectionRegistry } from './connection-registry';
interface SshRouteConfig {
    host: string;
    keyPath?: string;
    mode: 'ssh';
    port?: number;
    remoteHermesPath?: string;
    remoteProfile?: string;
    user?: string;
}
export type StoredRoute = {
    authMode?: unknown;
    headers?: Record<string, unknown>;
    kind: 'cloud' | 'remote';
    org?: unknown;
    token?: unknown;
    url?: unknown;
} | ({
    kind: 'ssh';
} & Partial<SshRouteConfig>);
/**
 * Match the complete pre-dial route identity used by #88922.
 *
 * `primary` accepts only the configured primary when its full envelope is
 * equal. `unique` accepts exactly one full-envelope match. Zero and multiple
 * matches deliberately remain unresolved.
 */
export declare function matchingConnectionId(registry: ConnectionRegistry, route: StoredRoute, strategy: 'primary' | 'unique'): undefined | string;
export {};
