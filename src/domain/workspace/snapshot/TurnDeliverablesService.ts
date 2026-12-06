import {
  ShadowCheckpointStoreService,
  type CheckpointRollbackResult,
  type FileDiffSummary,
} from './ShadowCheckpointStoreService.js';

export interface TurnDeliverableRecord {
  readonly turnId: string;
  readonly checkpointId: string;
  readonly description: string;
  readonly createdAtMs: number;
  readonly trackedFiles: readonly string[];
  readonly diffs: readonly FileDiffSummary[];
}

/**
 * Captures pre-turn shadow checkpoints, computes per-turn file deliverables
 * and diffs, supports deterministic turn rollback, and prunes retained turns.
 */
export class TurnDeliverablesService {
  private readonly checkpointStore: ShadowCheckpointStoreService;
  private readonly records = new Map<string, TurnDeliverableRecord>();
  private readonly insertionOrder: string[] = [];

  constructor(checkpointStore: ShadowCheckpointStoreService) {
    this.checkpointStore = checkpointStore;
  }

  public beginTurn(
    turnId: string,
    candidateFiles: readonly string[],
    description = 'Turn pre-mutation checkpoint',
  ): string {
    const manifest = this.checkpointStore.createCheckpoint(candidateFiles, `${turnId}: ${description}`);
    const record: TurnDeliverableRecord = {
      turnId,
      checkpointId: manifest.checkpointId,
      description,
      createdAtMs: manifest.createdAt,
      trackedFiles: [...candidateFiles],
      diffs: [],
    };
    this.records.set(turnId, record);
    this.insertionOrder.push(turnId);
    return manifest.checkpointId;
  }

  public finalizeTurn(turnId: string): TurnDeliverableRecord {
    const existing = this.records.get(turnId);
    if (!existing) {
      throw new Error(`Unknown turnId "${turnId}" in TurnDeliverablesService.`);
    }
    const diffs = this.checkpointStore.getDiff(existing.checkpointId);
    const updated: TurnDeliverableRecord = {
      ...existing,
      diffs: diffs.filter((d) => d.status !== 'identical'),
    };
    this.records.set(turnId, updated);
    return updated;
  }

  public rollbackTurn(turnId: string): CheckpointRollbackResult {
    const existing = this.records.get(turnId);
    if (!existing) {
      throw new Error(`Cannot rollback unknown turnId "${turnId}".`);
    }
    return this.checkpointStore.rollbackCheckpoint(existing.checkpointId);
  }

  public listDeliverables(): readonly TurnDeliverableRecord[] {
    return this.insertionOrder
      .map((id) => this.records.get(id))
      .filter((r): r is TurnDeliverableRecord => r !== undefined);
  }

  public pruneOldTurns(maxRetained: number): readonly string[] {
    const removed: string[] = [];
    const safeMax = Math.max(0, maxRetained);
    while (this.insertionOrder.length > safeMax) {
      const oldestId = this.insertionOrder.shift();
      if (!oldestId) break;
      this.records.delete(oldestId);
      removed.push(oldestId);
    }
    return removed;
  }
}
