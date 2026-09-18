/**
 * Public contracts for the persistent Mnemos Memory Trust Ledger.
 * Phase 19 (F19.2) — Usage-based trust learning, grounding reinforcement, and query diversity.
 */

export type MemoryFeedbackType =
  | 'recall'
  | 'grounded_helpful'
  | 'unhelpful'
  | 'refuted';

export type MemoryTrustEntry = {
  readonly memoryKey: string;
  readonly recallCount: number;
  readonly helpfulCount: number;
  readonly unhelpfulCount: number;
  readonly trustScore: number; // Clamped [0, 1], neutral default: 0.50
  readonly queryHashes: readonly string[];
  readonly lastRecalledAt: string | null;
  readonly lastFeedbackAt: string | null;
  readonly updatedAt: string;
};

export type MemoryFeedbackSignal = {
  readonly memoryKey: string;
  readonly type: MemoryFeedbackType;
  readonly queryHash?: string;
  readonly timestamp?: string;
};

export interface IMemoryTrustLedger {
  getTrust(memoryKey: string): Promise<MemoryTrustEntry>;
  recordRecall(memoryKey: string, queryHash?: string): Promise<MemoryTrustEntry>;
  recordGrounded(memoryKey: string): Promise<MemoryTrustEntry>;
  recordUnhelpful(memoryKey: string): Promise<MemoryTrustEntry>;
  recordRefuted?(memoryKey: string, penalty?: number): Promise<MemoryTrustEntry>;
  listAll(): Promise<readonly MemoryTrustEntry[]>;
  flush?(): Promise<void>;
  purge?(memoryKey: string): Promise<boolean>;
  beginBatch?(): void;
  endBatch?(): Promise<void>;
}