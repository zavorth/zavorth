import type { FirstRunSetupDecision } from './first-run-setup-gate';
export interface PrimaryBackendStartupOptions<Backend, RuntimeBackend, Remote, Connection> {
    connectRemote: (remote: Remote) => Promise<Connection>;
    ensureLocalRuntime: (backend: Backend) => Promise<RuntimeBackend>;
    prepareLocalBackend: () => Backend | Promise<Backend>;
    resolveRemote: () => Promise<Remote | null>;
    waitForDecision: (backend: Backend) => Promise<FirstRunSetupDecision>;
    waitForLocalStart: () => Promise<unknown>;
}
export type PrimaryBackendStartupResult<RuntimeBackend, Connection> = {
    kind: 'local';
    backend: RuntimeBackend;
} | {
    kind: 'remote';
    connection: Connection;
};
interface ResolvedPrimaryRemote {
    authMode?: 'oauth' | 'token';
    baseUrl: string;
    connectionId?: string;
    remoteHermesVersion?: string;
    remoteHost?: string;
    remoteKind?: 'cloud' | 'ssh' | 'url';
    source?: string;
    ssh?: {
        effectiveConfigFingerprint?: string;
        host?: string;
        keyPath?: string;
        port?: number;
        remoteHermesPath?: string;
        remoteProfile?: string;
        user?: string;
    };
    token: unknown;
    wsUrl: string;
}
/**
 * Build the renderer-facing primary remote descriptor without dropping route
 * identity. Tests cross this same seam, so adding a field to the resolved
 * remote cannot silently disappear during primary startup.
 */
export declare function createPrimaryRemoteConnection<State extends object>(remote: ResolvedPrimaryRemote, logs: string[], windowState: State): {
    token: unknown;
    wsUrl: string;
    logs: string[];
    ssh?: {
        effectiveConfigFingerprint?: string;
        host?: string;
        keyPath?: string;
        port?: number;
        remoteHermesPath?: string;
        remoteProfile?: string;
        user?: string;
    };
    connectionId?: string;
    baseUrl: string;
    mode: "remote";
    source: string;
    authMode: "oauth" | "token";
    remoteHost: string;
    remoteKind: "cloud" | "ssh" | "url";
    remoteHermesVersion: string;
} & State;
export declare class FirstRunSetupResetError extends Error {
    readonly firstRunSetupReset = true;
    constructor();
}
export declare function runPrimaryBackendStartup<Backend, RuntimeBackend, Remote, Connection>({ connectRemote, ensureLocalRuntime, prepareLocalBackend, resolveRemote, waitForDecision, waitForLocalStart }: PrimaryBackendStartupOptions<Backend, RuntimeBackend, Remote, Connection>): Promise<PrimaryBackendStartupResult<RuntimeBackend, Connection>>;
export {};
