/**
 * Differential blockmap update planner & background pre-staging guard for
 * Zavorth Desktop Electron updates (64 KiB block-range diffing, side-by-side
 * stable/canary channels, and active-work auto-restart protection).
 */

export const DIFFERENTIAL_BLOCK_SIZE_BYTES = 65_536;

export type UpdateReleaseChannel = 'stable' | 'canary';

export type BackgroundUpdateStage =
  | 'idle'
  | 'checking'
  | 'available'
  | 'staging'
  | 'ready-to-restart'
  | 'error';

export interface BlockMapEntry {
  readonly index: number;
  readonly offset: number;
  readonly size: number;
  readonly sha256: string;
}

export interface DifferentialByteRange {
  readonly start: number;
  readonly end: number;
  readonly size: number;
}

export interface DifferentialUpdatePlan {
  readonly totalBytes: number;
  readonly downloadBytes: number;
  readonly reusedBytes: number;
  readonly savingsRatio: number;
  readonly ranges: readonly DifferentialByteRange[];
}

/**
 * Computes minimal coalesced HTTP byte ranges to download when upgrading from
 * a local blockmap to a remote release blockmap.
 */
export function planDifferentialUpdate(
  localBlocks: readonly BlockMapEntry[],
  remoteBlocks: readonly BlockMapEntry[],
): DifferentialUpdatePlan {
  const localHashes = new Set(localBlocks.map((b) => b.sha256));
  const missing: BlockMapEntry[] = [];
  let totalBytes = 0;
  let reusedBytes = 0;

  for (const block of remoteBlocks) {
    totalBytes += block.size;
    if (localHashes.has(block.sha256)) {
      reusedBytes += block.size;
    } else {
      missing.push(block);
    }
  }

  missing.sort((a, b) => a.offset - b.offset);

  const ranges: DifferentialByteRange[] = [];
  for (const block of missing) {
    const start = block.offset;
    const end = block.offset + block.size - 1;
    const prev = ranges[ranges.length - 1];
    if (prev && prev.end + 1 === start) {
      ranges[ranges.length - 1] = {
        start: prev.start,
        end,
        size: prev.size + block.size,
      };
    } else {
      ranges.push({ start, end, size: block.size });
    }
  }

  const downloadBytes = Math.max(0, totalBytes - reusedBytes);
  const savingsRatio = totalBytes > 0 ? Number((reusedBytes / totalBytes).toFixed(4)) : 0;

  return {
    totalBytes,
    downloadBytes,
    reusedBytes,
    savingsRatio,
    ranges,
  };
}

/**
 * Blocks automatic idle update restarts while active turns or background
 * subagents are running so delegated tasks are never killed mid-flight.
 */
export function canAutoRestartForUpdate(input: {
  readonly stage: BackgroundUpdateStage;
  readonly activeTurnCount: number;
  readonly activeSubagentCount: number;
}): { readonly allowed: boolean; readonly reason: string } {
  if (input.stage !== 'ready-to-restart') {
    return { allowed: false, reason: 'update_not_staged' };
  }
  if (input.activeTurnCount > 0) {
    return { allowed: false, reason: 'active_turn_in_progress' };
  }
  if (input.activeSubagentCount > 0) {
    return { allowed: false, reason: 'background_subagent_active' };
  }
  return { allowed: true, reason: 'safe_to_restart' };
}
