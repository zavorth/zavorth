import { type ConnectionRegistry } from './connection-registry';
export interface WindowConnectionRoute {
    connectionId: null | string;
    profile: string | undefined;
    registryScoped: boolean;
}
export declare function normalizeWindowConnectionRoute(value: unknown): WindowConnectionRoute | null;
export declare function registrySshScopeForWindowRoute(route: WindowConnectionRoute | null | undefined, registry: ConnectionRegistry): null | string;
export interface RegistrySshPoolEntry {
    registryConnectionId?: null | string;
    ssh?: unknown;
}
export declare function registrySshPoolScopeByConnectionId(entries: Iterable<readonly [string, RegistrySshPoolEntry | undefined]>, connectionId: string): null | string;
export declare class WindowConnectionRouteRegistry {
    private readonly routes;
    set(webContentsId: number, value: unknown): WindowConnectionRoute | null;
    get(webContentsId: number): WindowConnectionRoute | null;
    delete(webContentsId: number): void;
}
