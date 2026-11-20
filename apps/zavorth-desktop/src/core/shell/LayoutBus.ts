import { atom } from 'nanostores';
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
import type { RightRailTab } from '@/presentation/zones/workspace/DevPreviewPane';
import { desktopBridge } from '../bridge/DesktopBridge';
import { IPC_CHANNELS, type GatewayStatusPayload } from '../../../electron/bridge/IpcContracts.js';

const SIDEBAR_OPEN_KEY = 'zavorth.presentation.sidebar_open';
const SIDEBAR_WIDTH_KEY = 'zavorth.presentation.sidebar_width';
const RIGHT_RAIL_OPEN_KEY = 'zavorth.presentation.right_rail_open';
const RIGHT_RAIL_WIDTH_KEY = 'zavorth.presentation.right_rail_width';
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

export const rightRailOpenStore = atom<boolean>(readBool(RIGHT_RAIL_OPEN_KEY, true));
export const rightRailTabStore = atom<RightRailTab>('files');
export const rightRailWidthStore = atom<number>(readNum(RIGHT_RAIL_WIDTH_KEY, 480, 360, 920));
export const rightRailMaximizedStore = atom<boolean>(false);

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
  rightRailOpenStore.set(open);
  writeBool(RIGHT_RAIL_OPEN_KEY, open);
}

export function toggleRightRail(tab?: RightRailTab): void {
  if (tab) {
    const isOpen = rightRailOpenStore.get();
    const currentTab = rightRailTabStore.get();
    if (isOpen && currentTab === tab) {
      setRightRailOpen(false);
    } else {
      rightRailTabStore.set(tab);
      setRightRailOpen(true);
    }
    return;
  }
  setRightRailOpen(!rightRailOpenStore.get());
}

export function setRightRailWidth(width: number): void {
  const clamped = Math.min(Math.max(width, 360), 920);
  rightRailWidthStore.set(clamped);
  writeNum(RIGHT_RAIL_WIDTH_KEY, clamped);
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
