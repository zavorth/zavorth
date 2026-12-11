import { atom } from 'nanostores';
import { desktopBridge } from '../bridge/DesktopBridge';
import {
  IPC_CHANNELS,
  type ComputerUseHostStatus,
  type HostRuntimePreferences,
  type ManagedUpdateHostStatus,
  type ModelFolderRecord,
  type PluginRepoProbeResult,
  type PoolLimitsConfig,
  type ProviderRadarSnapshot,
  type QuickEntryHostStatus,
  type RadarEndpointDescriptor,
  type ScreenshotHostStatus,
  type TerminalBackendsHostResponse,
  type TerminalPoolStatus,
  type UninstallHostSummary,
} from '../../../electron/bridge/IpcContracts.js';
import { getRendererGatewayClient } from '../gateway/RendererGatewayClient';
import { fetchGatewayHttpJson, resolveGatewayHttpOrigin } from '../gateway/gatewayHttpClient';
import { activeSessionIdStore } from '../session/SessionBus';
import { $providers, updateProviderConfig } from '../providers/ProvidersBus';
import { setVaultSecret, deleteVaultSecret, listVaultSecretKeys } from './SecretsVaultClient';
import {
  activeProfileIdStore,
  readScopedSetting,
  settingsVersionStore,
} from './ScopedSettingsStore';
import { customThemeStore } from '../theme/CustomThemeBus';
import type {
  DevicePairListResult,
  DeviceTokenRotateResult,
  GatewayOAuthProviderSummary,
  MailListResult,
  MailStatusResult,
  McpCatalogResult,
  McpCostCapLimits,
  MeetingJoinParams,
  MeetingProviderSetupResult,
  MeetingSessionSummary,
  MeetingSetupParams,
  MeetingStatusResult,
  MeetingTranscriptResult,
  PairedDeviceSummary,
  RowId,
  SessionBranchesListResult,
  SessionBranchSwitchResult,
  SessionId,
  UpdateStatusResult,
  UploadCompleteResult,
  VoiceStatusResult,
  WorkboardSnapshotResult,
} from '@zavorth/gateway-client-core';
import { rendererLogger } from '../logging/rendererLogger.js';

export const reasoningDisplayStore = atom<boolean>(true);

export function startReasoningDisplayPreferenceSync(): () => void {
  const syncPreference = () => {
    reasoningDisplayStore.set(readScopedSetting('chat.show_reasoning', true, { scope: 'profile' }));
  };
  syncPreference();
  return activeProfileIdStore.listen(syncPreference);
}
const CUSTOM_PETS_STORAGE_KEY = 'zavorth.companion.custom_pets';

export interface CustomCompanionEntry {
  readonly id: string;
  readonly name: string;
  readonly prompt: string;
  readonly style: string;
  readonly artworkUrl: string;
  readonly createdAt: string;
}

function readCustomPetsFromStorage(): readonly CustomCompanionEntry[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_PETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomCompanionEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as CustomCompanionEntry).id === 'string' &&
        typeof (item as CustomCompanionEntry).name === 'string' &&
        typeof (item as CustomCompanionEntry).artworkUrl === 'string',
    );
  } catch {
    return [];
  }
}

function persistCustomPets(entries: readonly CustomCompanionEntry[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CUSTOM_PETS_STORAGE_KEY, JSON.stringify(entries));
  } catch (error) { rendererLogger.debug('Ignore storage quota failures.', error); }
}

export const customPetsStore = atom<readonly CustomCompanionEntry[]>(readCustomPetsFromStorage());

export function addCustomPet(entry: CustomCompanionEntry): void {
  const next = [entry, ...customPetsStore.get().filter((p) => p.id !== entry.id)];
  customPetsStore.set(next);
  persistCustomPets(next);
  companionPresetStore.set(entry.id);
}

export function removeCustomPet(id: string): void {
  const next = customPetsStore.get().filter((p) => p.id !== id);
  customPetsStore.set(next);
  persistCustomPets(next);
  if (companionPresetStore.get() === id) {
    companionPresetStore.set('sentinel');
  }
}

export function deriveCustomPetName(prompt: string): string {
  const tokens = prompt
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word.length > 2);
  const picked = (tokens.length > 0 ? tokens : prompt.trim().split(/\s+/)).slice(0, 3);
  const formatted = picked
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
    .slice(0, 28)
    .trim();
  return formatted || 'Companion';
}

export interface CustomPetGenerationResult {
  readonly ok: boolean;
  readonly artworkUrl?: string;
  readonly suggestedName?: string;
  readonly error?: string;
  readonly unavailable?: boolean;
}

export async function generateCustomPetArtwork(input: {
  readonly prompt: string;
  readonly style?: string;
}): Promise<CustomPetGenerationResult> {
  const cleanPrompt = input.prompt.trim();
  if (!cleanPrompt) {
    return { ok: false, error: 'Prompt is required.' };
  }

  const resolvedStyle =
    !input.style || input.style === 'default'
      ? 'zavorth-default'
      : input.style;

  const styledPrompt =
    resolvedStyle === 'zavorth-default'
      ? `Full-body compact desktop companion pet sprite on a fully transparent background, no square frame, no background card, no text, clean expressive silhouette readable at small desktop size, harmonized with Zavorth minimal companion design: ${cleanPrompt}`
      : `Full-body compact desktop companion pet sprite on a fully transparent background, no square frame, no background card, no text, ${resolvedStyle} style, readable at small desktop size: ${cleanPrompt}`;

  const res = await fetchGatewayHttpJson<{
    readonly ok?: boolean;
    readonly code?: string;
    readonly error?: string;
    readonly data?: {
      readonly artifactId?: string;
      readonly storageRef?: string;
      readonly previewDataUrl?: string;
    };
  }>('/api/v2/media/generate', {
    method: 'POST',
    body: JSON.stringify({
      prompt: styledPrompt,
      style: resolvedStyle,
      size: '1024x1024',
    }),
  });

  if (!res.ok || !res.data?.ok || !res.data.data) {
    const code = res.data?.code;
    const unavailable =
      res.status === 503 || res.status === 0 || code === 'PROVIDER_UNAVAILABLE';
    return {
      ok: false,
      unavailable,
      error: res.data?.error || res.error || `HTTP ${res.status}`,
    };
  }

  const payload = res.data.data;
  const artworkUrl =
    payload.previewDataUrl ||
    (payload.storageRef
      ? `${resolveGatewayHttpOrigin()}/api/web/file-asset?path=${encodeURIComponent(payload.storageRef)}`
      : '');

  if (!artworkUrl) {
    return {
      ok: false,
      error: 'The gateway did not return a displayable artwork reference.',
    };
  }

  return {
    ok: true,
    artworkUrl,
    suggestedName: deriveCustomPetName(cleanPrompt),
  };
}

export const companionPresetStore = atom<string>('sentinel');
export const companionScaleStore = atom<number>(1);
export const companionRoamingStore = atom<boolean>(false);

const SAFE_FONT_FAMILIES: Readonly<Record<string, string>> = {
  system: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  inter: '"Inter", system-ui, sans-serif',
  georgia: 'Georgia, "Times New Roman", serif',
  jetbrains: '"JetBrains Mono", "Cascadia Code", monospace',
  fira: '"Fira Code", monospace',
  consolas: 'Consolas, "Courier New", monospace',
};

export const chatFontFamilyStore = atom<string>(
  readScopedSetting('chat.font_family', 'system', { scope: 'profile' }),
);
export const terminalFontFamilyStore = atom<string>(
  readScopedSetting('chat.terminal_font', 'jetbrains', { scope: 'profile' }),
);

export function resolveChatFontFamily(presetOrName: string): string {
  const normalized = presetOrName.trim().toLowerCase();
  return SAFE_FONT_FAMILIES[normalized] ?? (presetOrName.trim() || SAFE_FONT_FAMILIES.system);
}

export function resolveTerminalFontFamily(presetOrName: string): string {
  const normalized = presetOrName.trim().toLowerCase();
  return SAFE_FONT_FAMILIES[normalized] ?? (presetOrName.trim() || SAFE_FONT_FAMILIES.jetbrains);
}

export function applyChatFontFamily(presetOrName: string): void {
  chatFontFamilyStore.set(presetOrName);
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--zv-font-sans', resolveChatFontFamily(presetOrName));
  }
}

export function applyTerminalFontFamily(presetOrName: string): void {
  terminalFontFamilyStore.set(presetOrName);
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--zv-font-mono', resolveTerminalFontFamily(presetOrName));
  }
}

export function startTypographyPreferenceSync(): () => void {
  let active = true;
  const syncPreference = () => {
    applyChatFontFamily(readScopedSetting('chat.font_family', 'system', { scope: 'profile' }));
    applyTerminalFontFamily(readScopedSetting('chat.terminal_font', 'jetbrains', { scope: 'profile' }));
  };
  syncPreference();
  const stopProfile = activeProfileIdStore.listen(syncPreference);
  const stopSettings = settingsVersionStore.listen(syncPreference);
  const stopTheme = customThemeStore.listen(() => {
    // Theme application writes its own global font after updating the store.
    void Promise.resolve().then(() => {
      if (active) syncPreference();
    });
  });
  return () => {
    active = false;
    stopProfile();
    stopSettings();
    stopTheme();
  };
}

/** Pushes a runtime config update to the live Gateway when connected. */
export async function syncGatewayConfigValue(key: string, value: boolean | string | number): Promise<void> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') {
    return;
  }
  const sessionId = activeSessionIdStore.get();
  await client.setRuntimeConfig({
    ...(sessionId ? { sessionId } : {}),
    key,
    value: String(value),
  });
}

export async function applyCustomEndpointSetting(baseUrl: string): Promise<void> {
  const trimmed = baseUrl.trim();
  const providers = $providers.get();
  const targetId = providers['custom-openai'] ? 'custom-openai' : Object.keys(providers)[0];
  if (targetId && trimmed) {
    await updateProviderConfig(targetId, { baseUrl: trimmed });
  }
  await syncGatewayConfigValue('endpoints.customBaseUrl', trimmed);
}

export async function applyLocalModelSetting(
  field: 'enabled' | 'endpoint',
  value: boolean | string,
): Promise<void> {
  const providers = $providers.get();
  if (providers.ollama) {
    if (field === 'enabled') {
      await updateProviderConfig('ollama', { enabled: Boolean(value) });
    } else if (typeof value === 'string' && value.trim()) {
      await updateProviderConfig('ollama', { baseUrl: value.trim() });
    }
  }
  await syncGatewayConfigValue(`localModels.${field}`, value);
}

export async function fetchComputerUseHostStatus(): Promise<ComputerUseHostStatus | null> {
  if (!desktopBridge.isElectron) return null;
  try {
    const res = await desktopBridge.sendIpc<ComputerUseHostStatus | null>(
      IPC_CHANNELS.SYSTEM_COMPUTER_USE_STATUS,
    );
    return res && typeof res === 'object' ? res : null;
  } catch {
    return null;
  }
}

export async function requestComputerUseGrant(): Promise<ComputerUseHostStatus | null> {
  if (!desktopBridge.isElectron) return null;
  try {
    const res = await desktopBridge.sendIpc<ComputerUseHostStatus | null>(
      IPC_CHANNELS.SYSTEM_COMPUTER_USE_GRANT,
    );
    return res && typeof res === 'object' ? res : null;
  } catch {
    return null;
  }
}

export async function fetchTerminalBackends(): Promise<TerminalBackendsHostResponse | null> {
  if (!desktopBridge.isElectron) return null;
  try {
    const res = await desktopBridge.sendIpc<TerminalBackendsHostResponse | null>(
      IPC_CHANNELS.TERMINAL_LIST_BACKENDS,
    );
    return res && typeof res === 'object' && Array.isArray(res.backends) ? res : null;
  } catch {
    return null;
  }
}

export async function selectHostTerminalBackend(backend: string): Promise<TerminalBackendsHostResponse | null> {
  if (!desktopBridge.isElectron) return null;
  const res = await desktopBridge.sendIpc<TerminalBackendsHostResponse | null>(
    IPC_CHANNELS.TERMINAL_SELECT_BACKEND,
    { backend },
  );
  return res && typeof res === 'object' ? res : null;
}

export async function fetchPoolLimits(): Promise<PoolLimitsConfig | null> {
  if (!desktopBridge.isElectron) return null;
  try {
    return await desktopBridge.sendIpc<PoolLimitsConfig | null>(IPC_CHANNELS.SYSTEM_POOL_LIMITS_GET);
  } catch {
    return null;
  }
}

export async function savePoolLimits(config: Partial<PoolLimitsConfig>): Promise<PoolLimitsConfig | null> {
  if (!desktopBridge.isElectron) return null;
  return desktopBridge.sendIpc<PoolLimitsConfig | null>(IPC_CHANNELS.SYSTEM_POOL_LIMITS_SET, config);
}

export async function fetchScreenshotHostStatus(): Promise<ScreenshotHostStatus | null> {
  if (!desktopBridge.isElectron) return null;
  try {
    return await desktopBridge.sendIpc<ScreenshotHostStatus | null>(IPC_CHANNELS.SYSTEM_SCREENSHOT_STATUS);
  } catch {
    return null;
  }
}

export async function setScreenshotHostEnabled(enabled: boolean): Promise<ScreenshotHostStatus | null> {
  if (!desktopBridge.isElectron) return null;
  return desktopBridge.sendIpc<ScreenshotHostStatus | null>(IPC_CHANNELS.SYSTEM_SCREENSHOT_SET, { enabled });
}

export async function fetchQuickEntryHostStatus(): Promise<QuickEntryHostStatus | null> {
  if (!desktopBridge.isElectron) return null;
  try {
    return await desktopBridge.sendIpc<QuickEntryHostStatus | null>(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_STATUS);
  } catch {
    return null;
  }
}

export async function updateQuickEntryHostConfig(
  enabled: boolean,
  shortcut: string,
): Promise<QuickEntryHostStatus | null> {
  if (!desktopBridge.isElectron) return null;
  return desktopBridge.sendIpc<QuickEntryHostStatus | null>(IPC_CHANNELS.SYSTEM_QUICK_ENTRY_SET, {
    enabled,
    shortcut,
  });
}

export async function fetchUpdatesHostStatus(): Promise<ManagedUpdateHostStatus | null> {
  if (!desktopBridge.isElectron) return null;
  try {
    return await desktopBridge.sendIpc<ManagedUpdateHostStatus | null>(IPC_CHANNELS.SYSTEM_UPDATES_STATUS);
  } catch {
    return null;
  }
}

export async function fetchUninstallHostSummary(): Promise<UninstallHostSummary | null> {
  if (!desktopBridge.isElectron) return null;
  try {
    return await desktopBridge.sendIpc<UninstallHostSummary | null>(IPC_CHANNELS.SYSTEM_UNINSTALL_SUMMARY);
  } catch {
    return null;
  }
}

export async function probePluginRepository(identifier: string): Promise<PluginRepoProbeResult> {
  if (!desktopBridge.isElectron) {
    return {
      ok: false,
      identifier,
      hasAgentManifest: false,
      hasDesktopEntry: false,
      errorCode: 'marketplace.host_unavailable',
    };
  }
  return desktopBridge.sendIpc<PluginRepoProbeResult>(IPC_CHANNELS.MARKETPLACE_PROBE_PLUGIN, { identifier });
}

export async function fetchGatewayMcpCatalog(): Promise<McpCatalogResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.getMcpCatalog();
  } catch {
    return null;
  }
}

export async function testGatewayMcpServer(serverId: string): Promise<boolean> {
  const client = getRendererGatewayClient();
  if (!client) return false;
  try {
    const result = await client.testMcpServer({ serverId });
    return Boolean(result?.ok);
  } catch {
    return false;
  }
}

export async function addGatewayMcpServer(
  params: Parameters<NonNullable<ReturnType<typeof getRendererGatewayClient>>['addMcpServer']>[0],
): Promise<boolean> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return false;
  try {
    const summary = await client.addMcpServer(params);
    return Boolean(summary?.id);
  } catch {
    return false;
  }
}

export async function removeGatewayMcpServer(serverId: string): Promise<boolean> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return false;
  try {
    const res = await client.removeMcpServer({ serverId });
    return Boolean(res?.success);
  } catch {
    return false;
  }
}

export async function toggleGatewayMcpServer(serverId: string, enabled: boolean): Promise<boolean> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return false;
  try {
    const res = await client.toggleMcpServer({ serverId, enabled });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function runGatewayMcpOAuthFlow(serverId: string): Promise<{ ok: boolean; error?: string }> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') {
    return { ok: false, error: 'gateway_disconnected' };
  }
  const listener = await desktopBridge.sendIpc<{ id: string; redirectUri: string }>(
    IPC_CHANNELS.MCP_OAUTH_LISTEN,
  );
  let sessionId = '';
  try {
    const started = await client.startMcpOAuth({
      serverId,
      client_redirect_uri: listener.redirectUri,
    });
    sessionId = started.sessionId;
    await desktopBridge.sendIpc(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL, {
      url: started.authorizeUrl,
    });
    const callback = await desktopBridge.sendIpc<{
      code: string | null;
      error: string | null;
      iss: string | null;
      state: string | null;
    }>(IPC_CHANNELS.MCP_OAUTH_WAIT, { id: listener.id });
    if (callback.error || !callback.code || !callback.state) {
      await client.cancelMcpOAuth({ sessionId }).catch(() => {});
      return { ok: false, error: callback.error || 'oauth_cancelled' };
    }
    const completed = await client.callbackMcpOAuth({
      sessionId,
      code: callback.code,
      state: callback.state,
      ...(callback.iss ? { iss: callback.iss } : {}),
    });
    return { ok: Boolean(completed.ok) };
  } catch (err) {
    await desktopBridge.sendIpc(IPC_CHANNELS.MCP_OAUTH_CANCEL, { id: listener.id }).catch(() => {});
    if (sessionId) {
      await client.cancelMcpOAuth({ sessionId }).catch(() => {});
    }
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function fetchGatewayCostCaps(): Promise<McpCostCapLimits | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.getCostCapLimits();
  } catch {
    return null;
  }
}

export async function updateGatewayCostCaps(limits: Partial<McpCostCapLimits>): Promise<McpCostCapLimits | null> {
  const client = getRendererGatewayClient();
  if (!client) return null;
  return client.setCostCapLimits(limits);
}

export async function listEnvSecrets(): Promise<readonly string[]> {
  const res = await listVaultSecretKeys();
  return res.keys.filter((k) => k.startsWith('env:'));
}

export async function saveEnvSecret(name: string, value: string): Promise<boolean> {
  const clean = name.trim();
  if (!clean) return false;
  const res = await setVaultSecret(`env:${clean}`, value);
  return res.ok;
}

export async function removeEnvSecret(fullKey: string): Promise<boolean> {
  const key = fullKey.startsWith('env:') ? fullKey : `env:${fullKey}`;
  const res = await deleteVaultSecret(key);
  return res.ok;
}

export async function fetchHostRuntimePreferences(): Promise<HostRuntimePreferences | null> {
  if (!desktopBridge.isElectron) return null;
  try {
    return await desktopBridge.sendIpc<HostRuntimePreferences | null>(IPC_CHANNELS.SYSTEM_HOST_PREFS_GET);
  } catch {
    return null;
  }
}

export async function syncHostRuntimePreferences(
  patch: Partial<HostRuntimePreferences>,
): Promise<HostRuntimePreferences | null> {
  if (!desktopBridge.isElectron) return null;
  return desktopBridge.sendIpc<HostRuntimePreferences | null>(IPC_CHANNELS.SYSTEM_HOST_PREFS_SET, patch);
}

export async function fetchTerminalPoolStatus(): Promise<TerminalPoolStatus | null> {
  if (!desktopBridge.isElectron) return null;
  try {
    return await desktopBridge.sendIpc<TerminalPoolStatus | null>(IPC_CHANNELS.TERMINAL_POOL_STATUS);
  } catch {
    return null;
  }
}

const SECRET_TOKEN_RE = /\b(sk-[a-zA-Z0-9_-]{12,}|ghp_[a-zA-Z0-9]{16,}|xox[baprs]-[a-zA-Z0-9-]{12,}|AIza[0-9A-Za-z_-]{20,})\b/g;

export function redactSecretsText(text: string): string {
  if (!readScopedSetting('safety.redact_secrets', true, { scope: 'profile' })) {
    return text;
  }
  return text.replace(SECRET_TOKEN_RE, '[REDACTED]');
}

export async function fetchGatewayOAuthProviders(): Promise<readonly GatewayOAuthProviderSummary[]> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return [];
  try {
    const res = await client.listOAuthProviders();
    return res.providers ?? [];
  } catch {
    return [];
  }
}

export async function runGatewayProviderOAuthLogin(
  providerId: string,
  onDeviceCode?: (info: { readonly userCode: string; readonly verificationUri: string }) => void,
): Promise<{ ok: boolean; error?: string }> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') {
    return { ok: false, error: 'gateway_disconnected' };
  }
  const listener = await desktopBridge.sendIpc<{ id: string; redirectUri: string }>(
    IPC_CHANNELS.MCP_OAUTH_LISTEN,
  );
  let sessionId = '';
  try {
    const started = await client.startOAuth({
      providerId,
      client_redirect_uri: listener.redirectUri,
    });
    sessionId = started.sessionId;
    if (started.flowType === 'device_code') {
      await desktopBridge.sendIpc(IPC_CHANNELS.MCP_OAUTH_CANCEL, { id: listener.id }).catch(() => {});
      if (started.userCode && started.verificationUri) {
        onDeviceCode?.({ userCode: started.userCode, verificationUri: started.verificationUri });
        await desktopBridge.sendIpc(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL, {
          url: started.verificationUri,
        });
      }
      const deadline = Date.now() + 3 * 60 * 1000;
      const intervalMs = Math.max(2000, (started.interval || 5) * 1000);
      while (Date.now() < deadline) {
        const poll = await client.pollOAuth({ sessionId });
        if (poll.status === 'authorized') return { ok: true };
        if (poll.status === 'failed' || poll.status === 'cancelled' || poll.status === 'expired') {
          return { ok: false, error: poll.error || poll.status };
        }
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
      await client.cancelOAuth({ sessionId }).catch(() => {});
      return { ok: false, error: 'oauth_timeout' };
    }

    if (!started.authorizeUrl) {
      return { ok: false, error: 'oauth_missing_authorize_url' };
    }
    await desktopBridge.sendIpc(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL, { url: started.authorizeUrl });
    const callback = await desktopBridge.sendIpc<{
      code: string | null;
      error: string | null;
      state: string | null;
    }>(IPC_CHANNELS.MCP_OAUTH_WAIT, { id: listener.id });
    if (callback.error || !callback.code || !callback.state) {
      await client.cancelOAuth({ sessionId }).catch(() => {});
      return { ok: false, error: callback.error || 'oauth_cancelled' };
    }
    const completed = await client.callbackOAuth({
      sessionId,
      code: callback.code,
      state: callback.state,
    });
    return { ok: Boolean(completed.ok) };
  } catch (err) {
    await desktopBridge.sendIpc(IPC_CHANNELS.MCP_OAUTH_CANCEL, { id: listener.id }).catch(() => {});
    if (sessionId) {
      await client.cancelOAuth({ sessionId }).catch(() => {});
    }
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function disconnectGatewayOAuthProvider(providerId: string): Promise<boolean> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return false;
  try {
    const res = await client.disconnectOAuthProvider(providerId);
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function runGatewayFileUpload(
  file: { readonly name: string; readonly mimeType?: string; readonly bytes: Uint8Array; readonly sessionId?: string },
  signal: AbortSignal,
  onProgress: (pct: number) => void,
): Promise<UploadCompleteResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  const started = await client.startUpload({
    name: file.name,
    mimeType: file.mimeType,
    totalBytes: file.bytes.byteLength,
    sessionId: file.sessionId,
  });
  const chunkSize = Math.max(16 * 1024, started.maxChunkBytes || 256 * 1024);
  try {
    let offset = 0;
    while (offset < file.bytes.byteLength) {
      if (signal.aborted) {
        await client.cancelUpload({ uploadId: started.uploadId }).catch(() => {});
        return null;
      }
      const slice = file.bytes.subarray(offset, Math.min(file.bytes.byteLength, offset + chunkSize));
      let binary = '';
      for (let i = 0; i < slice.byteLength; i += 1) {
        binary += String.fromCharCode(slice[i] ?? 0);
      }
      const chunkBase64 = typeof btoa === 'function'
        ? btoa(binary)
        : Buffer.from(slice).toString('base64');
      await client.sendUploadChunk({ uploadId: started.uploadId, chunkBase64 });
      offset += slice.byteLength;
      onProgress(file.bytes.byteLength > 0 ? Math.round((offset / file.bytes.byteLength) * 100) : 100);
    }
    if (signal.aborted) {
      await client.cancelUpload({ uploadId: started.uploadId }).catch(() => {});
      return null;
    }
    return await client.completeUpload({ uploadId: started.uploadId });
  } catch {
    await client.cancelUpload({ uploadId: started.uploadId }).catch(() => {});
    return null;
  }
}

export async function fetchGatewayMailStatus(): Promise<MailStatusResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.getMailStatus();
  } catch {
    return null;
  }
}

export async function fetchGatewayMailList(limit?: number): Promise<MailListResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.listMailMessages(limit);
  } catch {
    return null;
  }
}

export async function markGatewayMailRead(mailId: string): Promise<boolean> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return false;
  try {
    const res = await client.markMailRead(mailId);
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function fetchGatewayVoiceStatus(): Promise<VoiceStatusResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.getVoiceStatus();
  } catch {
    return null;
  }
}

export async function setGatewayTtsLease(lease: string, active: boolean): Promise<boolean> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return false;
  try {
    const res = await client.setVoiceTtsLease(lease, active);
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function setGatewayVoiceWake(params: {
  status?: 'idle' | 'listening' | 'processing' | 'error';
  transcript?: string;
}): Promise<boolean> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return false;
  try {
    const res = await client.setVoiceWake(params);
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function transcribeGatewayAudio(
  dataUrl: string,
  mimeType?: string,
): Promise<{ ok: boolean; text: string } | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.transcribeVoice({ dataUrl, mimeType });
  } catch {
    return null;
  }
}

export async function fetchSessionBranches(
  sessionKey: string,
): Promise<SessionBranchesListResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.listSessionBranches(sessionKey);
  } catch {
    return null;
  }
}

export async function switchGatewaySessionBranch(
  sessionKey: string,
  branchId: string,
): Promise<SessionBranchSwitchResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.switchSessionBranch({ sessionKey, branchId });
  } catch {
    return null;
  }
}

export async function rewindGatewaySession(
  sessionKey: string,
  entryId: string,
): Promise<unknown> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.rewindSession({
      sessionId: sessionKey as SessionId,
      targetRowId: entryId as RowId,
      confirmTruncate: true,
    });
  } catch {
    return null;
  }
}

export async function fetchWorkboard(sessionKey: string): Promise<WorkboardSnapshotResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.getWorkboard(sessionKey);
  } catch {
    return null;
  }
}

export async function addWorkboardItem(
  sessionKey: string,
  title: string,
  priority: 'low' | 'medium' | 'high' = 'medium',
): Promise<WorkboardSnapshotResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.updateWorkboard({
      sessionKey,
      ops: [{ type: 'upsert', item: { title, status: 'todo', priority } }],
    });
  } catch {
    return null;
  }
}

export async function toggleWorkboardItemAction(
  sessionKey: string,
  itemId: string,
  action: 'complete' | 'reopen',
): Promise<WorkboardSnapshotResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    const res = await client.runWorkboardAction({ sessionKey, action, itemId });
    return res.board;
  } catch {
    return null;
  }
}

export async function fetchPairedDevices(): Promise<DevicePairListResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.listDevices();
  } catch {
    return null;
  }
}

export async function approvePendingDevice(
  requestId: string,
): Promise<PairedDeviceSummary | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    const res = await client.approveDevicePairing(requestId);
    return res.device;
  } catch {
    return null;
  }
}

export async function rejectPendingDevice(requestId: string): Promise<boolean> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return false;
  try {
    const res = await client.rejectDevicePairing(requestId);
    return Boolean(res.rejected);
  } catch {
    return false;
  }
}

export async function renamePairedDevice(deviceId: string, label: string): Promise<boolean> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return false;
  try {
    await client.renameDevice(deviceId, label);
    return true;
  } catch {
    return false;
  }
}

export async function removePairedDevice(deviceId: string): Promise<boolean> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return false;
  try {
    const res = await client.removeDevice(deviceId);
    return Boolean(res.removed);
  } catch {
    return false;
  }
}

export async function rotatePairedDeviceToken(
  deviceId: string,
  role = 'operator',
): Promise<DeviceTokenRotateResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.rotateDeviceToken({ deviceId, role });
  } catch {
    return null;
  }
}

export async function revokePairedDeviceToken(deviceId: string, role = 'operator'): Promise<boolean> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return false;
  try {
    await client.revokeDeviceToken({ deviceId, role });
    return true;
  } catch {
    return false;
  }
}

export async function fetchGatewayUpdateStatus(): Promise<UpdateStatusResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.getUpdateStatus();
  } catch {
    return null;
  }
}

export async function checkGatewayUpdates(
  channel?: 'stable' | 'extended-stable' | 'beta' | 'dev',
): Promise<UpdateStatusResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.checkUpdate(channel);
  } catch {
    return null;
  }
}

export async function runGatewayUpdate(
  channel?: 'stable' | 'extended-stable' | 'beta' | 'dev',
): Promise<UpdateStatusResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.runUpdate(channel ? { channel } : {});
  } catch {
    return null;
  }
}

export async function fetchMeetingBotStatus(): Promise<MeetingStatusResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.getMeetingStatus();
  } catch {
    return null;
  }
}

export async function listMeetingBotSessions(): Promise<readonly MeetingSessionSummary[]> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return [];
  try {
    const res = await client.listMeetingSessions();
    return res.sessions;
  } catch {
    return [];
  }
}

export async function setupMeetingProvider(
  params: MeetingSetupParams,
): Promise<MeetingProviderSetupResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.setupMeetingProvider(params);
  } catch {
    return null;
  }
}

export async function joinMeetingBot(
  params: MeetingJoinParams,
): Promise<MeetingSessionSummary | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    const res = await client.joinMeeting(params);
    return res.session;
  } catch {
    return null;
  }
}

export async function leaveMeetingBot(sessionId: string): Promise<MeetingSessionSummary | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    const res = await client.leaveMeeting(sessionId);
    return res.session;
  } catch {
    return null;
  }
}

export async function fetchMeetingTranscript(
  sessionId: string,
  sinceIndex?: number,
): Promise<MeetingTranscriptResult | null> {
  const client = getRendererGatewayClient();
  if (!client || client.state !== 'connected') return null;
  try {
    return await client.getMeetingTranscript(sessionId, sinceIndex);
  } catch {
    return null;
  }
}

export interface DbBackupRecord {
  readonly id: string;
  readonly filename: string;
  readonly createdAt: string;
  readonly size: number;
  readonly reason: string;
  readonly connectionCount: number;
}

export type DbBackupListOutcome =
  | { readonly ok: true; readonly backups: readonly DbBackupRecord[] }
  | { readonly ok: false; readonly error: string };

export async function fetchGatewayDbBackups(): Promise<DbBackupListOutcome> {
  const res = await fetchGatewayHttpJson<{ readonly backups?: readonly DbBackupRecord[] }>('/api/db-backups', {
    method: 'GET',
    timeoutMs: 5000,
  });
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error ?? `HTTP ${res.status}` };
  }
  return { ok: true, backups: Array.isArray(res.data.backups) ? res.data.backups : [] };
}

export async function createGatewayDbBackup(): Promise<
  | { readonly ok: true; readonly filename: string; readonly size: number }
  | { readonly ok: false; readonly error: string }
> {
  const res = await fetchGatewayHttpJson<{
    readonly created?: boolean;
    readonly filename?: string;
    readonly size?: number;
    readonly message?: string;
    readonly error?: string;
  }>('/api/db-backups', {
    method: 'PUT',
    timeoutMs: 8000,
  });
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error ?? `HTTP ${res.status}` };
  }
  if (!res.data.filename) {
    return { ok: false, error: res.data.message ?? res.data.error ?? 'Backup not created' };
  }
  return { ok: true, filename: res.data.filename, size: Number(res.data.size ?? 0) };
}

export async function restoreGatewayDbBackup(backupId: string): Promise<
  | { readonly ok: true; readonly connectionCount: number; readonly comboCount: number }
  | { readonly ok: false; readonly error: string }
> {
  const res = await fetchGatewayHttpJson<{
    readonly restored?: boolean;
    readonly connectionCount?: number;
    readonly comboCount?: number;
    readonly error?: string | { readonly message?: string };
  }>('/api/db-backups', {
    method: 'POST',
    body: JSON.stringify({ backupId }),
    timeoutMs: 10000,
  });
  if (!res.ok || !res.data?.restored) {
    const msg =
      typeof res.data?.error === 'string'
        ? res.data.error
        : res.data?.error?.message ?? res.error ?? `HTTP ${res.status}`;
    return { ok: false, error: msg };
  }
  return {
    ok: true,
    connectionCount: Number(res.data.connectionCount ?? 0),
    comboCount: Number(res.data.comboCount ?? 0),
  };
}

export async function fetchProviderRadarSnapshots(): Promise<readonly ProviderRadarSnapshot[]> {
  if (!desktopBridge.isElectron) return [];
  try {
    const res = await desktopBridge.sendIpc<ProviderRadarSnapshot[]>(IPC_CHANNELS.RADAR_GET_SNAPSHOTS);
    return Array.isArray(res) ? res : [];
  } catch {
    return [];
  }
}

export async function probeRadarProviders(
  descriptors: readonly RadarEndpointDescriptor[],
): Promise<readonly ProviderRadarSnapshot[]> {
  if (!desktopBridge.isElectron) return [];
  try {
    const res = await desktopBridge.sendIpc<ProviderRadarSnapshot[], readonly RadarEndpointDescriptor[]>(
      IPC_CHANNELS.RADAR_PROBE_ALL,
      descriptors,
    );
    return Array.isArray(res) ? res : [];
  } catch {
    return [];
  }
}

export async function listModelFolders(): Promise<readonly ModelFolderRecord[]> {
  if (!desktopBridge.isElectron) return [];
  try {
    const res = await desktopBridge.sendIpc<ModelFolderRecord[]>(IPC_CHANNELS.MODEL_FOLDERS_LIST);
    return Array.isArray(res) ? res : [];
  } catch {
    return [];
  }
}

export async function saveModelFolder(
  folder: Partial<ModelFolderRecord> & { label: string },
): Promise<readonly ModelFolderRecord[]> {
  if (!desktopBridge.isElectron) return [];
  try {
    const res = await desktopBridge.sendIpc<ModelFolderRecord[], Partial<ModelFolderRecord> & { label: string }>(
      IPC_CHANNELS.MODEL_FOLDERS_SAVE,
      folder,
    );
    return Array.isArray(res) ? res : [];
  } catch {
    return [];
  }
}

export async function deleteModelFolder(folderId: string): Promise<readonly ModelFolderRecord[]> {
  if (!desktopBridge.isElectron) return [];
  try {
    const res = await desktopBridge.sendIpc<ModelFolderRecord[], string>(IPC_CHANNELS.MODEL_FOLDERS_DELETE, folderId);
    return Array.isArray(res) ? res : [];
  } catch {
    return [];
  }
}

export async function assignModelsToFolder(
  folderId: string,
  modelIds: readonly string[],
): Promise<readonly ModelFolderRecord[]> {
  if (!desktopBridge.isElectron) return [];
  try {
    const res = await desktopBridge.sendIpc<ModelFolderRecord[], { folderId: string; modelIds: readonly string[] }>(
      IPC_CHANNELS.MODEL_FOLDERS_ASSIGN,
      { folderId, modelIds },
    );
    return Array.isArray(res) ? res : [];
  } catch {
    return [];
  }
}

export type ChatMascotSkin =
  | 'monochrome'
  | 'emerald'
  | 'studioWhite'
  | 'titanium'
  | 'chrome'
  | 'hidden';

export type ChatDensityMode = 'compact' | 'comfortable' | 'spacious';

const CHAT_MASCOT_SKIN_KEY = 'zavorth.chat.mascotSkin';
const CHAT_DENSITY_KEY = 'zavorth.chat.density';

const VALID_MASCOT_SKINS = new Set<ChatMascotSkin>([
  'monochrome',
  'emerald',
  'studioWhite',
  'titanium',
  'chrome',
  'hidden',
]);

const VALID_DENSITY_MODES = new Set<ChatDensityMode>([
  'compact',
  'comfortable',
  'spacious',
]);

function readChatMascotSkin(): ChatMascotSkin {
  if (typeof localStorage === 'undefined') return 'monochrome';
  try {
    const raw = localStorage.getItem(CHAT_MASCOT_SKIN_KEY) as ChatMascotSkin | null;
    return raw && VALID_MASCOT_SKINS.has(raw) ? raw : 'monochrome';
  } catch {
    return 'monochrome';
  }
}

function readChatDensity(): ChatDensityMode {
  if (typeof localStorage === 'undefined') return 'comfortable';
  try {
    const raw = localStorage.getItem(CHAT_DENSITY_KEY) as ChatDensityMode | null;
    return raw && VALID_DENSITY_MODES.has(raw) ? raw : 'comfortable';
  } catch {
    return 'comfortable';
  }
}

export const chatMascotSkinStore = atom<ChatMascotSkin>(readChatMascotSkin());
export const chatDensityStore = atom<ChatDensityMode>(readChatDensity());

export function setChatMascotSkin(skin: ChatMascotSkin): void {
  chatMascotSkinStore.set(skin);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CHAT_MASCOT_SKIN_KEY, skin);
    } catch (error) { rendererLogger.debug('Ignore storage quota failures.', error); }
  }
}

export function setChatDensity(density: ChatDensityMode): void {
  chatDensityStore.set(density);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CHAT_DENSITY_KEY, density);
    } catch (error) { rendererLogger.debug('Ignore storage quota failures.', error); }
  }
}
