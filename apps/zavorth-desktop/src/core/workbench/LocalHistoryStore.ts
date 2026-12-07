import { atom } from 'nanostores';

export interface LocalFileSnapshot {
  readonly id: string;
  readonly filePath: string;
  readonly content: string;
  readonly savedAt: number;
  readonly label: string;
}

export const localHistoryByPathStore = atom<Readonly<Record<string, readonly LocalFileSnapshot[]>>>({});

const MAX_SNAPSHOTS_PER_FILE = 25;

export function recordLocalFileSnapshot(
  filePath: string,
  content: string,
  label = 'Saved',
): LocalFileSnapshot {
  const currentMap = localHistoryByPathStore.get();
  const existing = currentMap[filePath] ?? [];
  if (existing[0]?.content === content) {
    return existing[0];
  }
  const snap: LocalFileSnapshot = {
    id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    filePath,
    content,
    savedAt: Date.now(),
    label,
  };
  localHistoryByPathStore.set({
    ...currentMap,
    [filePath]: [snap, ...existing].slice(0, MAX_SNAPSHOTS_PER_FILE),
  });
  return snap;
}

export function getLocalFileSnapshots(filePath: string): readonly LocalFileSnapshot[] {
  return localHistoryByPathStore.get()[filePath] ?? [];
}
