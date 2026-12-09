
import fs from 'fs';
import path from 'path';
import { createHash } from 'node:crypto';
import { logger } from '../../logger.js';
import { asErrorLike } from '../../utils/errorLike.js';

export interface SnapshotIntegrityReport {
  readonly backupId: string;
  readonly valid: boolean;
  readonly checkedFiles: number;
  readonly corruptedFiles: readonly string[];
  readonly missingFiles: readonly string[];
}

interface SnapshotManifest {
  readonly backupId: string;
  readonly createdAt: string;
  readonly checksums: Record<string, string>;
}

const SNAPSHOT_MANIFEST_FILENAME = '.zavorth-snapshot-manifest.json';

export interface BackupEntry {
  id: string;
  name: string;
  path: string;
  size_bytes: number;
  created_at: string;
  type: 'full' | 'incremental' | 'config';
  status: 'completed' | 'failed' | 'in_progress';
  files_count: number;
}

export class BackupService {
  private readonly storageDir: string;
  private backups: BackupEntry[] = [];
  private dirty = false;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options?: { storageDir?: string }) {
    this.storageDir = options?.storageDir || path.join(process.cwd(), 'data', 'runtime', 'backups');
    if (!fs.existsSync(this.storageDir)) fs.mkdirSync(this.storageDir, { recursive: true });
    this.loadBackups();
  }

  private loadBackups(): void {
    const p = path.join(this.storageDir, 'backups.json');
    if (!fs.existsSync(p)) return;
    try {
      this.backups = JSON.parse(fs.readFileSync(p, 'utf-8'));
    } catch (error: unknown) {/* ignore */ logger.warn('[Backup] JSON parse failed', error); }
  }

  private scheduleFlush(): void {
    this.dirty = true;
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      if (!this.dirty) return;
      this.dirty = false;
      try {
        if (!fs.existsSync(this.storageDir)) {
          fs.mkdirSync(this.storageDir, { recursive: true });
        }
        fs.writeFileSync(path.join(this.storageDir, 'backups.json'), JSON.stringify(this.backups, null, 2), 'utf-8');
      } catch (error: unknown) {
        logger.warn('[DeferredFlush] deferred flush failed', error);
      }
    }, 2000);
    if (this.flushTimer && typeof this.flushTimer === 'object' && 'unref' in this.flushTimer) {
      (this.flushTimer as NodeJS.Timeout).unref();
    }
  }

  public createBackup(name: string, sourcePath: string, type: BackupEntry['type'] = 'full'): string {
    const id = `backup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const backupDir = path.join(this.storageDir, id);
    if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

    try {
      let totalSize = 0;
      let filesCount = 0;

      if (fs.existsSync(sourcePath)) {
        const stat = fs.statSync(sourcePath);
        if (stat.isDirectory()) {
          const files = this.listFiles(sourcePath);
          for (const file of files) {
            const relPath = path.relative(sourcePath, file);
            const destPath = path.join(backupDir, relPath);
            const destDir = path.dirname(destPath);
            if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
            fs.copyFileSync(file, destPath);
            totalSize += fs.statSync(file).size;
            filesCount++;
          }
        } else {
          fs.copyFileSync(sourcePath, path.join(backupDir, path.basename(sourcePath)));
          totalSize = stat.size;
          filesCount = 1;
        }
      }

      const entry: BackupEntry = {
        id, name, path: backupDir, size_bytes: totalSize,
        created_at: new Date().toISOString(), type, status: 'completed', files_count: filesCount,
      };
      this.backups.push(entry);
      this.scheduleFlush();

      return `Backup "${name}" created: ${filesCount} files, ${(totalSize / 1024).toFixed(1)}KB`;
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const entry: BackupEntry = {
        id, name, path: backupDir, size_bytes: 0,
        created_at: new Date().toISOString(), type, status: 'failed', files_count: 0,
      };
      this.backups.push(entry);
      this.scheduleFlush();
      return `Backup failed: ${error instanceof Error ? err.message : String(error)}`;
    }
  }

  public restoreBackup(backupId: string, targetPath: string): string {
    const backup = this.backups.find((b) => b.id === backupId);
    if (!backup) return `Error: backup "${backupId}" not found.`;
    if (backup.status !== 'completed') return `Error: backup "${backupId}" is not completed.`;
    if (!fs.existsSync(backup.path)) return `Error: backup files not found at "${backup.path}".`;

    try {
      const files = this.listFiles(backup.path);
      for (const file of files) {
        const relPath = path.relative(backup.path, file);
        const destPath = path.join(targetPath, relPath);
        const destDir = path.dirname(destPath);
        if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
        fs.copyFileSync(file, destPath);
      }
      return `Backup "${backup.name}" restored to "${targetPath}" (${files.length} files)`;
    } catch (error: unknown) {logger.warn('[Backup] filesystem operation failed', error); return ''; }
  }

  public deleteBackup(backupId: string): string {
    const index = this.backups.findIndex((b) => b.id === backupId);
    if (index === -1) return `Error: backup "${backupId}" not found.`;
    const backup = this.backups[index];
    try {
      if (fs.existsSync(backup.path)) fs.rmSync(backup.path, { recursive: true, force: true });
    } catch (error: unknown) {/* ignore */ logger.warn('[Backup] filesystem operation failed', error); }
    this.backups.splice(index, 1);
    this.scheduleFlush();
    return `Backup "${backup.name}" deleted.`;
  }

  public listBackups(): string {
    if (this.backups.length === 0) return 'No backups.';
    const lines: string[] = ['Backups:'];
    for (const b of this.backups) {
      const icon = { completed: '✅', failed: '❌', in_progress: '🔄' }[b.status];
      lines.push(`  ${icon} ${b.id}: ${b.name} [${b.type}] ${(b.size_bytes / 1024).toFixed(1)}KB (${b.files_count} files)`);
    }
    return lines.join('\n');
  }

  public getEntries(): readonly BackupEntry[] {
    return [...this.backups];
  }

  /**
   * Creates a SHA-256 checksum-verified snapshot and optionally prunes oldest
   * completed snapshots beyond `maxSnapshots`.
   */
  public createVerifiedSnapshot(
    name: string,
    sourcePath: string,
    options?: {
      readonly type?: BackupEntry['type'];
      readonly maxSnapshots?: number;
    },
  ): { readonly entry: BackupEntry; readonly checksumCount: number; readonly prunedIds: readonly string[] } {
    this.createBackup(name, sourcePath, options?.type ?? 'full');
    const entry = this.backups[this.backups.length - 1]!;
    const checksums: Record<string, string> = {};

    if (entry.status === 'completed' && fs.existsSync(entry.path)) {
      const files = this.listFiles(entry.path).filter(
        (file) => path.basename(file) !== SNAPSHOT_MANIFEST_FILENAME,
      );
      for (const file of files) {
        const rel = path.relative(entry.path, file).replace(/\\/g, '/');
        const digest = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
        checksums[rel] = digest;
      }
      const manifest: SnapshotManifest = {
        backupId: entry.id,
        createdAt: entry.created_at,
        checksums,
      };
      fs.writeFileSync(
        path.join(entry.path, SNAPSHOT_MANIFEST_FILENAME),
        JSON.stringify(manifest, null, 2),
        'utf-8',
      );
    }

    const prunedIds: string[] = [];
    if (typeof options?.maxSnapshots === 'number' && options.maxSnapshots > 0) {
      const completed = this.backups.filter((b) => b.status === 'completed');
      const excess = completed.length - options.maxSnapshots;
      if (excess > 0) {
        for (const stale of completed.slice(0, excess)) {
          this.deleteBackup(stale.id);
          prunedIds.push(stale.id);
        }
      }
    }

    return {
      entry,
      checksumCount: Object.keys(checksums).length,
      prunedIds,
    };
  }

  /**
   * Verifies every file inside a snapshot against its recorded SHA-256 manifest.
   */
  public verifySnapshotIntegrity(backupId: string): SnapshotIntegrityReport {
    const backup = this.backups.find((b) => b.id === backupId);
    if (!backup || !fs.existsSync(backup.path)) {
      return {
        backupId,
        valid: false,
        checkedFiles: 0,
        corruptedFiles: [],
        missingFiles: [SNAPSHOT_MANIFEST_FILENAME],
      };
    }

    const manifestPath = path.join(backup.path, SNAPSHOT_MANIFEST_FILENAME);
    if (!fs.existsSync(manifestPath)) {
      return {
        backupId,
        valid: false,
        checkedFiles: 0,
        corruptedFiles: [],
        missingFiles: [SNAPSHOT_MANIFEST_FILENAME],
      };
    }

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as SnapshotManifest;
    const corruptedFiles: string[] = [];
    const missingFiles: string[] = [];
    let checkedFiles = 0;

    for (const [rel, expectedDigest] of Object.entries(manifest.checksums ?? {})) {
      const fullPath = path.join(backup.path, rel);
      if (!fs.existsSync(fullPath)) {
        missingFiles.push(rel);
        continue;
      }
      checkedFiles += 1;
      const actualDigest = createHash('sha256').update(fs.readFileSync(fullPath)).digest('hex');
      if (actualDigest !== expectedDigest) {
        corruptedFiles.push(rel);
      }
    }

    return {
      backupId,
      valid: corruptedFiles.length === 0 && missingFiles.length === 0,
      checkedFiles,
      corruptedFiles,
      missingFiles,
    };
  }

  public getStats(): string {
    const totalSize = this.backups.reduce((s, b) => s + b.size_bytes, 0);
    const completed = this.backups.filter((b) => b.status === 'completed').length;
    return [
      'Backup Stats:',
      `  Total backups: ${this.backups.length}`,
      `  Completed: ${completed}`,
      `  Total size: ${(totalSize / 1024).toFixed(1)}KB`,
    ].join('\n');
  }

  private listFiles(dir: string): string[] {
    const files: string[] = [];
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          files.push(...this.listFiles(fullPath));
        } else {
          files.push(fullPath);
        }
      }
    } catch (error: unknown) {/* ignore */ logger.warn('[Backup] filesystem operation failed', error); }
    return files;
  }
}
