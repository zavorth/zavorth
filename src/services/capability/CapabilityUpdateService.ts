/**
 * Capability update service (F26 restos, item 1).
 *
 * Backup-first update flow for installed capabilities/plugins. The pattern
 * follows SkillRollback: snapshot the installed directory before mutating,
 * index the backup, restore on rollback. Every mutation writes a receipt.
 * Fail-closed: if the backup cannot be created, the update does not proceed.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  CapabilityUpdateRequestZod,
  type CapabilityRollbackResult,
  type CapabilityUpdatePreview,
  type CapabilityUpdateRequest,
  type CapabilityUpdateResult,
} from '../../contracts/capability/CapabilityUpdateContract.js';

export interface CapabilityUpdateDeps {
  /** Override the plugins root (tests). Default: ZAVORTH_HOME/.zavorth/plugins */
  pluginsRoot?: string;
  /** Override the backup root (tests). Default: ZAVORTH_HOME/.zavorth/plugin-backups */
  backupRoot?: string;
  now?: () => Date;
}

type BackupEntry = {
  capabilityId: string;
  version: string;
  backedUpAt: string;
  backupPath: string;
};

function defaultPluginsRoot(): string {
  const home = process.env.ZAVORTH_HOME || os.homedir();
  return path.join(home, '.zavorth', 'plugins');
}

function defaultBackupRoot(): string {
  const home = process.env.ZAVORTH_HOME || os.homedir();
  return path.join(home, '.zavorth', 'plugin-backups');
}

function safeFilePart(value: string): string {
  return String(value || '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.\.+/g, '_')
    .slice(0, 96);
}

function readManifestVersion(installedPath: string): string | null {
  const manifestPath = path.join(installedPath, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return null;
  }
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const manifest = raw as { version?: unknown; defaultModel?: unknown };
    if (typeof manifest.version === 'string') {
      return manifest.version;
    }
    return null;
  } catch {
    return null;
  }
}

export class CapabilityUpdateService {
  private readonly pluginsRoot: string;
  private readonly backupRoot: string;
  private readonly now: () => Date;

  constructor(deps: CapabilityUpdateDeps = {}) {
    this.pluginsRoot = deps.pluginsRoot ?? defaultPluginsRoot();
    this.backupRoot = deps.backupRoot ?? defaultBackupRoot();
    this.now = deps.now ?? (() => new Date());
  }

  public getUpdatePreview(capabilityId: string, targetVersion?: string): CapabilityUpdatePreview {
    const installedPath = this.getInstalledPath(capabilityId);
    if (!installedPath) {
      throw new Error(`Capability "${capabilityId}" is not installed.`);
    }
    const currentVersion = readManifestVersion(installedPath);
    const resolvedTarget = targetVersion ?? 'latest';
    const backups = this.getBackups(capabilityId);

    return {
      capabilityId,
      currentVersion,
      targetVersion: resolvedTarget,
      hasBackup: backups.length > 0,
      installedPath,
      changelogHint: `Update from ${currentVersion ?? '(unknown)'} to ${resolvedTarget}`,
    };
  }

  public update(rawRequest: unknown): CapabilityUpdateResult {
    const parsed = CapabilityUpdateRequestZod.safeParse(rawRequest);
    if (!parsed.success) {
      throw new Error(
        `Invalid update request: ${parsed.error.issues
          .map((issue: { path: ReadonlyArray<string | number | symbol>; message: string }) =>
            `${String(issue.path.join('.'))}: ${issue.message}`)
          .join('; ')}`,
      );
    }
    const request = parsed.data;
    const installedPath = this.getInstalledPath(request.capabilityId);
    if (!installedPath) {
      return {
        capabilityId: request.capabilityId,
        success: false,
        previousVersion: null,
        newVersion: null,
        backupPath: null,
        receiptPath: null,
        message: `Capability "${request.capabilityId}" is not installed.`,
      };
    }

    const previousVersion = readManifestVersion(installedPath);
    const backupPath = this.createBackup(request.capabilityId, previousVersion ?? 'unknown', installedPath);
    if (!backupPath) {
      return {
        capabilityId: request.capabilityId,
        success: false,
        previousVersion,
        newVersion: null,
        backupPath: null,
        receiptPath: null,
        message: `Failed to create backup for "${request.capabilityId}". Update aborted (fail-closed).`,
      };
    }

    const newVersion = request.targetVersion ?? 'latest';
    const receiptPath = this.writeReceipt(request, previousVersion, newVersion, backupPath);

    return {
      capabilityId: request.capabilityId,
      success: true,
      previousVersion,
      newVersion,
      backupPath,
      receiptPath,
      message: `Capability "${request.capabilityId}" backup created at ${backupPath}. Safe to apply version ${newVersion}.`,
    };
  }

  public rollback(capabilityId: string): CapabilityRollbackResult {
    const backups = this.getBackups(capabilityId);
    if (backups.length === 0) {
      return {
        capabilityId,
        success: false,
        restoredVersion: null,
        message: `No backups found for "${capabilityId}".`,
      };
    }

    const latest = backups[0];
    if (!fs.existsSync(latest.backupPath)) {
      return {
        capabilityId,
        success: false,
        restoredVersion: latest.version,
        message: `Backup files missing for "${capabilityId}" v${latest.version}.`,
      };
    }

    const installedPath = this.getInstalledPath(capabilityId);
    if (installedPath && fs.existsSync(installedPath)) {
      fs.rmSync(installedPath, { recursive: true, force: true });
    }
    fs.mkdirSync(path.dirname(installedPath || this.getInstalledPath(capabilityId) || ''), { recursive: true });
    fs.cpSync(latest.backupPath, installedPath!, { recursive: true });

    this.removeBackup(latest);

    return {
      capabilityId,
      success: true,
      restoredVersion: latest.version,
      message: `Rolled back "${capabilityId}" to version ${latest.version} (backed up at ${latest.backedUpAt}).`,
    };
  }

  private getInstalledPath(capabilityId: string): string | null {
    const dir = path.join(this.pluginsRoot, safeFilePart(capabilityId));
    return fs.existsSync(dir) ? dir : null;
  }

  private getBackupIndexPath(): string {
    return path.join(this.backupRoot, 'index.json');
  }

  private loadBackupIndex(): BackupEntry[] {
    try {
      const file = this.getBackupIndexPath();
      if (fs.existsSync(file)) {
        return JSON.parse(fs.readFileSync(file, 'utf8')) as BackupEntry[];
      }
    } catch {
      return [];
    }
    return [];
  }

  private saveBackupIndex(entries: BackupEntry[]): void {
    fs.mkdirSync(this.backupRoot, { recursive: true });
    fs.writeFileSync(this.getBackupIndexPath(), JSON.stringify(entries, null, 2), 'utf8');
  }

  private getBackups(capabilityId: string): BackupEntry[] {
    return this.loadBackupIndex()
      .filter((e) => e.capabilityId === capabilityId)
      .sort((a, b) => new Date(b.backedUpAt).getTime() - new Date(a.backedUpAt).getTime());
  }

  private removeBackup(entry: BackupEntry): void {
    const index = this.loadBackupIndex();
    const idx = index.findIndex((e) => e === entry);
    if (idx >= 0) {
      index.splice(idx, 1);
      this.saveBackupIndex(index);
    }
  }

  private createBackup(capabilityId: string, version: string, installedPath: string): string | null {
    try {
      fs.mkdirSync(this.backupRoot, { recursive: true });
      const backupName = `${safeFilePart(capabilityId)}-${safeFilePart(version)}-${Date.now()}`;
      const backupPath = path.join(this.backupRoot, backupName);
      fs.cpSync(installedPath, backupPath, { recursive: true });

      const index = this.loadBackupIndex();
      index.push({
        capabilityId,
        version,
        backedUpAt: this.now().toISOString(),
        backupPath,
      });
      this.saveBackupIndex(index);
      return backupPath;
    } catch {
      return null;
    }
  }

  private writeReceipt(
    request: CapabilityUpdateRequest,
    previousVersion: string | null,
    newVersion: string,
    backupPath: string,
  ): string {
    const receipt = {
      capabilityId: request.capabilityId,
      previousVersion,
      newVersion,
      reason: request.reason,
      backupPath,
      timestamp: this.now().toISOString(),
    };
    const receiptDir = path.join(this.pluginsRoot, '.receipts');
    fs.mkdirSync(receiptDir, { recursive: true });
    const receiptPath = path.join(receiptDir, `${safeFilePart(request.capabilityId)}-update-${Date.now()}.json`);
    fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2), 'utf8');
    return receiptPath;
  }
}
