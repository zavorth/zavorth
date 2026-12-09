import * as fs from 'node:fs';
import * as path from 'node:path';
import { EgressNetPolicyGuard } from '../../domain/security/EgressNetPolicyGuard.js';
import { BackupService } from '../../domain/workspace/BackupService.js';

export type DoctorCheckStatus = 'healthy' | 'degraded' | 'unhealthy';

export interface DoctorCheckResult {
  readonly id: string;
  readonly category: 'security' | 'storage' | 'channels' | 'runtime' | 'custom';
  readonly status: DoctorCheckStatus;
  readonly summary: string;
  readonly recommendedAction?: string;
}

export type PluggableDoctorCheck = () => Promise<DoctorCheckResult> | DoctorCheckResult;

export interface UnifiedSystemDoctorReport {
  readonly checkedAt: string;
  readonly overallStatus: DoctorCheckStatus;
  readonly healthyCount: number;
  readonly degradedCount: number;
  readonly unhealthyCount: number;
  readonly checks: readonly DoctorCheckResult[];
}

/**
 * Composable diagnostic orchestrator that aggregates Zavorth's canonical
 * security, storage, backup, and pluggable domain health checks into one
 * actionable system report.
 */
export class UnifiedSystemDoctorService {
  private readonly workspaceRoot: string;
  private readonly dataDir: string;
  private readonly customChecks: PluggableDoctorCheck[] = [];
  private readonly now: () => Date;

  constructor(options: {
    readonly workspaceRoot: string;
    readonly dataDir: string;
    readonly now?: () => Date;
  }) {
    this.workspaceRoot = options.workspaceRoot;
    this.dataDir = options.dataDir;
    this.now = options.now ?? (() => new Date());
  }

  public registerCheck(check: PluggableDoctorCheck): void {
    this.customChecks.push(check);
  }

  public async runDiagnostics(): Promise<UnifiedSystemDoctorReport> {
    const results: DoctorCheckResult[] = [
      this.checkDataDirWritable(),
      this.checkEgressPolicySelfTest(),
      this.checkBackupSnapshotsHealth(),
    ];

    for (const check of this.customChecks) {
      try {
        results.push(await check());
      } catch (error: unknown) {
        results.push({
          id: 'custom-doctor-check-error',
          category: 'custom',
          status: 'degraded',
          summary: error instanceof Error ? error.message : String(error),
          recommendedAction: 'Inspect the failing diagnostic check adapter.',
        });
      }
    }

    const healthyCount = results.filter((r) => r.status === 'healthy').length;
    const degradedCount = results.filter((r) => r.status === 'degraded').length;
    const unhealthyCount = results.filter((r) => r.status === 'unhealthy').length;

    const overallStatus: DoctorCheckStatus =
      unhealthyCount > 0 ? 'unhealthy' : degradedCount > 0 ? 'degraded' : 'healthy';

    return {
      checkedAt: this.now().toISOString(),
      overallStatus,
      healthyCount,
      degradedCount,
      unhealthyCount,
      checks: results,
    };
  }

  private checkDataDirWritable(): DoctorCheckResult {
    try {
      fs.mkdirSync(this.dataDir, { recursive: true });
      const probe = path.join(this.dataDir, `.doctor-probe-${process.pid}`);
      fs.writeFileSync(probe, 'ok', 'utf8');
      fs.unlinkSync(probe);
      return {
        id: 'storage.dataDir',
        category: 'storage',
        status: 'healthy',
        summary: `Runtime data directory is writable (${this.dataDir}).`,
      };
    } catch (error: unknown) {
      return {
        id: 'storage.dataDir',
        category: 'storage',
        status: 'unhealthy',
        summary: `Runtime data directory is not writable: ${error instanceof Error ? error.message : String(error)}`,
        recommendedAction: 'Verify filesystem permissions for the Zavorth data directory.',
      };
    }
  }

  private checkEgressPolicySelfTest(): DoctorCheckResult {
    const metadataBlocked = !EgressNetPolicyGuard.validateUrl('http://169.254.169.254/latest/meta-data/').allowed;
    const redacted = EgressNetPolicyGuard.redactSensitiveUrl('https://user:pass@example.com/?token=abc');
    const redactionOk = !redacted.includes('pass') && !redacted.includes('abc');

    if (metadataBlocked && redactionOk) {
      return {
        id: 'security.egressNetPolicy',
        category: 'security',
        status: 'healthy',
        summary: 'Egress SSRF metadata guard and URL credential redaction are active.',
      };
    }

    return {
      id: 'security.egressNetPolicy',
      category: 'security',
      status: 'unhealthy',
      summary: 'Egress network policy self-test failed.',
      recommendedAction: 'Audit EgressNetPolicyGuard configuration immediately.',
    };
  }

  private checkBackupSnapshotsHealth(): DoctorCheckResult {
    const backupsDir = path.join(this.dataDir, 'backups');
    if (!fs.existsSync(backupsDir)) {
      return {
        id: 'storage.backupSnapshots',
        category: 'storage',
        status: 'healthy',
        summary: 'Backup service ready (no snapshots created yet).',
      };
    }
    const backupService = new BackupService({ storageDir: backupsDir });
    const entries = backupService.getEntries();
    const failed = entries.filter((e) => e.status === 'failed').length;
    if (failed > 0) {
      return {
        id: 'storage.backupSnapshots',
        category: 'storage',
        status: 'degraded',
        summary: `${failed} of ${entries.length} backup snapshot(s) reported failure.`,
        recommendedAction: 'Inspect failed snapshots and re-run a verified backup.',
      };
    }
    return {
      id: 'storage.backupSnapshots',
      category: 'storage',
      status: 'healthy',
      summary: `${entries.length} backup snapshot(s) registered with no failures (workspace: ${path.basename(this.workspaceRoot)}).`,
    };
  }
}
