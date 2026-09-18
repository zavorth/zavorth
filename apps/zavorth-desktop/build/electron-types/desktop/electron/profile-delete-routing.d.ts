/** Parse a profile name from an `/api/profiles/<name>` request path. */
export declare function profileNameFromPath(path: unknown): string | null;
/** Parse a `hermes:api` request into the profile name a DELETE targets. */
export declare function profileNameFromDeleteRequest(request: any): string;
export type ProfileDeleteAction = 'noop' | 'teardown-primary' | 'teardown-pool';
export interface ProfileDeleteDecision {
    action: ProfileDeleteAction;
    profile: string | null;
}
export interface ProfileDeleteDecisionDeps {
    isDefaultProfile: (profile: string) => boolean;
    isValidProfileName: (profile: string) => boolean;
    primaryProfileKey: () => string;
}
export interface ConnectionScopedProfileDeleteRequest {
    connectionId?: unknown;
    method?: unknown;
    path?: unknown;
    profile?: unknown;
}
export interface ConnectionScopedProfileDeleteDeps<T> {
    acquire: (profile: string) => () => void;
    connectionKind: (connectionId: string) => string;
    dispatch: (routeProfile: null) => Promise<T>;
    isDefaultProfile: (profile: string) => boolean;
    isValidProfileName: (profile: string) => boolean;
    prepareLocal: (request: ConnectionScopedProfileDeleteRequest) => Promise<void>;
    teardownConnection: (connectionId: string, profile: string) => Promise<void>;
}
/**
 * Run an explicit registry profile DELETE under the same process-wide gate as
 * legacy deletion. Teardown and dispatch are injected so the Electron caller
 * can stop either local profile pools or one connection-qualified backend.
 * Dispatch deliberately receives a null route profile: resolving the deleted
 * profile again would recurse into the gate (and could recreate its home).
 */
export declare function dispatchConnectionScopedProfileDelete<T>(request: ConnectionScopedProfileDeleteRequest, deps: ConnectionScopedProfileDeleteDeps<T>): Promise<T>;
/**
 * Process-local barrier for profile deletion. Electron IPC handlers run
 * concurrently, so tearing down a pooled backend is not enough by itself: a
 * renderer reconnect can enter ensureBackend() while the DELETE request is
 * still removing the profile and recreate its HERMES_HOME.
 *
 * Counts instead of a Set keep overlapping requests for the same profile
 * blocked until the last request releases its lease.
 */
export declare class ProfileDeletionGate {
    #private;
    acquire(profile: unknown): () => void;
    blocks(profile: unknown): boolean;
    assertCanStart(profile: unknown): void;
}
/**
 * Validate the final boundary before spawning a local profile backend. The
 * deletion gate closes the in-flight race; the directory check rejects a
 * delayed renderer retry after the DELETE request has already completed.
 */
export declare function assertLocalProfileCanStart(profile: unknown, gate: ProfileDeletionGate, profileDirectoryExists: (profile: string) => boolean): void;
/**
 * A local profile can occupy the legacy bare pool slot or the explicit-local
 * registry slot when the v1 route points elsewhere. Both processes own the
 * same on-disk profile and must be stopped before deleting it.
 */
export declare function localProfilePoolKeys(profile: unknown): string[];
/**
 * Pure decision logic for prepareProfileDeleteRequest: given the parsed
 * profile name (or null), decide which side-effecting branch the caller
 * should take and what profile name it should ultimately report as
 * torn-down. No I/O, no async -- the caller performs the actual teardown
 * based on `action`.
 */
export declare function decideProfileDeleteAction(profile: string | null, deps: ProfileDeleteDecisionDeps): ProfileDeleteDecision;
/**
 * Route the next `hermes:api` request away from the primary/window backend
 * whenever a profile was just torn down -- otherwise ensureBackend would
 * spawn a fresh pool backend for the deleted profile, whose
 * ensure_hermes_home() recreates the directory the delete just removed.
 */
export declare function resolveRouteProfile(tornDownProfile: string | null, profile: string | null | undefined): string | null | undefined;
