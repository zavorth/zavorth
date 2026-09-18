import { connectionScopeKey, modeIsRemoteLike, normalizeSshConfig, normAuthMode, profileRemoteOverride, profileSshOverride } from './connection-config';
import { matchingConnectionId } from './connection-route-identity';
function withConnectionId(route, connectionId) {
    return connectionId ? { ...route, connectionId } : route;
}
/**
 * Pool key used by v1 settings/profile SSH (`sshConnections`).
 *
 * Bootstrap stores the tunnel under sshScopeKey(profile or null).
 * resolveDesktopRemoteRoute may also stamp a registry connectionId when
 * the host matches a v2 row. That id is identity, not the pool key.
 * Looking up backendScopeKey(connectionId, profile) misses the live tunnel.
 */
export function v1SshTerminalPoolKey(route, profile) {
    if (route.source === 'profile') {
        return connectionScopeKey(profile) || '';
    }
    return '';
}
/**
 * Select one remote route with the existing precedence and freeze any exact
 * registry identity before I/O. A null result means the profile resolves
 * locally. Invalid dial data remains the dialler's error, except the existing
 * env-pair validation which belongs to selection.
 */
export function resolveDesktopRemoteRoute({ config, env = {}, profile, registry }) {
    const profileKey = connectionScopeKey(profile);
    const profileConfig = profileKey ? config.profiles?.[profileKey] : null;
    const sshOverride = profileSshOverride(config, profile);
    if (sshOverride) {
        const route = { ...sshOverride, kind: 'ssh' };
        return withConnectionId({
            kind: 'ssh',
            source: 'profile',
            ssh: sshOverride,
            token: profileConfig?.token
        }, matchingConnectionId(registry, route, 'unique'));
    }
    const override = profileRemoteOverride(config, profile);
    if (override) {
        const kind = profileConfig?.mode === 'cloud' ? 'cloud' : 'remote';
        const authMode = override.authMode === 'oauth' ? 'oauth' : 'token';
        const route = { ...profileConfig, kind };
        return withConnectionId({
            authMode,
            headers: override.headers,
            kind,
            org: kind === 'cloud' ? String(profileConfig?.org || '').trim() || undefined : undefined,
            source: 'profile',
            token: override.token,
            url: override.url
        }, matchingConnectionId(registry, route, 'unique'));
    }
    const envUrl = String(env.url || '').trim();
    if (envUrl) {
        const envToken = String(env.token || '').trim();
        if (!envToken) {
            throw new Error('HERMES_DESKTOP_REMOTE_URL is set but HERMES_DESKTOP_REMOTE_TOKEN is not. ' +
                'Both must be provided to connect to a remote Hermes backend.');
        }
        return { authMode: 'token', kind: 'remote', source: 'env', token: envToken, url: envUrl };
    }
    if (config.mode === 'ssh') {
        const ssh = normalizeSshConfig({ mode: 'ssh', ...(config.remote || {}) });
        if (!ssh) {
            throw new Error('SSH remote mode is selected but no host is configured.');
        }
        const route = { ...ssh, kind: 'ssh' };
        return withConnectionId({ kind: 'ssh', source: 'settings', ssh, token: config.remote?.token }, matchingConnectionId(registry, route, 'primary'));
    }
    if (!modeIsRemoteLike(config.mode)) {
        // Registry-primary fallback (#91564/#90316): "Make primary" on a
        // registered remote/cloud/ssh gateway only rewrites connections.json —
        // the v1 config.mode stays 'local'. Without this rung the primary boot
        // resolves local and spawns a loopback `hermes serve` the desktop never
        // uses (it dials the registry primary separately): duplicated MCP sets,
        // port squat, and a respawn on every poll. A 'local' registry primary
        // still resolves null, so genuinely-local desktops are untouched.
        return resolveRegistryPrimaryRoute(registry);
    }
    const kind = config.mode === 'cloud' ? 'cloud' : 'remote';
    const authMode = normAuthMode(config.remote?.authMode);
    const route = { ...config.remote, kind };
    return withConnectionId({
        authMode,
        headers: config.remote?.headers,
        kind,
        org: kind === 'cloud' ? String(config.remote?.org || '').trim() || undefined : undefined,
        source: 'settings',
        token: config.remote?.token,
        url: String(config.remote?.url || '')
    }, matchingConnectionId(registry, route, 'primary'));
}
/**
 * Lowest-precedence rung: the v2 registry PRIMARY's own transport. Returns
 * null unless the primary names a remote/cloud/ssh entry — i.e. only when the
 * user explicitly made a non-local registered gateway their primary.
 */
function resolveRegistryPrimaryRoute(registry) {
    const primaryId = String(registry?.primary || '').trim();
    if (!primaryId) {
        return null;
    }
    const entry = (registry.connections || []).find(connection => connection.id === primaryId);
    if (!entry) {
        return null;
    }
    if (entry.kind === 'ssh') {
        const ssh = normalizeSshConfig({ ...entry, mode: 'ssh' });
        if (!ssh) {
            return null;
        }
        return { connectionId: entry.id, kind: 'ssh', source: 'registry', ssh, token: entry.token };
    }
    if (entry.kind !== 'remote' && entry.kind !== 'cloud') {
        return null;
    }
    const url = String(entry.url || '').trim();
    if (!url) {
        return null;
    }
    return {
        authMode: normAuthMode(entry.authMode),
        connectionId: entry.id,
        headers: entry.headers,
        kind: entry.kind,
        org: entry.kind === 'cloud' ? String(entry.org || '').trim() || undefined : undefined,
        source: 'registry',
        token: entry.token,
        url
    };
}
