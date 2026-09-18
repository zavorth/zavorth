interface SessionListResponse {
    sessions: unknown[];
    total: number;
    [key: string]: unknown;
}
export interface ProfileSessionsResponse extends SessionListResponse {
    profile_totals: Record<string, number>;
}
type FetchJsonForProfile = (profile: string | null, path: string) => Promise<unknown>;
/** Preserve the registry source that served a session REST response.
 *
 * A registry-pinned request is dispatched directly to that remote host, so its
 * own session rows naturally omit Desktop's synthetic `connection_id`. Without
 * restoring that provenance, a `profile: "default"` row later resumes through
 * the legacy local primary instead of the active registry gateway. */
export declare function tagRegistrySessionResponse(path: string, data: unknown, connectionId: string): unknown;
export declare function mergeProfileSessionWindow(rows: unknown[], offset: number, limit: number): unknown[];
export interface SidebarSessionSliceParams {
    cron: URLSearchParams;
    messaging: URLSearchParams;
    recents: URLSearchParams;
}
/** Build the three remote-profile sidebar reads from one workspace scope. */
export declare function buildSidebarSessionSliceParams(searchParams: URLSearchParams): SidebarSessionSliceParams;
/** Fetch the primary backend's profile-aware session slice, falling back to an empty result when unavailable. */
export declare function fetchPrimaryProfileSessions(searchParams: URLSearchParams, fetchJsonForProfile: FetchJsonForProfile): Promise<ProfileSessionsResponse>;
/** One CONNECTED (already-pooled) registry gateway whose sessions belong in the
 *  unified list. `backends` carries the resolved descriptors: one per pooled
 *  (connection, profile) pair for ssh-scoped sources, a single shared host for
 *  remote/cloud. The caller resolves descriptors — this module only fetches,
 *  tags, and dedupes, so it stays unit-testable. */
export interface RegistrySessionSource {
    connectionId: string;
    /** 'ssh' backends each run AS one remote profile; anything else is a shared
     *  host serving every profile via ?profile=. */
    kind: string;
    backends: Array<{
        descriptor: unknown;
        profileLabel: null | string;
    }>;
}
type GetJsonForDescriptor = (descriptor: unknown, path: string) => Promise<unknown>;
/**
 * Every connected registry gateway's session rows for the unified Sessions
 * list (#88880), tagged with the owning `connection_id` + remote `profile` so
 * the renderer can route an open through the connection-scoped gateway.
 *
 * Hidden rows stay hidden: these reads NEVER pass `include_hidden`, so the
 * backend's default `hidden = 0` filter applies — Bot Mode canonical chats
 * (persisted hidden) are excluded from the global list exactly as local ones
 * are. Do not add include_hidden here; the Bots view has its own scoped
 * browser for those.
 *
 * A dead or erroring gateway contributes nothing rather than breaking the
 * sidebar.
 */
export declare function fetchRegistrySessionRows(sources: RegistrySessionSource[], searchParams: URLSearchParams, getJson: GetJsonForDescriptor): Promise<unknown[]>;
/** Splice registry-gateway rows into an already-merged unified list: dedupe by
 *  session id (a v1 remote-override splice may already carry a row), keep the
 *  recency sort, and extend the per-profile totals so truncation flags stay
 *  honest. Mutates and returns `merged`/`profileTotals` the way the v1 splice
 *  does. */
export declare function spliceRegistrySessionRows(merged: unknown[], registryRows: unknown[], profileTotals: Record<string, number>): {
    added: number;
};
export declare function fetchRemoteProfileSessions(profile: string, searchParams: URLSearchParams, fetchJsonForProfile: FetchJsonForProfile): Promise<SessionListResponse>;
/**
 * #85834: which remote profile owns `sessionId`, when a /api/sessions/{id}
 * caller supplied no profile hint. Reads the same per-remote lists the list
 * endpoints splice into the sidebar (each fetch is per-profile, so a hit IS
 * the owner). Dead remotes contribute nothing; returns null when no remote
 * lists the id — the intercept then falls through to the local backend
 * exactly as before.
 */
export declare function findRemoteOwnerProfileForSession(sessionId: string, remoteProfiles: readonly string[], listForProfile: (profile: string, searchParams: URLSearchParams) => Promise<SessionListResponse | null>): Promise<null | string>;
export {};
