export type SpendSource = 'owner_key' | 'byok';

export interface SpendRecord {
  readonly id: string;
  readonly actorId: string;
  readonly amountUsd: number;
  readonly provider: string;
  readonly model: string;
  readonly source: SpendSource;
  readonly timestamp: string;
}

export interface SpendSummary {
  readonly actorId: string;
  readonly totalOwnerUsd: number;
  readonly totalByokUsd: number;
  readonly todayUsd: number;
}
