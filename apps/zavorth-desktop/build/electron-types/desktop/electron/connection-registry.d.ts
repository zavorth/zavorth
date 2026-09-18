/**
 * connection-registry.ts
 *
 * Pure, electron-free helpers for the desktop's multi-connection registry —
 * the v2 successor to the single global `mode` + `remote` block in
 * connection.json. The registry is a named list of agent SOURCES (local
 * runtime, remote gateways, Hermes Cloud instances, SSH hosts) that are all
 * registered at once; routing/pooling changes that consume the registry land
 * separately, so this module is deliberately storage-shaped, not
 * transport-shaped.
 *
 * Design rules (agreed with Teknium, Aug 2026):
 *  - Every connection carries a REQUIRED, registry-unique `label` (the
 *    "device name"). Uniqueness is case-insensitive so `Homelab` and
 *    `homelab` can't coexist and produce two identical badges.
 *  - When two sources expose the same profile name, surfaces disambiguate as
 *    `@<profile>-<label-slug>` — `agentHandle()` is the one place that rule
 *    lives.
 *  - The registry ALWAYS contains exactly one `local` connection (the app's
 *    own runtime). It cannot be removed; it is the default primary.
 *  - `primary` designates the connection that owns the window backend (boot
 *    overlay, install/update machinery). Removing the primary retargets to
 *    the local entry rather than leaving a dangling id.
 *
 * Kept standalone (no `import 'electron'`) so it unit-tests with `node --test`
 * — same pattern as connection-config.ts / backend-probes.ts. main.ts wires
 * these into the IPC layer and owns file I/O + secret encryption.
 */
export declare const REGISTRY_VERSION = 2;
export declare const LOCAL_CONNECTION_ID = "local";
/** Connection kinds. 'cloud' is remote-shaped (see modeIsRemoteLike) but keeps
 * its provenance so the UI can render the right card and updates can skip
 * platform-managed instances. */
export type ConnectionKind = 'cloud' | 'local' | 'remote' | 'ssh';
export interface RegistryConnection {
    id: string;
    kind: ConnectionKind;
    /** Required, unique (case-insensitive) display name — the "device name". */
    label: string;
    /** remote/cloud: normalized base URL. */
    url?: string;
    /** remote/cloud: 'token' | 'oauth'. */
    authMode?: 'oauth' | 'token';
    /** remote: encrypted token envelope (opaque here; main.ts encrypts/decrypts). */
    token?: unknown;
    /** remote/cloud: extra gateway headers (Cloudflare Access etc.). Secret
     * envelopes, same shape as `token`; names pre-filtered through
     * normalizeRemoteHeaders. Optional and additive — v2 registries written
     * before this field keep loading unchanged. */
    headers?: Record<string, unknown>;
    /** cloud: portal org slug/id the instance was discovered under. */
    org?: string;
    /** ssh fields (normalizeSshConfig shapes). */
    host?: string;
    user?: string;
    port?: number;
    keyPath?: string;
    remoteHermesPath?: string;
    remoteProfile?: string;
}
/**
 * A registry entry that failed normalization (#94246). The raw entry is USER
 * DATA — it is preserved verbatim here (and re-persisted on every write)
 * instead of being silently dropped, so a malformed/corrupt entry never
 * requires "delete connections.json" recovery and never loses the user's
 * connection material.
 */
export interface QuarantinedRegistryEntry {
    reason: string;
    entry: unknown;
}
/** Upper bound on preserved quarantine entries so a pathological file cannot
 * grow the registry without limit. Oldest-first within one load pass. */
export declare const REGISTRY_QUARANTINE_CAP = 20;
export interface ConnectionRegistry {
    version: typeof REGISTRY_VERSION;
    /** id of the connection that owns the window/primary backend. */
    primary: string;
    /** Which saved source Sessions should restore when the app launches. */
    launchMode: 'last-used' | 'primary';
    /** Last source the Sessions workspace successfully opened. Additive in v2
     * so registries written before multi-source switching still normalize. */
    lastUsed: string;
    connections: RegistryConnection[];
    /** Entries preserved from a malformed load — absent when empty. */
    quarantined?: QuarantinedRegistryEntry[];
}
/** Canonical comparison key for label uniqueness. */
export declare function labelKey(label: string): string;
/**
 * Derive a registry-unique label from a candidate: clamps to LABEL_MAX (a
 * migrated URL host can exceed it, which would fail validation on any later
 * edit) and suffixes " 2" / " 3" / … on collision. The single home of the
 * label-dedup rule — normalizeRegistry and the migration both use it.
 */
export declare function uniqueLabel(candidate: string, taken: Iterable<string>): string;
/** Kebab-slug of a label for ids and @handles. Never empty for a non-empty label. */
export declare function labelSlug(label: string): string;
/**
 * The one place the duplicate-agent naming rule lives: a profile that exists
 * on several registered sources renders as `@<profile>-<label-slug>`;
 * a profile unique across the roster keeps its bare name.
 */
export declare function agentHandle(profile: string, connectionLabel: string, duplicated: boolean): string;
/**
 * Pool key for a backend serving (connection, profile). The local/primary
 * connection keeps the BARE profile key so every legacy pool entry, reaper
 * log line, and touch call stays byte-identical for single-source users;
 * non-local connections get an unambiguous composite (`conn:<id>::<profile>`)
 * that cannot collide with a plain profile name (colons are invalid in
 * profile names).
 *
 * NOTE: the renderer's socket registry uses the twin implementation in
 * apps/shared/src/backend-scope.ts (`@hermes/shared`) — tsconfig project
 * boundaries prevent a single physical module here. The two are pinned
 * byte-identical by the cross-copy contract test in
 * connection-registry.test.ts; change BOTH or that test fails.
 */
export declare function backendScopeKey(connectionId: null | string | undefined, profile: null | string | undefined): string;
/**
 * Inverse of backendScopeKey(): recover (connectionId, profile) from a pool
 * key. A bare profile key (the local/primary scope) maps to a null
 * connectionId. Used by the post-resume rebuild path (#93910) to re-dial a
 * retired pool entry through the same claim-guarded ensure path a renderer
 * would use.
 */
export declare function parseBackendScopeKey(key: string): {
    connectionId: null | string;
    profile: string;
};
/** All pool keys owned by a connection share this prefix (used to stop them on remove). */
export declare function backendScopePrefix(connectionId: string): string;
export interface RegistryLocalRoute {
    /** Reuse the legacy v1 ensureBackend path — it already resolves to the
     * app's own local runtime, so single-source behavior stays byte-identical. */
    delegate: boolean;
    /** Pool key for the forced-local child when not delegating. */
    poolKey: string;
}
export interface ResolvedConnectionSshDescriptor {
    effectiveConfigFingerprint?: string;
    host?: string;
    keyPath?: string;
    port?: number;
    remoteHermesPath?: string;
    remoteProfile?: string;
    user?: string;
}
export interface ResolvedConnectionDescriptor {
    authMode?: unknown;
    baseUrl?: string;
    /** Property presence means this descriptor claims registry qualification.
     * Invalid or retired claims fail closed; only descriptors with no such
     * property may enter the legacy compatibility resolver. */
    connectionId?: unknown;
    headers?: Record<string, unknown>;
    mode?: 'local' | 'remote';
    org?: unknown;
    remoteHost?: string;
    remoteKind?: 'cloud' | 'ssh' | 'url';
    ssh?: ResolvedConnectionSshDescriptor;
    token?: unknown;
}
/**
 * Recover registry identity for a descriptor resolved through the legacy v1
 * profile path. Registry-scoped routes already carry `connectionId`; that
 * exact identity is authoritative only while it names a current registry
 * entry. Only genuinely unqualified descriptors may use compatibility
 * inference, which keeps migrated per-profile remotes truthful until v1 is
 * retired without letting malformed qualification fall through to a weaker
 * endpoint-shaped identity.
 */
export declare function resolvedConnectionId(registry: ConnectionRegistry, descriptor: ResolvedConnectionDescriptor): null | string;
export interface ReuseMatchingPrimarySshBackendOptions {
    connectionId: null | string | undefined;
    effectiveFingerprint: (source: RegistryConnection) => Promise<string>;
    ensurePrimary: () => Promise<ResolvedConnectionDescriptor>;
    profile: null | string | undefined;
    registry: ConnectionRegistry;
    source: RegistryConnection;
}
/**
 * Reuse the v1 window SSH backend only when its actual dialing identity matches
 * the registry primary. Resolving that descriptor may boot the primary; a
 * mismatch returns null without reusing it so the caller continues with its
 * separately scoped registry backend. A matching descriptor is returned
 * unchanged and the caller may re-stamp routing fields such as profile and
 * connectionId. Guards run before either async dependency so secondary
 * profiles and sources never bootstrap the primary.
 */
export declare function reuseMatchingPrimarySshBackend({ connectionId, effectiveFingerprint, ensurePrimary, profile, registry, source }: ReuseMatchingPrimarySshBackendOptions): Promise<null | ResolvedConnectionDescriptor>;
/**
 * Whether a registry-scoped request names the already-running primary backend.
 * Main uses this before opening a pooled registry backend so the registry's
 * primary SSH/remote source cannot spawn a second isolated server for the same
 * descriptor.
 */
export declare function registrySourceOwnsPrimaryBackend(registry: ConnectionRegistry, connectionId: null | string | undefined, descriptor: ResolvedConnectionDescriptor): boolean;
/**
 * How the registry's 'local' entry resolves a backend for `profile`.
 *
 * The 'local' entry means THIS machine's runtime — always. The legacy
 * ensureBackend() path instead follows the v1 connection.json routing table,
 * where a global remote mode (or a per-profile remote override) resolves to a
 * REMOTE descriptor. A migrated user whose v1 global mode was remote gets that
 * remote as the registry primary AND keeps the mandatory 'local' entry, so
 * delegating 'local' to the v1 route made the roster's "This device" rows
 * enumerate and dial the remote box: every profile appeared twice (forcing
 * -slug handles) and "local" agents talked to the remote.
 *
 * When the v1 route is already local we delegate (legacy path, byte-identical
 * pool keys). When v1 says remote, the local entry spawns its own genuinely
 * local child under a composite pool key: backendScopeKey('local', p) maps to
 * the BARE profile key by design, and that slot may already hold the v1
 * route's REMOTE descriptor — so the forced-local child pools under the
 * `conn:local::<profile>` form instead (colons are invalid in profile names,
 * so it cannot collide).
 */
export declare function resolveRegistryLocalRoute(profile: null | string | undefined, opts?: {
    globalRemote?: boolean;
    profileRemoteOverride?: boolean;
}): RegistryLocalRoute;
/**
 * Whether the roster enumeration should SKIP the registry's local entry as
 * connect-on-demand. True when the local source is the forced-local route
 * (primary resolves remote — enumerating would spawn a local backend the
 * user never asked for, minting a phantom `default` agent and forcing
 * -device handles onto the real one) AND no forced-local child is already
 * pooled. Pure — main.ts feeds it the live route + pool keys.
 */
export declare function shouldDeferLocalEnumeration(route: RegistryLocalRoute, poolKeys: Iterable<string>, connectionId?: string): boolean;
export interface ConnectionAgents {
    connection: RegistryConnection;
    /** Profile names enumerated from the connection, or null when unreachable /
     * connect-on-demand (ssh not yet dialed). */
    profiles: null | string[];
    /** Credential-free profile metadata from the same connection. Kept separate
     * from `profiles` so old enumerators can continue returning names only. */
    profileMetadata?: Record<string, RosterProfileMetadata>;
    /** Present when profiles is null: why enumeration was skipped. */
    error?: string;
    /** Stable backend identity from the connection's /api/status (`install_id`).
     * Two connections reporting the same id are the SAME physical install
     * registered under two addresses (hostname + Tailscale IP), so the roster
     * collapses their rows. Absent on older backends → no collapse (fully
     * backward compatible). */
    installId?: string;
}
export interface RosterAgent {
    connectionId: string;
    connectionKind: ConnectionKind;
    connectionLabel: string;
    profile: string;
    /** Backend profile when the registry route maps the Desktop profile name. */
    targetProfile?: string;
    /** Bare profile name, or `<profile>-<label-slug>` when the profile name
     * exists on more than one registered source (the @name-device rule). */
    handle: string;
    /** Rich metadata for this exact connection + profile, when enumerated. */
    profileMetadata?: RosterProfileMetadata;
}
export interface RosterProfileMetadata {
    display_name?: string;
    title?: string;
    ui_meta?: Record<string, unknown>;
    has_avatar?: boolean;
}
/**
 * Roster enumeration skips undialed sources (connect-on-demand) and reports
 * unreachable ones with `profiles: null`. Reuse the last successful profile
 * list so Bot Mode does not go empty (or drop to a partial roster) the moment
 * a source is briefly unreachable — SSH tunnels drop on sleep/wake, and a
 * remote gateway bounce (VPS restart) otherwise erased its bots from the
 * roster until the next successful enumeration ("my 4 bots show as 2", Aug
 * 2026 bundle). Never-seen SSH sources still get a `default` seed so the
 * device is clickable; never-seen remote sources stay empty (no seed) since
 * an unreachable URL is not evidence a backend exists there.
 */
export declare function rememberSshEnumeration(enumeration: Pick<ConnectionAgents, 'error' | 'profiles'>, cached: null | string[] | undefined, kind: ConnectionKind): Pick<ConnectionAgents, 'error' | 'profiles'>;
/** Whether an undialed SSH source should be inventoried again. Cached
 *  successes never retry. Failures retry after `retryAfterMs` so a cold box
 *  does not stay seeded as `default` until the user hits Test. */
export declare function shouldRetrySshInventory(hasCache: boolean, lastAttemptMs: null | number | undefined, nowMs: number, retryAfterMs?: number): boolean;
/** Turn `ls ~/.hermes/profiles` output into roster names. Always includes
 *  `default`. Drops rollback snapshots and junk lines. */
export declare function parseRemoteProfileListing(text: string): string[];
/**
 * Flatten per-connection profile enumerations into the union roster, applying
 * the duplicate-handle rule ONCE across all sources. Pure so the disambiguation
 * policy is testable without IPC; main.ts feeds it live enumerations.
 */
export declare function buildAgentRoster(enumerations: ConnectionAgents[], opts?: {
    primaryConnectionId?: string;
}): RosterAgent[];
export interface UpdateEligibility {
    eligible: boolean;
    /** Present when not eligible: 'cloud-managed' (platform updates it). */
    reason?: 'cloud-managed';
}
/**
 * Whether "Update all instances" may drive this connection. Hermes Cloud
 * instances are platform-managed — we never run `hermes update` against them.
 * Local, remote, and ssh sources are all eligible (reachability and busy
 * checks happen at dispatch time, not here).
 */
export declare function updateEligibility(connection: RegistryConnection): UpdateEligibility;
/** Mint a registry-unique id from a label (slug, then -2/-3… suffixes). */
export declare function connectionIdForLabel(label: string, taken: Iterable<string>): string;
export interface ConnectionInput {
    id?: string;
    kind: ConnectionKind;
    label: string;
    url?: string;
    authMode?: string;
    token?: unknown;
    headers?: Record<string, unknown>;
    org?: string;
    host?: string;
    user?: string;
    port?: number | string;
    keyPath?: string;
    remoteHermesPath?: string;
    remoteProfile?: string;
}
/**
 * Validate + normalize a save payload into a RegistryConnection.
 * Throws with a user-facing message on any violation. `registry` supplies the
 * uniqueness context; when `input.id` matches an existing entry this is an
 * edit and that entry is excluded from the label-collision check.
 */
export declare function normalizeConnectionInput(input: ConnectionInput, registry: ConnectionRegistry): RegistryConnection;
/**
 * Merge a (possibly partial) edit payload over the stored entry so fields the
 * editor doesn't carry survive a save. Renaming a migrated cloud entry must
 * not drop its `org` (downstream update-fanout uses it to skip
 * platform-managed instances), and renaming an ssh entry must not drop
 * `remoteHermesPath`/`remoteProfile`. Only fields the payload explicitly
 * carries (non-undefined) override; `token` is deliberately NOT merged here —
 * the caller owns secret handling.
 */
export declare function mergeConnectionInput(input: ConnectionInput, existing?: null | RegistryConnection): ConnectionInput;
/**
 * True when an edit changes how a connection is DIALED — endpoint, auth, or
 * ssh routing fields — as opposed to a cosmetic label rename. Callers use
 * this to decide whether live pooled backends / renderer sockets for the
 * connection must be recycled after a save: a label-only edit keeps traffic
 * flowing, while a url/token/host change means everything currently open
 * points at the OLD target and must be torn down and re-dialed.
 */
export declare function connectionDialFieldsChanged(before: RegistryConnection, after: RegistryConnection): boolean;
/**
 * Coerce arbitrary parsed JSON into a valid registry: version stamped, a
 * local entry guaranteed, labels de-duplicated defensively (suffix, never
 * drop), primary always pointing at an existing entry. A hand-edited or
 * corrupt file degrades to a minimal local-only registry rather than
 * throwing at boot.
 */
export declare function normalizeRegistry(raw: unknown): ConnectionRegistry;
/**
 * One-time import of the v1 connection.json shape (global `mode` + `remote`
 * block + per-profile `profiles` map) into a v2 registry. v1 had no labels,
 * so they are derived (URL host, SSH host, "This device") and uniqued by
 * suffixing. The active v1 global connection becomes the primary. The v1
 * file is left untouched by the caller — old builds keep working.
 *
 * Per-profile override entries become registry connections too (deduped by
 * URL/host against the global block), so a user who had `research` pinned to
 * a second gateway sees both sources registered on first launch.
 */
export declare function migrateV1ToRegistry(v1: unknown): ConnectionRegistry;
/** Insert or replace by id. Input must already be normalized/validated. */
export declare function upsertConnection(registry: ConnectionRegistry, entry: RegistryConnection): ConnectionRegistry;
/**
 * Remove a connection. The local entry is not removable; removing the
 * current primary retargets primary to local.
 */
export declare function removeConnection(registry: ConnectionRegistry, id: string): ConnectionRegistry;
/** Point the window/primary backend at another registered connection. */
export declare function setPrimaryConnection(registry: ConnectionRegistry, id: string): ConnectionRegistry;
/** Remember the last source the Sessions workspace opened successfully. */
export declare function setLastUsedConnection(registry: ConnectionRegistry, id: string): ConnectionRegistry;
/**
 * Reconcile a successfully-coerced global v1 connection config into the v2
 * registry. Settings still writes connection.json for compatibility, but an
 * Apply must publish the same primary identity to connections.json in the
 * same transaction or the live remote descriptor has no connectionId.
 *
 * Remote-shaped entries are matched by normalized URL across remote/cloud so
 * changing provenance never duplicates a gateway. Existing identity and
 * user-chosen label win; a new entry derives both from the host. Switching to
 * local keeps registered remotes available while moving primary/last-used
 * back to This device.
 */
export declare function reconcileAppliedGlobalConnection(registry: ConnectionRegistry, config: Record<string, any>): ConnectionRegistry;
/**
 * Heal an already-created registry that never learned about the v1 route it is
 * supposed to be serving.
 *
 * `migrateV1ToRegistry` runs exactly once — only when connections.json does not
 * exist. A user who was local at that moment and configured a remote gateway
 * afterwards (Settings -> Gateway writes connection.json alone) ends up with a
 * live remote that the registry cannot name: `resolvedConnectionId` returns
 * null, `primary` still says `local`, and every launch force-switches the
 * window onto a fresh local backend seconds after boot. Deleting
 * connections.json by hand is the only recovery today.
 *
 * Deliberately narrow: heal ONLY when the v1 global route has no matching
 * registry entry at all. That is the drift state and nothing else. If the
 * route is already registered but `primary` names another source, the user
 * chose that in the Connections panel and we leave it alone.
 *
 * SSH drifts the same way remote does: a v1 global `mode:'ssh'` route (host,
 * no url) written by Settings after the one-shot migration has no registry
 * identity, so `resolvedConnectionId` returns null, `primary` stays `local`,
 * and every launch re-homes the window onto a local backend — and because the
 * heal used to skip SSH entirely, the two files re-drifted after every update
 * relaunch instead of converging once.
 */
export declare function reconcileRegistryDrift(registry: ConnectionRegistry, v1: unknown): {
    changed: boolean;
    registry: ConnectionRegistry;
};
/** Choose whether launch restores the explicit primary or the last-used source. */
export declare function setConnectionLaunchMode(registry: ConnectionRegistry, launchMode: string): ConnectionRegistry;
