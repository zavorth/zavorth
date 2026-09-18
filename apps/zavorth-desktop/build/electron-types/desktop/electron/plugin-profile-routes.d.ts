export interface ProfileRouteConfig {
    cloudOrg: string;
    mode: 'cloud' | 'local' | 'remote' | 'ssh';
    remoteUrl: string;
    sshHost: string;
    sshPort: null | number;
    sshRemoteHermesPath: string;
    sshRemoteProfile: string;
    sshUser: string;
}
export interface EffectiveSshRoute {
    hostname: string;
    port: null | number;
    user: string;
}
export interface OpaqueProfileRoute {
    connectionId: string;
    mode: 'local' | 'remote';
    profile: string;
    targetProfile: string;
}
interface RegistryProfileRouteAgent {
    connectionId: string;
    profile: string;
}
interface RegistryProfileRouteSource {
    [field: string]: unknown;
    id: string;
    kind: 'cloud' | 'local' | 'remote' | 'ssh';
    remoteProfile?: string;
}
interface BuildRegistryProfileRoutesOptions {
    agents: RegistryProfileRouteAgent[];
    legacyRoutes?: OpaqueProfileRoute[];
    sources: RegistryProfileRouteSource[];
}
interface BuildOpaqueProfileRoutesOptions {
    getProfileConfig: (profile: string) => ProfileRouteConfig | Promise<ProfileRouteConfig>;
    globalConfig: ProfileRouteConfig;
    installationId: string;
    primaryProfile: string;
    profileNames: string[];
    resolveSsh: (config: ProfileRouteConfig) => Promise<EffectiveSshRoute>;
}
/** A 'connect-on-demand' local enumeration was intentionally deferred, not
 * failed — it must not be treated as a failure or Bot Mode will synthesize
 * cached local rows on remote-only workspaces where local was never dialed.
 * The sentinel is set by `enumerateRegistryAgentSources` in main.ts when
 * `shouldDeferLocalEnumeration` (connection-registry.ts) defers the local
 * source. */
export declare function isLocalEnumerationFailure(error?: string): boolean;
/** Return cached local profile names only when the local roster read failed. */
export declare function localRouteFallbackProfiles(agents: RegistryProfileRouteAgent[], localConnectionId: string, profileNames: string[], localEnumerationFailed: boolean): string[];
/** Credential-free seed routes let a plugin be the first caller to lazily dial
 * an SSH source. Once a source has roster agents, those live profiles are the
 * inventory and no speculative seed is needed. */
export declare function undialedSshRouteSeeds(agents: RegistryProfileRouteAgent[], sources: RegistryProfileRouteSource[]): Array<{
    connectionId: string;
    profile: string;
}>;
/**
 * Resolve Desktop routing profiles at the Electron boundary and return only
 * keyed, credential-free descriptors to the renderer/plugin runtime.
 */
export declare function buildOpaqueProfileRoutes({ getProfileConfig, globalConfig, installationId, primaryProfile, profileNames, resolveSsh }: BuildOpaqueProfileRoutesOptions): Promise<OpaqueProfileRoute[]>;
/**
 * Project the union registry roster into the narrow plugin descriptor. Registry
 * ids and profile names are routing identities; endpoint/auth/source fields are
 * deliberately discarded here. A registry source of kind `local` always means
 * the actual local runtime, independently of legacy v1 global/profile routing.
 */
export declare function buildRegistryProfileRoutes({ agents, sources }: BuildRegistryProfileRoutesOptions): OpaqueProfileRoute[];
/** Add the backend profile scope only for registry remote/cloud descriptors. */
export declare function registryGatewayWsUrl(connection: {
    profile?: null | string;
    sharedRemote?: boolean;
}, wsUrl: string): string;
export {};
