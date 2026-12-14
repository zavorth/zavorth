import { atom, computed } from 'nanostores';
import {
  createTurnUndoHistory,
  normalizeLifecycleSnapshot,
  orderStatusStackGroups,
  type CheckpointRecord,
  type CompactionNoticeState,
  type GatewayLifecycleSnapshot,
  type StatusGroupKind,
  type StatusStackGroup,
  type StatusStackItem,
  type TurnSnapshot,
} from '@zavorth/core';
import type { RightRailTab } from '@/core/workspace/rightRailTab';
import { desktopBridge } from '../bridge/DesktopBridge';
import {
  $workspaceLayout,
  closeRightPane,
  openRightPaneTab,
  toggleRightPane,
} from '../workspace/workspaceLayoutStorage';
import { setActiveProfileId } from '../settings/ScopedSettingsStore';
import {
  IPC_CHANNELS,
  type GatewayEndpointDescriptor,
  type GatewayEndpointProbeResult,
  type GatewayStatusPayload,
  type GatewaySwitchResult,
  type ProfileDescriptor,
  type ProfileSwitchResult,
  type ProfileUpsertRequest,
} from '../contracts/IpcContracts.js';
import { rendererLogger } from '../logging/rendererLogger.js';

const SIDEBAR_OPEN_KEY = 'zavorth.presentation.sidebar_open';
const SIDEBAR_WIDTH_KEY = 'zavorth.presentation.sidebar_width';

const STATUSBAR_VISIBLE_KEY = 'zavorth.presentation.statusbar_visible';
const STATUSBAR_HIDDEN_IDS_KEY = 'zavorth.presentation.statusbar_hidden_ids';

function readBool(key: string, fallback: boolean): boolean {
  if (typeof localStorage === 'undefined') return fallback;
  const raw = localStorage.getItem(key);
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

function writeBool(key: string, value: boolean): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(key, String(value));
  }
}

function readNum(key: string, fallback: number, min: number, max: number): number {
  if (typeof localStorage === 'undefined') return fallback;
  const raw = Number(localStorage.getItem(key));
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(Math.max(raw, min), max);
}

function writeNum(key: string, value: number): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(key, String(value));
  }
}

export const STATUSBAR_HIDDEN_BY_DEFAULT: readonly string[] = [
  'agents',
  'cache-hit-rate',
  'context-usage',
  'cron',
  'running-timer',
  'session-timer',
  'system-resources',
  'terminal',
  'tokens-per-second',
  'webhooks',
];

export function sanitizeHiddenIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of value) {
    if (typeof entry === 'string' && entry.length > 0 && !seen.has(entry)) {
      seen.add(entry);
      result.push(entry);
    }
  }
  return result;
}

function readHiddenIds(key: string): string[] {
  if (typeof localStorage === 'undefined') return [...STATUSBAR_HIDDEN_BY_DEFAULT];
  const raw = localStorage.getItem(key);
  if (raw === null) return [...STATUSBAR_HIDDEN_BY_DEFAULT];
  try {
    return sanitizeHiddenIds(JSON.parse(raw));
  } catch {
    return [...STATUSBAR_HIDDEN_BY_DEFAULT];
  }
}

function writeStringList(key: string, value: readonly string[]): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(key, JSON.stringify(value));
  }
}

export const sidebarOpenStore = atom<boolean>(readBool(SIDEBAR_OPEN_KEY, true));
export const sidebarWidthStore = atom<number>(readNum(SIDEBAR_WIDTH_KEY, 272, 210, 420));

// The right rail is rendered by UnifiedWorkspace from the persisted workspace
// layout. These stores expose that single source to the chrome instead of
// keeping a second, unsynchronized copy of the rail state.
export const rightRailOpenStore = computed(
  $workspaceLayout,
  (layout) => layout.isRightPaneOpen,
);
export const rightRailTabStore = computed(
  $workspaceLayout,
  (layout) => layout.rightPanelTab,
);

export const statusbarVisibleStore = atom<boolean>(readBool(STATUSBAR_VISIBLE_KEY, true));
export const statusbarHiddenIdsStore = atom<readonly string[]>(readHiddenIds(STATUSBAR_HIDDEN_IDS_KEY));

export const hudModeStore = atom<boolean>(false);
export const commandPaletteOpenStore = atom<boolean>(false);

export const findBarOpenStore = atom<boolean>(false);
export const findBarQueryStore = atom<string>('');

export const gatewayStatusStore = atom<GatewayStatusPayload>({
  connected: false,
  url: '',
  activePort: 0,
  mode: 'disconnected',
});

export const statusStackGroupsStore = atom<readonly StatusStackGroup[]>([]);
export const compactionNoticeStore = atom<CompactionNoticeState>({
  active: false,
  tokensSummarized: 0,
});
export const checkpointsStore = atom<readonly CheckpointRecord[]>([]);

export function setStatusStackGroups(groups: readonly StatusStackGroup[]): void {
  statusStackGroupsStore.set(orderStatusStackGroups(groups));
}

export function updateStatusStackGroup(group: StatusStackGroup): void {
  const current = statusStackGroupsStore.get().filter((g) => g.kind !== group.kind);
  if (Array.isArray(group.items) && group.items.length > 0) {
    statusStackGroupsStore.set(orderStatusStackGroups([...current, group]));
  } else {
    statusStackGroupsStore.set(orderStatusStackGroups(current));
  }
}

export function dismissStatusStackItem(kind: StatusGroupKind, itemId: string): void {
  const current = statusStackGroupsStore.get();
  const updated = current
    .map((g) => {
      if (g.kind !== kind) return g;
      return {
        ...g,
        items: g.items.filter((item) => item.id !== itemId),
      };
    })
    .filter((g) => g.items.length > 0);
  statusStackGroupsStore.set(orderStatusStackGroups(updated));
}

export function clearStatusStackGroups(): void {
  statusStackGroupsStore.set([]);
}

export function applyGatewayLifecycle(
  snapshot: GatewayLifecycleSnapshot | null | undefined,
): void {
  const normalized = normalizeLifecycleSnapshot(snapshot);
  checkpointsStore.set(normalized.checkpoints);
  compactionNoticeStore.set(normalized.compaction);
}

export function resetSessionTelemetryAndLifecycle(): void {
  statusStackGroupsStore.set([]);
  compactionNoticeStore.set({ active: false, tokensSummarized: 0 });
  checkpointsStore.set([]);
}

export const turnUndoHistory = createTurnUndoHistory();
export const canUndoTurnStore = atom<boolean>(false);

export function recordTurnSnapshot(snapshot: TurnSnapshot): void {
  turnUndoHistory.push(snapshot);
  canUndoTurnStore.set(turnUndoHistory.canUndo());
}

export function undoLastTurn(): TurnSnapshot | null {
  const restored = turnUndoHistory.undo();
  canUndoTurnStore.set(turnUndoHistory.canUndo());
  return restored;
}

export function redoLastTurn(): TurnSnapshot | null {
  const reapplied = turnUndoHistory.redo();
  canUndoTurnStore.set(turnUndoHistory.canUndo());
  return reapplied;
}

export interface SwitchOperationState {
  readonly status: 'idle' | 'pending' | 'success' | 'error';
  readonly errorCode?: string;
  readonly target?: string;
  readonly rolledBack?: boolean;
}

export const gatewayEndpointsRegistryStore = atom<readonly GatewayEndpointDescriptor[]>([]);
export const profilesRegistryStore = atom<readonly ProfileDescriptor[]>([
  { id: 'default', label: 'default', isDefault: true },
]);
export const gatewaySwitchStateStore = atom<SwitchOperationState>({ status: 'idle' });
export const profileSwitchStateStore = atom<SwitchOperationState>({ status: 'idle' });

export function registerGatewayEndpoint(endpoint: GatewayEndpointDescriptor): void {
  const current = gatewayEndpointsRegistryStore.get();
  if (current.some((e) => e.url === endpoint.url)) {
    gatewayEndpointsRegistryStore.set(
      current.map((e) => (e.url === endpoint.url ? endpoint : e)),
    );
    return;
  }
  gatewayEndpointsRegistryStore.set([...current, endpoint]);
}

export function registerProfile(profile: ProfileDescriptor): void {
  const current = profilesRegistryStore.get();
  if (current.some((p) => p.id === profile.id)) return;
  profilesRegistryStore.set([...current, profile]);
}

export async function loadGatewayEndpointsRegistry(): Promise<readonly GatewayEndpointDescriptor[]> {
  if (!desktopBridge.isElectron) {
    return gatewayEndpointsRegistryStore.get();
  }
  try {
    const list = await desktopBridge.sendIpc<readonly GatewayEndpointDescriptor[]>(
      IPC_CHANNELS.GATEWAY_LIST_ENDPOINTS,
    );
    if (Array.isArray(list)) {
      gatewayEndpointsRegistryStore.set(list);
      return list;
    }
  } catch (err) {
    rendererLogger.warn('[LayoutBus] Failed to load gateway endpoints registry:', err);
  }
  return gatewayEndpointsRegistryStore.get();
}

export async function loadProfilesRegistry(): Promise<readonly ProfileDescriptor[]> {
  if (!desktopBridge.isElectron) {
    return profilesRegistryStore.get();
  }
  try {
    const list = await desktopBridge.sendIpc<readonly ProfileDescriptor[]>(
      IPC_CHANNELS.PROFILE_LIST,
    );
    if (Array.isArray(list) && list.length > 0) {
      profilesRegistryStore.set(list);
      return list;
    }
  } catch (err) {
    rendererLogger.warn('[LayoutBus] Failed to load profiles registry:', err);
  }
  return profilesRegistryStore.get();
}

export async function probeGatewayEndpoint(
  url: string,
): Promise<GatewayEndpointProbeResult> {
  if (!desktopBridge.isElectron) {
    return { ok: false, url, errorCode: 'gateway.host_unavailable' };
  }
  try {
    return await desktopBridge.sendIpc<GatewayEndpointProbeResult>(
      IPC_CHANNELS.GATEWAY_PROBE_ENDPOINT,
      { url },
    );
  } catch {
    return { ok: false, url, errorCode: 'gateway.probe_failed' };
  }
}

export async function upsertGatewayProfile(
  request: ProfileUpsertRequest,
): Promise<{ ok: boolean; errorCode?: string }> {
  if (!desktopBridge.isElectron) {
    return { ok: false, errorCode: 'profile.host_unavailable' };
  }
  try {
    const result = await desktopBridge.sendIpc<{
      ok: boolean;
      profiles?: readonly ProfileDescriptor[];
      endpoints?: readonly GatewayEndpointDescriptor[];
      errorCode?: string;
    }>(IPC_CHANNELS.PROFILE_UPSERT, request);
    if (result.ok) {
      if (Array.isArray(result.profiles)) {
        profilesRegistryStore.set(result.profiles);
      }
      if (Array.isArray(result.endpoints)) {
        gatewayEndpointsRegistryStore.set(result.endpoints);
      }
      return { ok: true };
    }
    return { ok: false, errorCode: result.errorCode ?? 'profile.persist_failed' };
  } catch {
    return { ok: false, errorCode: 'profile.persist_failed' };
  }
}

async function reloadGatewayStoresAfterConnectionSwitch(): Promise<void> {
  const { reloadGatewayBoundStoresForProfileSwitch } = await import('../gateway/GatewayStores');
  await reloadGatewayBoundStoresForProfileSwitch();
  // The unified session store is a view of the freshly reloaded gateway cache;
  // leaving it untouched would keep the previous profile's rows visible under
  // the new home. The merge is owner-guarded, so only same-owner cache fields
  // ride along.
  const { mergeGatewaySessionsIntoBus } = await import('../session/SessionBus');
  mergeGatewaySessionsIntoBus();
}

let gatewaySwitchSequence = 0;

export async function switchGatewayEndpoint(
  url: string,
  port?: number,
): Promise<GatewaySwitchResult> {
  const operation = ++gatewaySwitchSequence;
  const previous = gatewayStatusStore.get();
  const targetUrl = url.trim();
  const resolvedPort = port ?? (() => {
    try {
      const parsed = new URL(targetUrl);
      return parsed.port ? Number(parsed.port) : 0;
    } catch {
      return 0;
    }
  })();

  if (!targetUrl.startsWith('ws://') && !targetUrl.startsWith('wss://')) {
    const invalidResult: GatewaySwitchResult = {
      ok: false,
      errorCode: 'gateway.invalid_endpoint',
      status: previous,
    };
    gatewaySwitchStateStore.set({
      status: 'error',
      errorCode: 'gateway.invalid_endpoint',
      target: targetUrl,
    });
    return invalidResult;
  }

  gatewaySwitchStateStore.set({ status: 'pending', target: targetUrl });

  if (!desktopBridge.isElectron) {
    gatewaySwitchStateStore.set({
      status: 'error',
      errorCode: 'gateway.host_unavailable',
      target: targetUrl,
    });
    return {
      ok: false,
      errorCode: 'gateway.host_unavailable',
      status: previous,
    };
  }

  try {
    const result = await desktopBridge.sendIpc<GatewaySwitchResult>(
      IPC_CHANNELS.GATEWAY_SWITCH_ENDPOINT,
      { url: targetUrl, port: resolvedPort },
    );
    if (operation !== gatewaySwitchSequence) {
      return {
        ok: false,
        errorCode: 'gateway.switch_superseded',
        status: gatewayStatusStore.get(),
      };
    }
    if (result?.ok) {
      const nextStatus = result.status ?? previous;
      gatewayStatusStore.set(nextStatus);
      await reloadGatewayStoresAfterConnectionSwitch();
      if (operation !== gatewaySwitchSequence) {
        return {
          ok: false,
          errorCode: 'gateway.switch_superseded',
          status: gatewayStatusStore.get(),
        };
      }
      gatewaySwitchStateStore.set({ status: 'success', target: targetUrl });
      return { ...result, status: nextStatus };
    }
    const rollbackStatus = result?.status ?? previous;
    gatewayStatusStore.set(rollbackStatus);
    gatewaySwitchStateStore.set({
      status: 'error',
      errorCode: result?.errorCode ?? 'gateway.switch_failed',
      target: targetUrl,
      rolledBack: result?.rolledBack ?? rollbackStatus.connected,
    });
    return {
      ok: false,
      errorCode: result?.errorCode ?? 'gateway.switch_failed',
      rolledBack: result?.rolledBack ?? rollbackStatus.connected,
      status: rollbackStatus,
    };
  } catch (err) {
    rendererLogger.error('[LayoutBus] Gateway endpoint switch failed:', err);
    if (operation !== gatewaySwitchSequence) {
      return {
        ok: false,
        errorCode: 'gateway.switch_superseded',
        status: gatewayStatusStore.get(),
      };
    }
    gatewayStatusStore.set(previous);
    gatewaySwitchStateStore.set({
      status: 'error',
      errorCode: 'gateway.switch_failed',
      target: targetUrl,
    });
    return {
      ok: false,
      errorCode: 'gateway.switch_failed',
      status: previous,
    };
  }
}

let profileSwitchSequence = 0;

export async function switchActiveProfile(profileId: string): Promise<ProfileSwitchResult> {
  const operation = ++profileSwitchSequence;
  const normalized = profileId.trim();
  const previous = gatewayStatusStore.get();
  const previousProfile = previous.profileName ?? 'default';
  const superseded = (): ProfileSwitchResult => ({
    ok: false,
    profileId: gatewayStatusStore.get().profileName ?? previousProfile,
    errorCode: 'profile.switch_superseded',
    status: gatewayStatusStore.get(),
  });

  if (!normalized) {
    profileSwitchStateStore.set({
      status: 'error',
      errorCode: 'profile.invalid',
      target: profileId,
    });
    return { ok: false, profileId: previousProfile, errorCode: 'profile.invalid', status: previous };
  }

  profileSwitchStateStore.set({ status: 'pending', target: normalized });
  if (!desktopBridge.isElectron) {
    profileSwitchStateStore.set({
      status: 'error',
      errorCode: 'profile.host_unavailable',
      target: normalized,
    });
    return { ok: false, profileId: previousProfile, errorCode: 'profile.host_unavailable', status: previous };
  }

  let result: ProfileSwitchResult | null;
  try {
    result = await desktopBridge.sendIpc<ProfileSwitchResult>(
      IPC_CHANNELS.PROFILE_SWITCH,
      { profileId: normalized },
    );
  } catch (error) {
    rendererLogger.error('[LayoutBus] Profile switch failed:', error);
    if (operation !== profileSwitchSequence) return superseded();
    gatewayStatusStore.set(previous);
    profileSwitchStateStore.set({
      status: 'error',
      errorCode: 'profile.switch_failed',
      target: normalized,
    });
    return { ok: false, profileId: previousProfile, errorCode: 'profile.switch_failed', status: previous };
  }

  if (operation !== profileSwitchSequence) return superseded();
  if (!result?.ok) {
    const rollbackStatus = result?.status ?? previous;
    gatewayStatusStore.set(rollbackStatus);
    profileSwitchStateStore.set({
      status: 'error',
      errorCode: result?.errorCode ?? 'profile.switch_failed',
      target: normalized,
      rolledBack: result?.rolledBack ?? rollbackStatus.connected,
    });
    return {
      ok: false,
      profileId: result?.profileId || previousProfile,
      rolledBack: result?.rolledBack ?? rollbackStatus.connected,
      errorCode: result?.errorCode ?? 'profile.switch_failed',
      status: rollbackStatus,
    };
  }
  if (result.profileId !== normalized) {
    profileSwitchStateStore.set({
      status: 'error',
      errorCode: 'profile.switch_mismatch',
      target: normalized,
    });
    return { ok: false, profileId: previousProfile, errorCode: 'profile.switch_mismatch', status: previous };
  }

  const nextStatus = result.status ?? { ...previous, profileName: result.profileId };
  setActiveProfileId(result.profileId);
  gatewayStatusStore.set(nextStatus);
  try {
    await reloadGatewayStoresAfterConnectionSwitch();
  } catch (error) {
    rendererLogger.error('[LayoutBus] Profile stores could not be re-homed:', error);
    if (operation !== profileSwitchSequence) return superseded();
    profileSwitchStateStore.set({
      status: 'error',
      errorCode: 'profile.rehome_failed',
      target: normalized,
    });
    return { ok: false, profileId: result.profileId, errorCode: 'profile.rehome_failed', status: nextStatus };
  }
  if (operation !== profileSwitchSequence) return superseded();
  profileSwitchStateStore.set({ status: 'success', target: normalized });
  return { ...result, status: nextStatus };
}

export async function refreshGatewayStatus(): Promise<void> {
  try {
    const status = await desktopBridge.sendIpc<GatewayStatusPayload>(
      IPC_CHANNELS.GATEWAY_GET_STATUS,
    );
    if (status && typeof status === 'object') {
      gatewayStatusStore.set(status);
    }
  } catch {
    gatewayStatusStore.set({
      connected: false,
      url: '',
      activePort: 0,
      mode: 'disconnected',
    });
  }
}

export const closedTabsHistoryStore = atom<readonly string[]>([]);

export function setSidebarOpen(open: boolean): void {
  sidebarOpenStore.set(open);
  writeBool(SIDEBAR_OPEN_KEY, open);
}

export function toggleSidebar(): void {
  setSidebarOpen(!sidebarOpenStore.get());
}

export function setSidebarWidth(width: number): void {
  const clamped = Math.min(Math.max(width, 210), 420);
  sidebarWidthStore.set(clamped);
  writeNum(SIDEBAR_WIDTH_KEY, clamped);
}

export function setRightRailOpen(open: boolean): void {
  if (open) {
    openRightPaneTab($workspaceLayout.get().rightPanelTab);
    return;
  }
  closeRightPane();
}

export function toggleRightRail(tab?: RightRailTab): void {
  if (!tab) {
    toggleRightPane();
    return;
  }
  const layout = $workspaceLayout.get();
  if (layout.isRightPaneOpen && layout.rightPanelTab === tab) {
    closeRightPane();
    return;
  }
  openRightPaneTab(tab);
}

export function toggleStatusbar(): void {
  const next = !statusbarVisibleStore.get();
  statusbarVisibleStore.set(next);
  writeBool(STATUSBAR_VISIBLE_KEY, next);
}

export function toggleStatusbarItemVisibility(id: string): void {
  const current = statusbarHiddenIdsStore.get();
  const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
  statusbarHiddenIdsStore.set(next);
  writeStringList(STATUSBAR_HIDDEN_IDS_KEY, next);
}

export function isStatusbarLayoutDefault(hidden: readonly string[]): boolean {
  const unique = new Set(hidden);
  return (
    unique.size === STATUSBAR_HIDDEN_BY_DEFAULT.length &&
    STATUSBAR_HIDDEN_BY_DEFAULT.every((id) => unique.has(id))
  );
}

export function resetStatusbarLayout(): void {
  const next = [...STATUSBAR_HIDDEN_BY_DEFAULT];
  statusbarHiddenIdsStore.set(next);
  writeStringList(STATUSBAR_HIDDEN_IDS_KEY, next);
}

export function toggleHudMode(): void {
  hudModeStore.set(!hudModeStore.get());
}

export function openFindBar(): void {
  findBarOpenStore.set(true);
}

export function closeFindBar(): void {
  findBarOpenStore.set(false);
  findBarQueryStore.set('');
}

export function setFindBarQuery(query: string): void {
  findBarQueryStore.set(query);
}
