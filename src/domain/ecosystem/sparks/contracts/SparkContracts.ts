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

/**
 * Optional organization metadata for a Spark.
 * All fields optional — Sparks work without Org, Org adds governance.
 */
export interface SparkOrganizationMeta {
  readonly orgId?: string;
  readonly roleId?: string;
  readonly reportsTo?: string; // Spark ID this Spark reports to
  readonly budgetPerDay?: number; // satoshis per day
  readonly approvalChainId?: string; // references ApprovalChain.id
  readonly approvalChain?: readonly {
    readonly sparkId: string;
    readonly roleId?: string;
    readonly required: boolean;
  }[]; // inline chain (overrides chainId)
}

/**
 * Extended SparkDefinition with optional organization metadata.
 * All Org fields optional — Sparks work without Org.
 */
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
  readonly organization?: SparkOrganizationMeta;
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
  readonly organization?: SparkOrganizationMeta;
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
  /** Set to `null` to remove organization metadata. */
  readonly organization?: SparkOrganizationMeta | null;
}
