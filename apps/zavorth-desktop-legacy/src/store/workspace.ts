import { atom } from 'nanostores';
import { defaultWorkspaceScopes, type DesktopWorkspaceScope } from '../workspaceScopes';
import type { ChannelSetupSnapshot, GatewayResilienceSnapshot, RuntimeCapabilitiesSnapshot } from '../apiClient';

const WORKSPACE_SCOPES_KEY = 'zvd:workspace-scopes';
const ACTIVE_WORKSPACE_SCOPE_KEY = 'zvd:active-workspace-scope-id';

function readStoredWorkspaceScopes(): DesktopWorkspaceScope[] {
  if (typeof localStorage === 'undefined') return defaultWorkspaceScopes;
  try {
    const raw = localStorage.getItem(WORKSPACE_SCOPES_KEY);
    if (!raw) return defaultWorkspaceScopes;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : defaultWorkspaceScopes;
  } catch {
    return defaultWorkspaceScopes;
  }
}

function readStoredWorkspaceScopeId(): string {
  if (typeof localStorage === 'undefined') return 'local';
  try {
    const raw = localStorage.getItem(ACTIVE_WORKSPACE_SCOPE_KEY);
    return raw && raw.trim() ? raw.trim() : 'local';
  } catch {
    return 'local';
  }
}

function persistWorkspaceScopes(scopes: DesktopWorkspaceScope[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(WORKSPACE_SCOPES_KEY, JSON.stringify(scopes));
  } catch {
    // Ignore storage quota or environment restrictions
  }
}

export const $workspaceScopes = atom<DesktopWorkspaceScope[]>(readStoredWorkspaceScopes());
export const $workspaceScopeId = atom<string>(readStoredWorkspaceScopeId());
export const $nexusStatus = atom<unknown>(null);
export const $channelSetup = atom<ChannelSetupSnapshot | null>(null);
export const $gatewayResilience = atom<GatewayResilienceSnapshot | null>(null);
export const $runtimeCapabilities = atom<RuntimeCapabilitiesSnapshot | null>(null);

export function setWorkspaceScopes(s: DesktopWorkspaceScope[] | ((current: DesktopWorkspaceScope[]) => DesktopWorkspaceScope[])) {
  const next = typeof s === 'function' ? s($workspaceScopes.get()) : s;
  $workspaceScopes.set(next);
  persistWorkspaceScopes(next);
}

export function setWorkspaceScopeId(id: string) {
  $workspaceScopeId.set(id);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(ACTIVE_WORKSPACE_SCOPE_KEY, id);
    } catch {
      // Ignore storage quota or environment restrictions
    }
  }
}

export function addWorkspaceScope(scope: DesktopWorkspaceScope) {
  const current = $workspaceScopes.get();
  if (!current.some(s => s.id === scope.id)) {
    const next = [...current, scope];
    $workspaceScopes.set(next);
    persistWorkspaceScopes(next);
  }
}

export function removeWorkspaceScope(id: string) {
  const current = $workspaceScopes.get();
  const next = current.filter(s => s.id !== id);
  const ensured = next.length > 0 ? next : defaultWorkspaceScopes.filter(s => s.kind === 'chat');
  $workspaceScopes.set(ensured);
  persistWorkspaceScopes(ensured);
  if ($workspaceScopeId.get() === id) {
    const fallback = ensured.find(s => s.kind === 'folder') || ensured[0] || defaultWorkspaceScopes[0];
    setWorkspaceScopeId(fallback.id);
  }
}

export function setNexusStatus(s: unknown) { $nexusStatus.set(s); }
export function setChannelSetup(c: ChannelSetupSnapshot | null) { $channelSetup.set(c); }
export function setGatewayResilience(g: GatewayResilienceSnapshot | null) { $gatewayResilience.set(g); }
export function setRuntimeCapabilities(r: RuntimeCapabilitiesSnapshot | null) { $runtimeCapabilities.set(r); }
