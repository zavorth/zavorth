/**
 * Desktop-managed SSH update transaction.
 *
 * This module is intentionally Electron-free. main.ts owns the concrete pool
 * maps, while this file owns the security-sensitive ordering and the remote
 * wire protocol:
 *
 *   gate dials -> drain every captured scope -> detached `hermes update`
 *   -> correlated terminal marker + durable receipt -> restore every scope
 *   -> lift the gate
 *
 * A remote URL/cloud connection never enters this lifecycle. Only SSH scopes
 * whose serve process is proved by the Desktop ownership record are supplied
 * by main.ts.
 */
declare const UPDATE_EXIT_INDEPENDENT_HANDOFF = 75;
declare const DEFAULT_REMOTE_UPDATE_TIMEOUT_MS: number;
declare const DEFAULT_REMOTE_CLEARANCE_TIMEOUT_MS: number;
declare const DEFAULT_REMOTE_UPDATE_POLL_MS = 1000;
declare const RECEIPT_GRACE_MS = 15000;
type ManagedUpdateOutcome = 'updated' | 'update-failed' | 'restore-failed' | 'update-and-restore-failed' | 'refused';
interface ManagedUpdateReceiptSummary {
    correlationId: string;
    outcome: string;
    startedAt?: string;
    finishedAt?: string;
    preSha?: string;
    postSha?: string;
    preVersion?: string;
    postVersion?: string;
    stopReason?: string;
}
interface ManagedUpdateScopeResult {
    profile: string;
    restored: boolean;
    error?: string;
}
interface ManagedConnectionUpdateResult {
    connectionId: string;
    correlationId: string;
    ok: boolean;
    updateOk: boolean;
    restoreOk: boolean;
    outcome: ManagedUpdateOutcome;
    exitCode: null | number;
    receipt: ManagedUpdateReceiptSummary | null;
    scopes: ManagedUpdateScopeResult[];
    error?: string;
    message?: string;
}
interface ManagedSshScope {
    key: string;
    profile: string;
}
interface RemoteUpdateTarget {
    ssh: {
        exec: (command: string, options?: {
            timeoutMs?: number;
            stdinData?: string;
        }) => Promise<string>;
    };
    platform: 'Darwin' | 'Linux' | 'Windows';
    hermesPath: string;
    hermesHome: string;
    pythonPath?: string;
}
type RemoteMarkerState = 'absent' | 'dead' | 'live' | 'malformed' | 'unavailable';
interface RemoteUpdateObservation {
    marker: RemoteMarkerState;
    markerPid?: number;
    launchIntent: 'absent' | 'dead' | 'present' | 'malformed' | 'unavailable';
    exitCode: null | number;
    receipt: ManagedUpdateReceiptSummary | null;
    coordinatorReady: null | {
        correlationId: string;
        pid: number;
    };
}
interface RemoteUpdateProof {
    exitCode: number;
    receipt: ManagedUpdateReceiptSummary;
}
interface ManagedUpdateDeps<TScope extends ManagedSshScope = ManagedSshScope> {
    connectionId: string;
    correlationId: string;
    scopes: TScope[];
    preflightRemote: () => Promise<void>;
    drainScope: (scope: TScope) => Promise<void>;
    updateRemote: () => Promise<RemoteUpdateProof>;
    awaitRestoreClearance: () => Promise<void>;
    closeTransports: () => Promise<void>;
    restoreScope: (scope: TScope) => Promise<unknown>;
    releaseGate: () => void;
    prepareRecovery?: () => Promise<void>;
    completeRecovery?: () => Promise<void>;
}
declare function validateCorrelationId(correlationId: string): string;
declare function managedSshTokenPersistencePlan(source: unknown, registryConnectionId?: string): {
    legacySource: 'global' | 'profile' | null;
    registryConnectionId: string;
};
declare function managedSshScopeRole(input: {
    connectionId: string;
    key: string;
    prefix: string;
    routeConnectionId?: string;
    state?: {
        primaryRegistryScope?: boolean;
        registryConnectionId?: string;
    } | null;
}): 'pool' | 'primary' | null;
type ManagedSshRecoveryScope = {
    key: string;
    kind: 'legacy' | 'primary' | 'registry';
    profile: string;
};
declare function managedSshRecoveryScopes(scopes: Iterable<{
    key: string;
    primary?: boolean;
    profile: string;
}>, registryPrefix: string): ManagedSshRecoveryScope[];
/**
 * Build the POSIX launch command. The SSH channel waits only for the tiny
 * launcher shell; the updater runs in a new session. Exit 75 is deliberately
 * not published by the wrapper because it means an independently-supervised
 * rollout worker owns the eventual terminal marker.
 */
declare function buildPosixManagedUpdateLaunch(target: RemoteUpdateTarget, correlationId: string): string;
/** Windows equivalent of buildPosixManagedUpdateLaunch. */
declare function buildWindowsManagedUpdateLaunch(target: RemoteUpdateTarget, correlationId: string): string;
declare function buildRemoteUpdateObservationCommand(target: RemoteUpdateTarget, correlationId: string): string;
declare function parseRemoteUpdateObservation(raw: string, correlationId: string): RemoteUpdateObservation;
declare function observeManagedRemoteUpdate(target: RemoteUpdateTarget, correlationId: string): Promise<RemoteUpdateObservation>;
declare function markerIsClear(observation: RemoteUpdateObservation): boolean;
declare function assertManagedUpdatePreflightClear(target: RemoteUpdateTarget, correlationId: string): Promise<void>;
declare function launchManagedRemoteUpdate(target: RemoteUpdateTarget, correlationId: string): Promise<void>;
declare function waitForManagedRemoteUpdate(target: RemoteUpdateTarget, correlationId: string, options?: {
    timeoutMs?: number;
    pollMs?: number;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
}): Promise<RemoteUpdateProof>;
declare function executeManagedRemoteUpdate(target: RemoteUpdateTarget, correlationId: string, options?: Parameters<typeof waitForManagedRemoteUpdate>[2], onLaunchProved?: () => Promise<void>): Promise<RemoteUpdateProof>;
declare function waitForManagedRemoteClearance(target: RemoteUpdateTarget, correlationId: string, options?: {
    timeoutMs?: number;
    pollMs?: number;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
    requireTerminal?: boolean;
}): Promise<void>;
declare function runManagedSshUpdate<TScope extends ManagedSshScope>(deps: ManagedUpdateDeps<TScope>): Promise<ManagedConnectionUpdateResult>;
declare function refusedManagedSshUpdate(connectionId: string, correlationId: string, error: string): {
    connectionId: string;
    correlationId: string;
    ok: boolean;
    updateOk: boolean;
    restoreOk: boolean;
    outcome: "refused";
    exitCode: any;
    receipt: any;
    scopes: any[];
    error: string;
    message: string;
};
declare function waitForManagedUpdateOperations(getOperations: () => Iterable<Promise<unknown>>): Promise<void>;
declare function recoverManagedSshScopes<TScope>(deps: {
    afterClearance?: () => Promise<void>;
    awaitClearance: () => Promise<void>;
    completeRecovery: () => Promise<void>;
    restoreScope: (scope: TScope) => Promise<unknown>;
    scopes: TScope[];
}): Promise<PromiseSettledResult<unknown>[]>;
declare function fenceManagedSshBootstrapPublication<T>(deps: {
    assertCanPublish: () => void;
    publish: () => T;
    rollback: (cause: unknown) => Promise<void>;
}): Promise<T>;
declare function waitForManagedSshBootstrapFence(entries: Iterable<{
    metadata?: {
        registryConnectionId?: string;
    };
    promise: Promise<unknown>;
}>, connectionId: string): Promise<void>;
declare class ManagedConnectionUpdateGate {
    private readonly durableOwner;
    private claims;
    constructor(durableOwner?: (connectionId: string) => string | null);
    claim(connectionId: string, correlationId: string): boolean;
    release(connectionId: string, correlationId: string): void;
    assertCanDial(connectionId: string, correlationId?: string): void;
    assertCanMutate(connectionId: string): void;
    owner(connectionId: string): string | null;
}
export { assertManagedUpdatePreflightClear, buildPosixManagedUpdateLaunch, buildRemoteUpdateObservationCommand, buildWindowsManagedUpdateLaunch, DEFAULT_REMOTE_CLEARANCE_TIMEOUT_MS, DEFAULT_REMOTE_UPDATE_POLL_MS, DEFAULT_REMOTE_UPDATE_TIMEOUT_MS, executeManagedRemoteUpdate, fenceManagedSshBootstrapPublication, launchManagedRemoteUpdate, ManagedConnectionUpdateGate, type ManagedConnectionUpdateResult, type ManagedSshRecoveryScope, managedSshRecoveryScopes, type ManagedSshScope, managedSshScopeRole, managedSshTokenPersistencePlan, type ManagedUpdateDeps, type ManagedUpdateOutcome, type ManagedUpdateReceiptSummary, type ManagedUpdateScopeResult, markerIsClear, observeManagedRemoteUpdate, parseRemoteUpdateObservation, RECEIPT_GRACE_MS, recoverManagedSshScopes, refusedManagedSshUpdate, type RemoteUpdateObservation, type RemoteUpdateProof, type RemoteUpdateTarget, runManagedSshUpdate, UPDATE_EXIT_INDEPENDENT_HANDOFF, validateCorrelationId, waitForManagedRemoteClearance, waitForManagedRemoteUpdate, waitForManagedSshBootstrapFence, waitForManagedUpdateOperations };
