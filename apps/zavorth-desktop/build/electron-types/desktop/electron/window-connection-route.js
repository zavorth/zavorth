import { backendScopeKey } from './connection-registry';
export function normalizeWindowConnectionRoute(value) {
    if (!value || typeof value !== 'object') {
        return null;
    }
    const input = value;
    const connectionId = typeof input.connectionId === 'string' ? input.connectionId.trim() : '';
    const profile = typeof input.profile === 'string' && input.profile.trim() ? input.profile.trim() : undefined;
    return {
        connectionId: connectionId || null,
        profile,
        registryScoped: input.registryScoped === true
    };
}
export function registrySshScopeForWindowRoute(route, registry) {
    if (!route?.registryScoped || !route.connectionId) {
        return null;
    }
    const source = registry.connections.find(connection => connection.id === route.connectionId);
    if (!source || source.kind !== 'ssh') {
        return null;
    }
    return backendScopeKey(route.connectionId, route.profile);
}
// The sshConnections pool has a single writer that publishes every tunnel under
// its per-profile bootstrap key while stamping the entry with the registry
// connection that owns it. A registry-scoped lookup under the composite
// backendScopeKey can therefore miss a live tunnel; this recovers the writer's
// actual key from the stamped identity, the same match managedSshScopeRole
// applies to pool entries.
export function registrySshPoolScopeByConnectionId(entries, connectionId) {
    for (const [scope, entry] of entries) {
        if (entry?.ssh && entry.registryConnectionId === connectionId) {
            return scope;
        }
    }
    return null;
}
export class WindowConnectionRouteRegistry {
    routes = new Map();
    set(webContentsId, value) {
        const route = normalizeWindowConnectionRoute(value);
        if (!route) {
            this.routes.delete(webContentsId);
            return null;
        }
        this.routes.set(webContentsId, route);
        return route;
    }
    get(webContentsId) {
        return this.routes.get(webContentsId) ?? null;
    }
    delete(webContentsId) {
        this.routes.delete(webContentsId);
    }
}
