import os from 'node:os';

export interface RuntimeResourceProfile {
  readonly tier: 'low-ram' | 'standard' | 'high-memory';
  readonly totalMemoryGb: number;
  readonly lazyChromium: boolean;
  readonly maxConcurrentSubagents: number;
  readonly streamFlushIntervalMs: number;
}

const BYTES_PER_GIB = 1024 ** 3;

/**
 * Resolves a hardware-aware runtime profile. Machines with <= 8 GiB RAM
 * automatically defer Chromium startup, bound subagent fan-out, and relax
 * streaming disk flush cadence.
 */
export function resolveRuntimeResourceProfile(totalMemoryBytes = os.totalmem()): RuntimeResourceProfile {
  const totalMemoryGb = Math.round((totalMemoryBytes / BYTES_PER_GIB) * 10) / 10;
  if (totalMemoryGb <= 8) {
    return {
      tier: 'low-ram',
      totalMemoryGb,
      lazyChromium: true,
      maxConcurrentSubagents: 2,
      streamFlushIntervalMs: 1_500,
    };
  }
  if (totalMemoryGb >= 32) {
    return {
      tier: 'high-memory',
      totalMemoryGb,
      lazyChromium: false,
      maxConcurrentSubagents: 8,
      streamFlushIntervalMs: 750,
    };
  }
  return {
    tier: 'standard',
    totalMemoryGb,
    lazyChromium: true,
    maxConcurrentSubagents: 4,
    streamFlushIntervalMs: 1_000,
  };
}

export type TurnSlotState = 'active' | 'awaiting-approval';

export interface ActiveTurnSlot {
  readonly sessionId: string;
  readonly state: TurnSlotState;
  readonly steeringQueue: readonly string[];
}

/**
 * Coordinates bounded concurrent agent execution slots without starving other
 * sessions while a turn is paused awaiting human approval, and accepts live
 * user steering messages even while an approval card is open.
 */
export class NonBlockingTurnSlotCoordinator {
  private readonly maxActiveSlots: number;
  private readonly activeSlots = new Map<string, string[]>();
  private readonly pausedApprovalSlots = new Map<string, string[]>();

  constructor(maxActiveSlots = 4) {
    this.maxActiveSlots = Math.max(1, maxActiveSlots);
  }

  public acquireSlot(sessionId: string): boolean {
    if (this.activeSlots.has(sessionId)) return true;
    if (this.activeSlots.size >= this.maxActiveSlots) return false;
    this.activeSlots.set(sessionId, []);
    return true;
  }

  public releaseWhileAwaitingApproval(sessionId: string): boolean {
    const queue = this.activeSlots.get(sessionId);
    if (!queue) return false;
    this.activeSlots.delete(sessionId);
    this.pausedApprovalSlots.set(sessionId, queue);
    return true;
  }

  public queueSteeringMessage(sessionId: string, message: string): boolean {
    const trimmed = message.trim();
    if (!trimmed) return false;
    const target = this.activeSlots.get(sessionId) ?? this.pausedApprovalSlots.get(sessionId);
    if (!target) return false;
    target.push(trimmed);
    return true;
  }

  public reacquireAfterApproval(sessionId: string): {
    readonly acquired: boolean;
    readonly steeringMessages: readonly string[];
  } {
    const pausedQueue = this.pausedApprovalSlots.get(sessionId);
    if (!pausedQueue) {
      return { acquired: false, steeringMessages: [] };
    }
    if (this.activeSlots.size >= this.maxActiveSlots) {
      return { acquired: false, steeringMessages: [] };
    }
    this.pausedApprovalSlots.delete(sessionId);
    this.activeSlots.set(sessionId, []);
    return { acquired: true, steeringMessages: [...pausedQueue] };
  }

  public releaseSlot(sessionId: string): void {
    this.activeSlots.delete(sessionId);
    this.pausedApprovalSlots.delete(sessionId);
  }

  public getActiveCount(): number {
    return this.activeSlots.size;
  }

  public getPausedApprovalCount(): number {
    return this.pausedApprovalSlots.size;
  }
}
