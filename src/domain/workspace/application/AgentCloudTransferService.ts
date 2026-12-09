import { createHash, randomUUID } from 'node:crypto';

/** Default 8 MiB chunk size for resumable local-to-cloud archive transfers. */
export const CLOUD_TRANSFER_CHUNK_BYTES = 8 * 1024 * 1024;

export interface AgentTransferRoutineRecord {
  readonly id: string;
  readonly name: string;
  readonly cron: string;
  readonly enabled: boolean;
}

export interface AgentTransferChannelRecord {
  readonly id: string;
  readonly kind: string;
  readonly enabled: boolean;
}

export interface AgentHomeSnapshot {
  readonly agentId: string;
  readonly hostIdentity: {
    readonly provider: string;
    readonly workspacePath: string;
    readonly dashboardLogin?: string;
  };
  readonly routines: readonly AgentTransferRoutineRecord[];
  readonly channels: readonly AgentTransferChannelRecord[];
  readonly memoryEntries: readonly string[];
  readonly skills: readonly string[];
}

export interface TransferArchiveChunk {
  readonly transferId: string;
  readonly index: number;
  readonly totalChunks: number;
  readonly offset: number;
  readonly sha256: string;
  readonly payload: Buffer;
}

export interface CloudTransferRestoreOptions {
  /** Preserves the destination cloud host's login, provider, and workspace paths. */
  readonly keepHost: boolean;
  /** Disables external messaging bots on arrival to prevent local/cloud split-brain. */
  readonly disableMessagingBots: boolean;
  /** Ensures scheduled routines arrive paused until explicitly resumed by the operator. */
  readonly pauseRoutines: boolean;
}

export interface CloudTransferUndoPoint {
  readonly undoPointId: string;
  readonly createdAt: number;
  readonly previousTargetState: AgentHomeSnapshot;
}

export interface CloudTransferApplyResult {
  readonly ok: boolean;
  readonly undoPoint: CloudTransferUndoPoint;
  readonly restoredState: AgentHomeSnapshot;
}

/**
 * Splits a serialized agent snapshot into deterministic checksummed chunks
 * (default 8 MiB) while pausing sender-side routines so older cloud targets
 * never double-fire schedules.
 */
export function buildResumableTransferChunks(
  source: AgentHomeSnapshot,
  options?: {
    readonly transferId?: string;
    readonly chunkBytes?: number;
    readonly pauseRoutinesOnSend?: boolean;
  },
): {
  readonly transferId: string;
  readonly totalBytes: number;
  readonly chunks: readonly TransferArchiveChunk[];
} {
  const transferId = options?.transferId ?? `xfer_${randomUUID()}`;
  const chunkBytes = Math.max(256, options?.chunkBytes ?? CLOUD_TRANSFER_CHUNK_BYTES);
  const prepared: AgentHomeSnapshot =
    options?.pauseRoutinesOnSend !== false
      ? {
          ...source,
          routines: source.routines.map((r) => ({ ...r, enabled: false })),
        }
      : source;

  const raw = Buffer.from(JSON.stringify(prepared), 'utf8');
  const totalChunks = Math.max(1, Math.ceil(raw.length / chunkBytes));
  const chunks: TransferArchiveChunk[] = [];

  for (let i = 0; i < totalChunks; i += 1) {
    const offset = i * chunkBytes;
    const payload = raw.subarray(offset, Math.min(raw.length, offset + chunkBytes));
    const sha256 = createHash('sha256').update(payload).digest('hex');
    chunks.push({
      transferId,
      index: i,
      totalChunks,
      offset,
      sha256,
      payload,
    });
  }

  return { transferId, totalBytes: raw.length, chunks };
}

/**
 * Reassembles checksummed transfer chunks, verifying every SHA-256 digest and
 * contiguous offset before decoding the snapshot.
 */
export function reassembleTransferChunks(chunks: readonly TransferArchiveChunk[]): AgentHomeSnapshot {
  if (chunks.length === 0) {
    throw new Error('Cannot reassemble empty transfer chunk list.');
  }
  const sorted = [...chunks].sort((a, b) => a.index - b.index);
  const expectedTotal = sorted[0]!.totalChunks;
  if (sorted.length !== expectedTotal) {
    throw new Error(`Incomplete transfer: expected ${expectedTotal} chunks, received ${sorted.length}.`);
  }

  let expectedOffset = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    const chunk = sorted[i]!;
    if (chunk.index !== i || chunk.offset !== expectedOffset) {
      throw new Error(`Chunk offset gap detected at index ${i}.`);
    }
    const actualHash = createHash('sha256').update(chunk.payload).digest('hex');
    if (actualHash !== chunk.sha256) {
      throw new Error(`Checksum mismatch on transfer chunk ${i}.`);
    }
    expectedOffset += chunk.payload.length;
  }

  const combined = Buffer.concat(sorted.map((c) => c.payload));
  return JSON.parse(combined.toString('utf8')) as AgentHomeSnapshot;
}

export class AgentCloudTransferService {
  private readonly undoPoints = new Map<string, CloudTransferUndoPoint>();

  /**
   * Applies an incoming snapshot onto a destination cloud/local host:
   * 1. Snapshots the target into an automatic Undo Point before mutating anything.
   * 2. Preserves destination host identity (`keepHost`), disables messaging bots
   *    (`disableMessagingBots`), and pauses routines (`pauseRoutines`).
   */
  public applyTransferWithUndo(
    currentTarget: AgentHomeSnapshot,
    incomingChunks: readonly TransferArchiveChunk[],
    options: CloudTransferRestoreOptions = {
      keepHost: true,
      disableMessagingBots: true,
      pauseRoutines: true,
    },
    now = Date.now(),
  ): CloudTransferApplyResult {
    const decoded = reassembleTransferChunks(incomingChunks);
    const undoPoint: CloudTransferUndoPoint = {
      undoPointId: `undo_${randomUUID()}`,
      createdAt: now,
      previousTargetState: currentTarget,
    };
    this.undoPoints.set(undoPoint.undoPointId, undoPoint);

    const restoredState: AgentHomeSnapshot = {
      agentId: decoded.agentId,
      hostIdentity: options.keepHost ? currentTarget.hostIdentity : decoded.hostIdentity,
      routines: options.pauseRoutines
        ? decoded.routines.map((r) => ({ ...r, enabled: false }))
        : decoded.routines,
      channels: options.disableMessagingBots
        ? decoded.channels.map((c) => ({ ...c, enabled: false }))
        : decoded.channels,
      memoryEntries: [...decoded.memoryEntries],
      skills: [...decoded.skills],
    };

    return { ok: true, undoPoint, restoredState };
  }

  public rollbackToUndoPoint(undoPointId: string): AgentHomeSnapshot | null {
    const point = this.undoPoints.get(undoPointId);
    if (!point) return null;
    this.undoPoints.delete(undoPointId);
    return point.previousTargetState;
  }
}
