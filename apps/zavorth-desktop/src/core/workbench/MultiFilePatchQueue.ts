import { atom } from 'nanostores';

export interface StagedFilePatch {
  readonly id: string;
  readonly batchId: string;
  readonly filePath: string;
  readonly originalContent: string;
  readonly proposedContent: string;
  readonly description: string;
  readonly source: 'ctrl-k' | 'chat' | 'subagent';
  readonly createdAt: number;
}

export interface AppliedPatchBatch {
  readonly batchId: string;
  readonly description: string;
  readonly appliedAt: number;
  readonly rollbackEntries: readonly {
    readonly filePath: string;
    readonly previousContent: string;
  }[];
}

export const multiFilePatchQueueStore = atom<readonly StagedFilePatch[]>([]);
export const appliedPatchBatchesStore = atom<readonly AppliedPatchBatch[]>([]);

export function stageMultiFilePatches(
  patches: readonly Omit<StagedFilePatch, 'id' | 'createdAt'>[],
): void {
  if (patches.length === 0) return;
  const now = Date.now();
  const current = multiFilePatchQueueStore.get();
  const nextMap = new Map<string, StagedFilePatch>();
  for (const item of current) {
    nextMap.set(item.filePath, item);
  }
  for (const patch of patches) {
    nextMap.set(patch.filePath, {
      ...patch,
      id: `patch-${now}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: now,
    });
  }
  multiFilePatchQueueStore.set([...nextMap.values()]);
}

export function rejectStagedPatch(filePath: string): void {
  multiFilePatchQueueStore.set(
    multiFilePatchQueueStore.get().filter((item) => item.filePath !== filePath),
  );
}

export function rejectAllStagedPatches(): void {
  multiFilePatchQueueStore.set([]);
}

export function acceptStagedPatch(
  filePath: string,
  applyContent: (targetPath: string, nextContent: string) => void,
): boolean {
  const target = multiFilePatchQueueStore.get().find((item) => item.filePath === filePath);
  if (!target) return false;
  applyContent(target.filePath, target.proposedContent);
  appliedPatchBatchesStore.set([
    {
      batchId: target.batchId,
      description: target.description,
      appliedAt: Date.now(),
      rollbackEntries: [
        {
          filePath: target.filePath,
          previousContent: target.originalContent,
        },
      ],
    },
    ...appliedPatchBatchesStore.get().slice(0, 14),
  ]);
  rejectStagedPatch(filePath);
  return true;
}

export function acceptAllStagedPatches(
  applyContent: (targetPath: string, nextContent: string) => void,
): number {
  const queue = multiFilePatchQueueStore.get();
  if (queue.length === 0) return 0;
  const rollbackEntries: { readonly filePath: string; readonly previousContent: string }[] = [];
  for (const item of queue) {
    applyContent(item.filePath, item.proposedContent);
    rollbackEntries.push({
      filePath: item.filePath,
      previousContent: item.originalContent,
    });
  }
  appliedPatchBatchesStore.set([
    {
      batchId: queue[0]?.batchId || `batch-${Date.now()}`,
      description: `${queue.length} file(s): ${queue[0]?.description || 'Agent Multi-File Edit'}`,
      appliedAt: Date.now(),
      rollbackEntries,
    },
    ...appliedPatchBatchesStore.get().slice(0, 14),
  ]);
  multiFilePatchQueueStore.set([]);
  return queue.length;
}

export function rollbackLastAppliedBatch(
  applyContent: (targetPath: string, nextContent: string) => void,
): AppliedPatchBatch | null {
  const batches = appliedPatchBatchesStore.get();
  const latest = batches[0];
  if (!latest) return null;
  for (const entry of latest.rollbackEntries) {
    applyContent(entry.filePath, entry.previousContent);
  }
  appliedPatchBatchesStore.set(batches.slice(1));
  return latest;
}
