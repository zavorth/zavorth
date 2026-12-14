import { createHash } from 'node:crypto';

export interface FileReadRecord {
  readonly environmentId: string;
  readonly canonicalPath: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly recordedAtMs: number;
}

export interface StaleOverwriteCheck {
  readonly stale: boolean;
  readonly reason?: string;
}

function hashContent(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

function makeKey(environmentId: string, canonicalPath: string): string {
  const normPath = process.platform === 'win32' ? canonicalPath.toLowerCase() : canonicalPath;
  return `${environmentId}::${normPath}`;
}

/**
 * Tracks content fingerprints (SHA-256) of files read during a session keyed by
 * `(environmentId, canonicalPath)`. Uses content hashes rather than wall-clock
 * mtime so remote WSL/SSH clock skew never causes false dedup stubs or missed
 * stale-overwrite checks.
 */
export class FileReadLedger {
  private readonly records = new Map<string, FileReadRecord>();

  public recordRead(environmentId: string, canonicalPath: string, content: string): FileReadRecord {
    const record: FileReadRecord = {
      environmentId,
      canonicalPath,
      sha256: hashContent(content),
      sizeBytes: Buffer.byteLength(content, 'utf8'),
      recordedAtMs: Date.now(),
    };
    this.records.set(makeKey(environmentId, canonicalPath), record);
    return record;
  }

  public getRecord(environmentId: string, canonicalPath: string): FileReadRecord | null {
    return this.records.get(makeKey(environmentId, canonicalPath)) ?? null;
  }

  public isUnchangedSinceLastRead(
    environmentId: string,
    canonicalPath: string,
    currentContent: string,
  ): boolean {
    const existing = this.getRecord(environmentId, canonicalPath);
    if (!existing) {
      return false;
    }
    return existing.sha256 === hashContent(currentContent);
  }

  public checkStaleOverwrite(
    environmentId: string,
    canonicalPath: string,
    currentDiskContent: string,
  ): StaleOverwriteCheck {
    const existing = this.getRecord(environmentId, canonicalPath);
    if (!existing) {
      return {
        stale: true,
        reason: `File "${canonicalPath}" was not read in this session before attempting an overwrite.`,
      };
    }
    const diskHash = hashContent(currentDiskContent);
    if (diskHash !== existing.sha256) {
      return {
        stale: true,
        reason: `File "${canonicalPath}" changed on disk since last read (expected sha256=${existing.sha256.slice(0, 12)}, actual=${diskHash.slice(0, 12)}).`,
      };
    }
    return { stale: false };
  }

  public clear(): void {
    this.records.clear();
  }
}
