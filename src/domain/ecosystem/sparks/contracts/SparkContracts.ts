export type SparkIsolationMode = 'direct' | 'docker' | 'temp-worktree' | 'wsl' | 'desktop';

export type SparkNetworkMode = 'none' | 'bridge' | 'host' | 'vnc';

export interface SparkNetworkConfig {
  readonly mode: SparkNetworkMode;
  readonly networkName?: string;
  readonly vncHostPort?: number;
}

export interface SparkRoutine {
  readonly id: string;
  readonly name: string;
  readonly cronExpression: string;
  readonly taskPrompt: string;
  readonly targetChannel?: string | null;
  readonly enabled: boolean;
  readonly lastRunAt?: string | null;
}

export interface SparkDefinition {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly avatar: string;
  readonly systemPrompt: string; // The active SOUL prompt
  readonly modelPreference?: string | null;
  readonly allowedTools?: readonly string[];
  readonly allowedDomains?: readonly string[];
  readonly isolationMode: SparkIsolationMode;
  readonly networkConfig?: SparkNetworkConfig;
  readonly swarmEnabled: boolean;
  readonly pricePerTaskSatoshis: number;
  readonly maxConcurrency: number;
  readonly scheduleRoutines: readonly SparkRoutine[];
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateSparkInput {
  readonly id?: string;
  readonly name: string;
  readonly role: string;
  readonly avatar?: string;
  readonly systemPrompt?: string;
  readonly modelPreference?: string | null;
  readonly allowedTools?: readonly string[];
  readonly allowedDomains?: readonly string[];
  readonly isolationMode?: SparkIsolationMode;
  readonly networkConfig?: SparkNetworkConfig;
  readonly swarmEnabled?: boolean;
  readonly pricePerTaskSatoshis?: number;
  readonly maxConcurrency?: number;
  readonly scheduleRoutines?: readonly SparkRoutine[];
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface UpdateSparkInput {
  readonly name?: string;
  readonly role?: string;
  readonly avatar?: string;
  readonly systemPrompt?: string;
  readonly modelPreference?: string | null;
  readonly allowedTools?: readonly string[];
  readonly allowedDomains?: readonly string[];
  readonly isolationMode?: SparkIsolationMode;
  readonly networkConfig?: SparkNetworkConfig;
  readonly swarmEnabled?: boolean;
  readonly pricePerTaskSatoshis?: number;
  readonly maxConcurrency?: number;
  readonly scheduleRoutines?: readonly SparkRoutine[];
  readonly metadata?: Readonly<Record<string, unknown>>;
}
