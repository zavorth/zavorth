import { z } from 'zod';

export type OperationalActionResult<TData = unknown> =
  | { readonly ok: true; readonly data: TData }
  | { readonly ok: false; readonly error: string };

export const systemTelemetryInputSchema = z.object({
  action: z.enum(['snapshot', 'resources', 'health']).default('snapshot'),
});
export type SystemTelemetryInput = z.infer<typeof systemTelemetryInputSchema>;

export interface HardwareResourceSnapshot {
  readonly capturedAt: string;
  readonly platform: string;
  readonly arch: string;
  readonly uptimeSeconds: number;
  readonly cpuCores: number;
  readonly loadAverage1m: number | null;
  readonly cpuUsagePercent: number | null;
  readonly memoryTotalBytes: number;
  readonly memoryFreeBytes: number;
  readonly memoryUsedPercent: number;
  readonly processRssBytes: number;
  readonly processHeapUsedBytes: number;
  readonly storageRootPath: string | null;
  readonly storageTotalBytes: number | null;
  readonly storageFreeBytes: number | null;
  readonly storageFreePercent: number | null;
}

export interface OperationalHealthSummary {
  readonly status: 'healthy' | 'degraded' | 'unavailable';
  readonly sidecarsCount: number;
  readonly channelsCount: number;
  readonly activeErrorsCount: number;
  readonly recentIssues: readonly string[];
}

export interface ISystemHealthPort {
  getHardwareSnapshot(): Promise<HardwareResourceSnapshot>;
  getOperationalSummary(): Promise<OperationalHealthSummary>;
}

export const providerLatencyInputSchema = z.object({
  action: z.enum(['list_known', 'cached', 'probe', 'probe_all']).default('probe_all'),
  providerId: z.string().trim().min(1).optional(),
  providerIds: z.array(z.string().trim().min(1)).max(32).optional(),
  timeoutMs: z.number().int().min(500).max(30000).optional(),
});
export type ProviderLatencyInput = z.infer<typeof providerLatencyInputSchema>;

export type LatencyHealthStatus = 'optimal' | 'moderate' | 'slow' | 'offline';

export interface ProviderLatencySnapshot {
  readonly providerId: string;
  readonly providerName: string;
  readonly endpointUrl: string;
  readonly latencyMs: number;
  readonly estimatedTtftMs: number;
  readonly status: LatencyHealthStatus;
  readonly httpStatus?: number;
  readonly lastProbedAt: string;
  readonly error?: string;
}

export interface KnownProviderEndpoint {
  readonly providerId: string;
  readonly name: string;
  readonly url: string;
}

export interface IProviderLatencyPort {
  listKnownProviders(): readonly KnownProviderEndpoint[];
  getCachedMetrics(): readonly ProviderLatencySnapshot[];
  probeProvider(providerId: string, timeoutMs?: number): Promise<ProviderLatencySnapshot>;
  probeAllProviders(providerIds?: readonly string[], timeoutMs?: number): Promise<readonly ProviderLatencySnapshot[]>;
}

export const systemBackupInputSchema = z.object({
  action: z.enum(['list', 'create', 'restore', 'delete', 'stats']).default('list'),
  scope: z.enum(['workspace', 'database', 'all']).default('all'),
  name: z.string().trim().min(1).max(120).optional(),
  sourcePath: z.string().trim().min(1).optional(),
  targetPath: z.string().trim().min(1).optional(),
  backupId: z.string().trim().min(1).optional(),
  backupType: z.enum(['full', 'incremental', 'config']).default('config'),
});
export type SystemBackupInput = z.infer<typeof systemBackupInputSchema>;

export interface UnifiedBackupRecord {
  readonly id: string;
  readonly scope: 'workspace' | 'database';
  readonly name: string;
  readonly createdAt: string;
  readonly sizeBytes: number;
  readonly type: string;
  readonly status: string;
  readonly details?: string;
}

export interface BackupStatsSnapshot {
  readonly workspaceBackupCount: number;
  readonly databaseBackupCount: number;
  readonly totalSizeBytes: number;
}

export interface IBackupPort {
  listBackups(scope: 'workspace' | 'database' | 'all'): Promise<readonly UnifiedBackupRecord[]>;
  createBackup(params: {
    readonly scope: 'workspace' | 'database' | 'all';
    readonly name?: string;
    readonly sourcePath?: string;
    readonly backupType: 'full' | 'incremental' | 'config';
  }): Promise<OperationalActionResult<readonly UnifiedBackupRecord[]>>;
  restoreBackup(params: {
    readonly scope: 'workspace' | 'database';
    readonly backupId: string;
    readonly targetPath?: string;
  }): Promise<OperationalActionResult<{ readonly backupId: string; readonly restoredAt: string; readonly summary: string }>>;
  deleteBackup(params: {
    readonly scope: 'workspace' | 'database';
    readonly backupId: string;
  }): Promise<OperationalActionResult<{ readonly deletedId: string }>>;
  getStats(): Promise<BackupStatsSnapshot>;
}

export const memoryLifecycleInputSchema = z.object({
  action: z.enum(['dream_sweep', 'dream_phase_status', 'import_user_model']).default('dream_phase_status'),
  phase: z.enum(['light', 'deep', 'rem']).default('rem'),
  userId: z.string().trim().min(1).max(120).optional(),
});
export type MemoryLifecycleInput = z.infer<typeof memoryLifecycleInputSchema>;

export interface DreamCandidateSummary {
  readonly key: string;
  readonly occurrences: number;
  readonly distinctSessions: number;
  readonly score: number;
  readonly promotable: boolean;
}

export interface DreamSweepSummary {
  readonly sweptAt: string;
  readonly windowDays: number;
  readonly examined: number;
  readonly promotions: readonly string[];
  readonly blockedByOrigin: readonly string[];
  readonly consolidationMode: string;
  readonly candidates: readonly DreamCandidateSummary[];
}

export interface DreamPhaseStatusSummary {
  readonly phase: 'light' | 'deep' | 'rem';
  readonly executedAt: string;
  readonly eligible: boolean;
  readonly reason: string;
  readonly details: Readonly<Record<string, unknown>>;
}

export interface UserModelImportSummary {
  readonly migrated: boolean;
  readonly factsCount: number;
  readonly reason?: string;
}

export interface IMemoryLifecyclePort {
  runDreamSweep(): Promise<DreamSweepSummary>;
  getDreamPhaseStatus(phase: 'light' | 'deep' | 'rem'): Promise<DreamPhaseStatusSummary>;
  importUserModel(userId?: string): Promise<UserModelImportSummary>;
}

export const systemAuditInputSchema = z.object({
  action: z.enum(['recent_changes', 'recent_logs']).default('recent_changes'),
  limit: z.number().int().min(1).max(200).default(30),
  level: z.enum(['all', 'info', 'warn', 'error', 'security']).default('all'),
  category: z.string().trim().min(1).optional(),
  query: z.string().trim().min(1).max(160).optional(),
});
export type SystemAuditInput = z.infer<typeof systemAuditInputSchema>;

export interface SystemAuditChangeEntry {
  readonly id: string;
  readonly timestamp: string;
  readonly source: 'approval' | 'lifecycle' | 'config' | 'security';
  readonly category: string;
  readonly summary: string;
  readonly actor?: string;
  readonly paths?: readonly string[];
}

export interface SystemLogRecord {
  readonly id?: number;
  readonly timestamp?: string;
  readonly level: 'info' | 'warn' | 'error' | 'security';
  readonly category: string;
  readonly message: string;
}

export interface ISystemAuditPort {
  recordConfigChange(entry: Omit<SystemAuditChangeEntry, 'id' | 'timestamp'>): Promise<void>;
  listRecentChanges(params: {
    readonly limit: number;
    readonly category?: string;
    readonly query?: string;
  }): Promise<readonly SystemAuditChangeEntry[]>;
}

export interface ILogReaderPort {
  getRecentLogs(params: {
    readonly limit: number;
    readonly level: 'all' | 'info' | 'warn' | 'error' | 'security';
    readonly category?: string;
    readonly query?: string;
  }): Promise<readonly SystemLogRecord[]>;
}
