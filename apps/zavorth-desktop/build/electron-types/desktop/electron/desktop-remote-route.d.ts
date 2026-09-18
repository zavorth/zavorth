import type { ConnectionRegistry } from './connection-registry';
type RouteSource = 'env' | 'profile' | 'registry' | 'settings';
interface SshRouteConfig {
    host: string;
    keyPath?: string;
    mode: 'ssh';
    port?: number;
    remoteHermesPath?: string;
    remoteProfile?: string;
    user?: string;
}
export type DesktopRemoteRoute = {
    authMode: 'oauth' | 'token';
    connectionId?: string;
    headers?: Record<string, unknown>;
    kind: 'cloud' | 'remote';
    org?: string;
    source: RouteSource;
    token?: unknown;
    url: string;
} | {
    connectionId?: string;
    kind: 'ssh';
    source: Exclude<RouteSource, 'env'>;
    ssh: SshRouteConfig;
    token?: unknown;
};
export interface DesktopRemoteRouteInput {
    config: Record<string, any>;
    env?: {
        token?: null | string;
        url?: null | string;
    };
    profile?: null | string;
    registry: ConnectionRegistry;
}
/**
 * Pool key used by v1 settings/profile SSH (`sshConnections`).
 *
 * Bootstrap stores the tunnel under sshScopeKey(profile or null).
 * resolveDesktopRemoteRoute may also stamp a registry connectionId when
 * the host matches a v2 row. That id is identity, not the pool key.
 * Looking up backendScopeKey(connectionId, profile) misses the live tunnel.
 */
export declare function v1SshTerminalPoolKey(route: {
    source: string;
}, profile?: null | string): string;
/**
 * Select one remote route with the existing precedence and freeze any exact
 * registry identity before I/O. A null result means the profile resolves
 * locally. Invalid dial data remains the dialler's error, except the existing
 * env-pair validation which belongs to selection.
 */
export declare function resolveDesktopRemoteRoute({ config, env, profile, registry }: DesktopRemoteRouteInput): DesktopRemoteRoute | null;
export {};
