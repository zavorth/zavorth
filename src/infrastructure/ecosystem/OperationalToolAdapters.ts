import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  BackupStatsSnapshot,
  DreamPhaseStatusSummary,
  DreamSweepSummary,
  HardwareResourceSnapshot,
  IBackupPort,
  ILogReaderPort,
  IMemoryLifecyclePort,
  IProviderLatencyPort,
  ISystemAuditPort,
  ISystemHealthPort,
  KnownProviderEndpoint,
  OperationalActionResult,
  OperationalHealthSummary,
  ProviderLatencySnapshot,
  SystemAuditChangeEntry,
  SystemLogRecord,
  UnifiedBackupRecord,
  UserModelImportSummary,
} from '../../domain/ecosystem/ports/OperationalToolPorts.js';
import { ProviderLatencyRadarService } from '../../domain/providers/application/services/ProviderLatencyRadarService.js';
import { BackupService, type BackupEntry } from '../../domain/workspace/BackupService.js';
import { MemoryDreamService } from '../../domain/memory/application/dreaming/MemoryDreamService.js';
import { MemoryDreamingPhasesService } from '../../domain/memory/application/services/MemoryDreamingPhasesService.js';
import { ZavorthMemoryLearningLoopService } from '../../domain/memory/application/ZavorthMemoryLearningLoopService.js';
import { UserModelDocumentImportService } from '../../domain/memory/user-model/UserModelDocumentImportService.js';
import { UserModelFactStore } from '../../domain/memory/user-model/UserModelFactStore.js';
import {
  backupDbFile,
  listDbBackups,
  restoreDbBackup,
} from '../../ai-gateway/lib/db/backup.js';
import type { OperationsHealthService } from '../../domain/observability/application/OperationsHealthService.js';
import type { LogRepository, SystemLog } from '../../shared/infrastructure/storage/LogRepository.js';
import { Database } from '../../shared/infrastructure/storage/Database.js';
import { logger } from '../../logger.js';

const SENSITIVE_TEXT_PATTERNS: readonly RegExp[] = [
  /Bearer\s+[A-Za-z0-9._~+/=-]{6,}/gi,
  /\bsk-[A-Za-z0-9_-]{12,}\b/g,
  /\b(?:api[_-]?key|token|secret|password)\s*[:=]\s*[^\s,;]+/gi,
];

function redactSensitiveText(text: string): string {
  let clean = text;
  for (const pattern of SENSITIVE_TEXT_PATTERNS) {
    clean = clean.replace(pattern, '[REDACTED]');
  }
  return clean;
}

export class NodeSystemHealthAdapter implements ISystemHealthPort {
  public constructor(private readonly opsHealthService?: OperationsHealthService) {}

  public async getHardwareSnapshot(): Promise<HardwareResourceSnapshot> {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const memPct = totalMem > 0 ? Math.round(((totalMem - freeMem) / totalMem) * 1000) / 10 : 0;
    const procMem = process.memoryUsage();
    const load1m = os.loadavg()[0];

    let storageRootPath: string | null = null;
    let storageTotalBytes: number | null = null;
    let storageFreeBytes: number | null = null;
    let storageFreePercent: number | null = null;

    if (this.opsHealthService) {
      try {
        const ops = await this.opsHealthService.readSnapshotFast();
        storageRootPath = ops.storage?.rootPath ?? null;
        storageTotalBytes = typeof ops.storage?.totalBytes === 'number' ? ops.storage.totalBytes : null;
        storageFreeBytes = typeof ops.storage?.freeBytes === 'number' ? ops.storage.freeBytes : null;
        storageFreePercent = typeof ops.storage?.freePercent === 'number' ? ops.storage.freePercent : null;
      } catch (error: unknown) {
        logger.warn('[NodeSystemHealthAdapter] Unable to read operations storage snapshot:', error);
      }
    }

    return {
      capturedAt: new Date().toISOString(),
      platform: os.platform(),
      arch: os.arch(),
      uptimeSeconds: Math.round(process.uptime()),
      cpuCores: os.cpus().length,
      loadAverage1m: Number.isFinite(load1m) ? Math.round(load1m * 100) / 100 : null,
      cpuUsagePercent: null,
      memoryTotalBytes: totalMem,
      memoryFreeBytes: freeMem,
      memoryUsedPercent: memPct,
      processRssBytes: procMem.rss,
      processHeapUsedBytes: procMem.heapUsed,
      storageRootPath,
      storageTotalBytes,
      storageFreeBytes,
      storageFreePercent,
    };
  }

  public async getOperationalSummary(): Promise<OperationalHealthSummary> {
    if (!this.opsHealthService) {
      return {
        status: 'healthy',
        sidecarsCount: 0,
        channelsCount: 0,
        activeErrorsCount: 0,
        recentIssues: [],
      };
    }

    try {
      const snap = await this.opsHealthService.readSnapshotFast();
      const recentIssues = Array.isArray(snap.errors?.recent)
        ? snap.errors.recent.slice(0, 5).map((item) => String(item.message ?? item.code ?? 'error'))
        : [];
      return {
        status: recentIssues.length > 0 ? 'degraded' : 'healthy',
        sidecarsCount: Array.isArray(snap.sidecars) ? snap.sidecars.length : 0,
        channelsCount: Array.isArray(snap.channels) ? snap.channels.length : 0,
        activeErrorsCount: typeof snap.errors?.total === 'number' ? snap.errors.total : recentIssues.length,
        recentIssues,
      };
    } catch (error: unknown) {
      logger.warn('[NodeSystemHealthAdapter] Operations health check unavailable:', error);
      return {
        status: 'unavailable',
        sidecarsCount: 0,
        channelsCount: 0,
        activeErrorsCount: 1,
        recentIssues: [error instanceof Error ? error.message : 'Operations health service unavailable'],
      };
    }
  }
}

export class RadarProviderLatencyAdapter implements IProviderLatencyPort {
  public constructor(
    private readonly radarService: ProviderLatencyRadarService = new ProviderLatencyRadarService(),
  ) {}

  public listKnownProviders(): readonly KnownProviderEndpoint[] {
    const known = this.radarService.getKnownEndpoints();
    return Object.entries(known).map(([providerId, info]) => ({
      providerId,
      name: info.name,
      url: info.url,
    }));
  }

  public getCachedMetrics(): readonly ProviderLatencySnapshot[] {
    return this.radarService.getCachedMetrics();
  }

  public async probeProvider(providerId: string, timeoutMs?: number): Promise<ProviderLatencySnapshot> {
    return this.radarService.probeProvider(providerId, timeoutMs ? { timeoutMs } : undefined);
  }

  public async probeAllProviders(
    providerIds?: readonly string[],
    timeoutMs?: number,
  ): Promise<readonly ProviderLatencySnapshot[]> {
    const ids = providerIds ? [...providerIds] : undefined;
    return this.radarService.probeAllActiveProviders(ids, timeoutMs ? { timeoutMs } : undefined);
  }
}

export class UnifiedBackupAdapter implements IBackupPort {
  private readonly workspaceDir: string;
  private readonly workspaceService: BackupService;
  private readonly enableDatabaseBackups: boolean;

  public constructor(options: {
    readonly workspaceStorageDir?: string;
    readonly defaultSourceDir?: string;
    readonly enableDatabaseBackups?: boolean;
  } = {}) {
    this.workspaceDir = options.defaultSourceDir ?? process.cwd();
    this.workspaceService = new BackupService({ storageDir: options.workspaceStorageDir });
    this.enableDatabaseBackups = options.enableDatabaseBackups ?? true;
  }

  public async listBackups(scope: 'workspace' | 'database' | 'all'): Promise<readonly UnifiedBackupRecord[]> {
    const records: UnifiedBackupRecord[] = [];
    if (scope === 'workspace' || scope === 'all') {
      for (const entry of this.readWorkspaceEntries()) {
        records.push(this.toWorkspaceRecord(entry));
      }
    }
    if ((scope === 'database' || scope === 'all') && this.enableDatabaseBackups) {
      const dbEntries = await this.safeListDbBackups();
      records.push(...dbEntries);
    }
    return records;
  }

  public async createBackup(params: {
    readonly scope: 'workspace' | 'database' | 'all';
    readonly name?: string;
    readonly sourcePath?: string;
    readonly backupType: 'full' | 'incremental' | 'config';
  }): Promise<OperationalActionResult<readonly UnifiedBackupRecord[]>> {
    const created: UnifiedBackupRecord[] = [];
    if (params.scope === 'workspace' || params.scope === 'all') {
      const source = params.sourcePath ? path.resolve(params.sourcePath) : this.workspaceDir;
      if (!fs.existsSync(source)) {
        return { ok: false, error: `Backup source path does not exist: ${source}` };
      }
      const label = params.name ?? `workspace-${params.backupType}`;
      const summary = this.workspaceService.createBackup(label, source, params.backupType);
      if (summary.toLowerCase().includes('failed')) {
        return { ok: false, error: summary };
      }
      const latest = this.readWorkspaceEntries().at(-1);
      if (latest) {
        created.push(this.toWorkspaceRecord(latest));
      }
    }

    if ((params.scope === 'database' || params.scope === 'all') && this.enableDatabaseBackups) {
      const dbBackup = backupDbFile('manual');
      if (!dbBackup) {
        if (params.scope === 'database') {
          return { ok: false, error: 'Database backup could not be created (SQLite file unavailable).' };
        }
      } else {
        created.push({
          id: dbBackup.filename,
          scope: 'database',
          name: dbBackup.filename,
          createdAt: new Date().toISOString(),
          sizeBytes: dbBackup.size,
          type: 'sqlite',
          status: 'completed',
        });
      }
    }

    return { ok: true, data: created };
  }

  public async restoreBackup(params: {
    readonly scope: 'workspace' | 'database';
    readonly backupId: string;
    readonly targetPath?: string;
  }): Promise<OperationalActionResult<{ readonly backupId: string; readonly restoredAt: string; readonly summary: string }>> {
    if (params.scope === 'database') {
      if (!this.enableDatabaseBackups) {
        return { ok: false, error: 'Database backup support is disabled in this runtime.' };
      }
      try {
        const result = await restoreDbBackup(params.backupId);
        return {
          ok: true,
          data: {
            backupId: result.backupId,
            restoredAt: new Date().toISOString(),
            summary: `Restored SQLite database (${result.connectionCount} connections, ${result.comboCount} combos).`,
          },
        };
      } catch (error: unknown) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    }

    const entries = this.readWorkspaceEntries();
    const targetEntry = entries.find((entry) => entry.id === params.backupId);
    if (!targetEntry) {
      return { ok: false, error: `Workspace backup not found: ${params.backupId}` };
    }
    const destination = params.targetPath ? path.resolve(params.targetPath) : path.join(this.workspaceDir, '.restored', targetEntry.id);
    const summary = this.workspaceService.restoreBackup(params.backupId, destination);
    if (!summary || summary.toLowerCase().includes('failed')) {
      return { ok: false, error: summary || `Failed to restore workspace backup ${params.backupId}` };
    }
    return {
      ok: true,
      data: { backupId: params.backupId, restoredAt: new Date().toISOString(), summary },
    };
  }

  public async deleteBackup(params: {
    readonly scope: 'workspace' | 'database';
    readonly backupId: string;
  }): Promise<OperationalActionResult<{ readonly deletedId: string }>> {
    if (params.scope === 'database') {
      return { ok: false, error: 'Database backups are pruned automatically by retention policy and cannot be manually deleted.' };
    }
    const entries = this.readWorkspaceEntries();
    if (!entries.some((entry) => entry.id === params.backupId)) {
      return { ok: false, error: `Workspace backup not found: ${params.backupId}` };
    }
    const summary = this.workspaceService.deleteBackup(params.backupId);
    if (!summary || summary.toLowerCase().includes('not found')) {
      return { ok: false, error: summary || `Failed to delete backup ${params.backupId}` };
    }
    return { ok: true, data: { deletedId: params.backupId } };
  }

  public async getStats(): Promise<BackupStatsSnapshot> {
    const all = await this.listBackups('all');
    let workspaceBackupCount = 0;
    let databaseBackupCount = 0;
    let totalSizeBytes = 0;
    for (const item of all) {
      if (item.scope === 'workspace') workspaceBackupCount += 1;
      else databaseBackupCount += 1;
      totalSizeBytes += item.sizeBytes;
    }
    return { workspaceBackupCount, databaseBackupCount, totalSizeBytes };
  }

  private readWorkspaceEntries(): readonly BackupEntry[] {
    return this.workspaceService.getEntries();
  }

  private toWorkspaceRecord(entry: BackupEntry): UnifiedBackupRecord {
    return {
      id: entry.id,
      scope: 'workspace',
      name: entry.name,
      createdAt: entry.created_at,
      sizeBytes: entry.size_bytes,
      type: entry.type,
      status: entry.status,
      details: `${entry.files_count} files`,
    };
  }

  private async safeListDbBackups(): Promise<readonly UnifiedBackupRecord[]> {
    try {
      const dbBackups = await listDbBackups();
      return dbBackups.map((item) => ({
        id: item.id,
        scope: 'database' as const,
        name: item.filename,
        createdAt: item.createdAt,
        sizeBytes: item.size,
        type: 'sqlite',
        status: 'completed',
        details: `${item.reason} (${item.connectionCount} connections)`,
      }));
    } catch (error: unknown) {
      logger.warn('[UnifiedBackupAdapter] Unable to list gateway SQLite backups:', error);
      return [];
    }
  }
}

export class DomainMemoryLifecycleAdapter implements IMemoryLifecyclePort {
  private readonly projectRoot: string;
  private readonly homeRoot: string;

  public constructor(options: { readonly projectRoot?: string; readonly homeRoot?: string } = {}) {
    this.projectRoot = options.projectRoot ?? process.cwd();
    this.homeRoot = options.homeRoot ?? os.homedir();
  }

  public async runDreamSweep(): Promise<DreamSweepSummary> {
    const memoryLoop = new ZavorthMemoryLearningLoopService();
    const dreamService = new MemoryDreamService({ memoryLoop });
    const report = await dreamService.sweep();
    return {
      sweptAt: report.sweptAt,
      windowDays: report.windowDays,
      examined: report.examined,
      promotions: report.promotions,
      blockedByOrigin: report.blockedByOrigin,
      consolidationMode: report.consolidationMode,
      candidates: report.candidates.slice(0, 20).map((c) => ({
        key: c.key,
        occurrences: c.occurrences,
        distinctSessions: c.distinctSessions,
        score: c.score,
        promotable: c.promotable,
      })),
    };
  }

  public async getDreamPhaseStatus(phase: 'light' | 'deep' | 'rem'): Promise<DreamPhaseStatusSummary> {
    const phasesService = new MemoryDreamingPhasesService({ projectRoot: this.projectRoot });
    const decision = phasesService.decidePhase(phase, { sessionsSince: 0, idleMinutes: 0 });
    return {
      phase,
      executedAt: new Date().toISOString(),
      eligible: decision.shouldRun,
      reason: decision.reasons.join('; ') || 'evaluated',
      details: {
        enabled: decision.enabled,
        minimumIntervalHours: decision.minimumIntervalHours,
        nextEligibleAt: decision.nextEligibleAt,
      },
    };
  }

  public async importUserModel(userId = 'local-user'): Promise<UserModelImportSummary> {
    const factStore = new UserModelFactStore({
      dataDir: path.join(this.projectRoot, 'data', 'runtime', 'user-model'),
    });
    const importer = new UserModelDocumentImportService({
      projectRoot: this.projectRoot,
      homeRoot: this.homeRoot,
      factStore,
    });
    return importer.runImport(userId);
  }
}

export class JournalSystemAuditAdapter implements ISystemAuditPort {
  private readonly projectRoot: string;
  private readonly changesFilePath: string;

  public constructor(options: { readonly projectRoot?: string } = {}) {
    this.projectRoot = options.projectRoot ?? process.cwd();
    this.changesFilePath = path.join(this.projectRoot, '.zavorth', 'audit', 'changes.jsonl');
  }

  public async recordConfigChange(
    entry: Omit<SystemAuditChangeEntry, 'id' | 'timestamp'>,
  ): Promise<void> {
    const fullEntry: SystemAuditChangeEntry = {
      id: `chg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    fs.mkdirSync(path.dirname(this.changesFilePath), { recursive: true });
    fs.appendFileSync(this.changesFilePath, `${JSON.stringify(fullEntry)}\n`, 'utf8');
  }

  public async listRecentChanges(params: {
    readonly limit: number;
    readonly category?: string;
    readonly query?: string;
  }): Promise<readonly SystemAuditChangeEntry[]> {
    const merged: SystemAuditChangeEntry[] = [
      ...this.readAuditChangesFile(),
      ...this.readApprovalReceiptsFile(),
      ...this.readLifecycleEventsFile(),
    ];

    const filtered = merged.filter((item) => {
      if (params.category && item.category !== params.category) return false;
      if (params.query) {
        const needle = params.query.toLowerCase();
        const hay = `${item.category} ${item.summary} ${item.actor ?? ''} ${(item.paths ?? []).join(' ')}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    return filtered.slice(0, params.limit);
  }

  private readAuditChangesFile(): readonly SystemAuditChangeEntry[] {
    return this.readJsonlLines(this.changesFilePath).flatMap((record) => {
      if (typeof record.summary !== 'string' || typeof record.timestamp !== 'string') return [];
      return [
        {
          id: typeof record.id === 'string' ? record.id : `chg_${record.timestamp}`,
          timestamp: record.timestamp,
          source: 'config' as const,
          category: typeof record.category === 'string' ? record.category : 'configuration',
          summary: record.summary,
          actor: typeof record.actor === 'string' ? record.actor : undefined,
          paths: Array.isArray(record.paths) ? record.paths.map(String) : undefined,
        },
      ];
    });
  }

  private readApprovalReceiptsFile(): readonly SystemAuditChangeEntry[] {
    const receiptsPath = path.join(this.projectRoot, '.zavorth', 'approvals', 'receipts.jsonl');
    return this.readJsonlLines(receiptsPath).flatMap((record, idx) => {
      const timestamp =
        typeof record.decidedAt === 'string'
          ? record.decidedAt
          : typeof record.requestedAt === 'string'
            ? record.requestedAt
            : null;
      if (!timestamp) return [];
      const decision = typeof record.decision === 'string' ? record.decision : 'recorded';
      const toolName = typeof record.toolName === 'string' ? record.toolName : 'approval';
      return [
        {
          id: typeof record.id === 'string' ? record.id : `apr_${idx}_${timestamp}`,
          timestamp,
          source: 'approval' as const,
          category: 'approvals',
          summary: `${toolName} (${decision})`,
          actor: typeof record.decidedBy === 'string' ? record.decidedBy : undefined,
        },
      ];
    });
  }

  private readLifecycleEventsFile(): readonly SystemAuditChangeEntry[] {
    const lifecyclePath = path.join(this.projectRoot, '.zavorth', 'activity', 'system-lifecycle.jsonl');
    return this.readJsonlLines(lifecyclePath).flatMap((record, idx) => {
      if (typeof record.recordedAt !== 'string' || typeof record.event !== 'string') return [];
      return [
        {
          id: `lcf_${idx}_${record.recordedAt}`,
          timestamp: record.recordedAt,
          source: 'lifecycle' as const,
          category: 'lifecycle',
          summary: record.event,
        },
      ];
    });
  }

  private readJsonlLines(filePath: string): Record<string, unknown>[] {
    if (!fs.existsSync(filePath)) return [];
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      const entries: Record<string, unknown>[] = [];
      for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            entries.push(parsed as Record<string, unknown>);
          }
        } catch (parseError: unknown) {
          logger.warn(`[JournalSystemAuditAdapter] Skipping malformed JSONL line in ${filePath}:`, parseError);
        }
      }
      return entries;
    } catch (error: unknown) {
      logger.warn(`[JournalSystemAuditAdapter] Failed reading ${filePath}:`, error);
      return [];
    }
  }
}

export class RepositoryLogReaderAdapter implements ILogReaderPort {
  public constructor(
    private readonly source: { readonly logRepo?: LogRepository; readonly readLogs?: (limit: number) => SystemLog[] } = {},
  ) {}

  public async getRecentLogs(params: {
    readonly limit: number;
    readonly level: 'all' | 'info' | 'warn' | 'error' | 'security';
    readonly category?: string;
    readonly query?: string;
  }): Promise<readonly SystemLogRecord[]> {
    const fetchLimit = Math.min(400, Math.max(params.limit * 3, 50));
    let raw: SystemLog[] = [];

    if (this.source.readLogs) {
      raw = this.source.readLogs(fetchLimit);
    } else if (this.source.logRepo) {
      if (!Database.getActiveInstance()) {
        await this.source.logRepo.init();
      }
      raw = this.source.logRepo.getRecentLogs(fetchLimit);
    }

    const filtered: SystemLogRecord[] = [];
    for (const item of raw) {
      if (params.level !== 'all' && item.level !== params.level) continue;
      if (params.category && item.category !== params.category) continue;
      const cleanMsg = redactSensitiveText(item.message);
      if (params.query) {
        const needle = params.query.toLowerCase();
        if (!`${item.category} ${cleanMsg}`.toLowerCase().includes(needle)) continue;
      }
      filtered.push({
        id: item.id,
        timestamp: item.timestamp,
        level: item.level,
        category: item.category,
        message: cleanMsg,
      });
      if (filtered.length >= params.limit) break;
    }
    return filtered;
  }
}
