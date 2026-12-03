/**
 * Contracts for session checkpoints and context compaction notices.
 */

export interface CheckpointRecord {
  readonly id: string;
  readonly turnIndex: number;
  readonly createdAt: number;
  readonly label?: string;
}

export interface CompactionNoticeState {
  readonly active: boolean;
  readonly tokensSummarized: number;
  readonly compactedAt?: number;
}

export interface GatewayLifecycleSnapshot {
  readonly checkpoints?: readonly CheckpointRecord[];
  readonly compaction?: CompactionNoticeState;
}

export function normalizeLifecycleSnapshot(
  snapshot: GatewayLifecycleSnapshot | null | undefined,
): {
  readonly checkpoints: readonly CheckpointRecord[];
  readonly compaction: CompactionNoticeState;
} {
  return {
    checkpoints: snapshot?.checkpoints ? [...snapshot.checkpoints] : [],
    compaction: snapshot?.compaction ?? { active: false, tokensSummarized: 0 },
  };
}
