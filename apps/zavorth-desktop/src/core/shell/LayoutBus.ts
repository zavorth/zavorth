import { atom } from 'nanostores';
import type { RightRailTab } from '@/presentation/zones/workspace/DevPreviewPane';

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

function readStringList(key: string): readonly string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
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
export const statusbarHiddenIdsStore = atom<readonly string[]>(readStringList(STATUSBAR_HIDDEN_IDS_KEY));

export const hudModeStore = atom<boolean>(false);
export const commandPaletteOpenStore = atom<boolean>(false);

export const findBarOpenStore = atom<boolean>(false);
export const findBarQueryStore = atom<string>('');
export const findBarMatchStore = atom<{ readonly ordinal: number; readonly count: number }>({
  ordinal: 0,
  count: 0,
});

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

export function toggleHudMode(): void {
  hudModeStore.set(!hudModeStore.get());
}

export function openFindBar(): void {
  findBarOpenStore.set(true);
}

export function closeFindBar(): void {
  findBarOpenStore.set(false);
  findBarQueryStore.set('');
  findBarMatchStore.set({ ordinal: 0, count: 0 });
}

export function setFindBarQuery(query: string): void {
  findBarQueryStore.set(query);
}

export function stepFindMatch(direction: 'next' | 'previous'): void {
  const { ordinal, count } = findBarMatchStore.get();
  if (count <= 0) return;
  const nextOrdinal =
    direction === 'next'
      ? ordinal >= count
        ? 1
        : ordinal + 1
      : ordinal <= 1
        ? count
        : ordinal - 1;
  findBarMatchStore.set({ ordinal: nextOrdinal, count });
}
