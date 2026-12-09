import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';

export interface PluginBlobMetadata {
  readonly pluginId: string;
  readonly key: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly contentType: string;
  readonly updatedAt: string;
}

export interface PluginBlobStoreOptions {
  readonly rootDir: string;
  readonly maxBytesPerPlugin?: number;
  readonly maxEntriesPerPlugin?: number;
  readonly now?: () => Date;
}

interface PluginBlobIndex {
  readonly entries: Record<string, PluginBlobMetadata>;
}

const DEFAULT_MAX_BYTES_PER_PLUGIN = 16 * 1024 * 1024;
const DEFAULT_MAX_ENTRIES_PER_PLUGIN = 256;

/**
 * Isolated, quota-governed, SHA-256 verified local blob store scoped strictly
 * per plugin ID with path-traversal containment and atomic writes.
 */
export class PluginScopedBlobStore {
  private readonly rootDir: string;
  private readonly maxBytesPerPlugin: number;
  private readonly maxEntriesPerPlugin: number;
  private readonly now: () => Date;

  constructor(options: PluginBlobStoreOptions) {
    this.rootDir = path.resolve(options.rootDir);
    this.maxBytesPerPlugin = Math.max(1024, options.maxBytesPerPlugin ?? DEFAULT_MAX_BYTES_PER_PLUGIN);
    this.maxEntriesPerPlugin = Math.max(1, options.maxEntriesPerPlugin ?? DEFAULT_MAX_ENTRIES_PER_PLUGIN);
    this.now = options.now ?? (() => new Date());
  }

  public putBlob(
    pluginId: string,
    key: string,
    payload: Buffer | string,
    contentType = 'application/octet-stream',
  ): PluginBlobMetadata {
    const safePlugin = this.sanitizeSegment(pluginId, 'pluginId');
    const safeKey = this.sanitizeSegment(key, 'key');
    const buffer = typeof payload === 'string' ? Buffer.from(payload, 'utf8') : payload;

    const pluginDir = this.resolvePluginDir(safePlugin);
    const index = this.readIndex(pluginDir);
    const existing = index.entries[safeKey];

    const currentTotalBytes = Object.values(index.entries).reduce((sum, item) => sum + item.sizeBytes, 0);
    const projectedBytes = currentTotalBytes - (existing?.sizeBytes ?? 0) + buffer.byteLength;
    if (projectedBytes > this.maxBytesPerPlugin) {
      throw new Error(
        `Plugin "${safePlugin}" exceeded blob byte quota (${projectedBytes} > ${this.maxBytesPerPlugin}).`,
      );
    }

    const projectedCount = Object.keys(index.entries).length + (existing ? 0 : 1);
    if (projectedCount > this.maxEntriesPerPlugin) {
      throw new Error(
        `Plugin "${safePlugin}" exceeded blob entry quota (${projectedCount} > ${this.maxEntriesPerPlugin}).`,
      );
    }

    const digest = createHash('sha256').update(buffer).digest('hex');
    const blobPath = this.resolveBlobPath(pluginDir, safeKey);
    fs.mkdirSync(path.dirname(blobPath), { recursive: true });
    this.writeAtomic(blobPath, buffer);

    const metadata: PluginBlobMetadata = {
      pluginId: safePlugin,
      key: safeKey,
      sizeBytes: buffer.byteLength,
      sha256: digest,
      contentType,
      updatedAt: this.now().toISOString(),
    };

    const nextIndex: PluginBlobIndex = {
      entries: {
        ...index.entries,
        [safeKey]: metadata,
      },
    };
    this.writeIndex(pluginDir, nextIndex);
    return metadata;
  }

  public getBlob(
    pluginId: string,
    key: string,
  ): { readonly data: Buffer; readonly metadata: PluginBlobMetadata } | null {
    const safePlugin = this.sanitizeSegment(pluginId, 'pluginId');
    const safeKey = this.sanitizeSegment(key, 'key');
    const pluginDir = this.resolvePluginDir(safePlugin);
    const index = this.readIndex(pluginDir);
    const metadata = index.entries[safeKey];
    if (!metadata) return null;

    const blobPath = this.resolveBlobPath(pluginDir, safeKey);
    if (!fs.existsSync(blobPath)) return null;

    const data = fs.readFileSync(blobPath);
    const actualDigest = createHash('sha256').update(data).digest('hex');
    if (actualDigest !== metadata.sha256) {
      throw new Error(`Integrity mismatch for plugin "${safePlugin}" blob "${safeKey}".`);
    }
    return { data, metadata };
  }

  public deleteBlob(pluginId: string, key: string): boolean {
    const safePlugin = this.sanitizeSegment(pluginId, 'pluginId');
    const safeKey = this.sanitizeSegment(key, 'key');
    const pluginDir = this.resolvePluginDir(safePlugin);
    const index = this.readIndex(pluginDir);
    if (!index.entries[safeKey]) return false;

    const blobPath = this.resolveBlobPath(pluginDir, safeKey);
    if (fs.existsSync(blobPath)) {
      fs.unlinkSync(blobPath);
    }

    const nextEntries = { ...index.entries };
    delete nextEntries[safeKey];
    this.writeIndex(pluginDir, { entries: nextEntries });
    return true;
  }

  public listBlobs(pluginId: string): readonly PluginBlobMetadata[] {
    const safePlugin = this.sanitizeSegment(pluginId, 'pluginId');
    const pluginDir = this.resolvePluginDir(safePlugin);
    const index = this.readIndex(pluginDir);
    return Object.values(index.entries);
  }

  private sanitizeSegment(raw: string, field: string): string {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 120) {
      throw new Error(`Invalid ${field}: must be 1..120 characters.`);
    }
    if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('\0')) {
      throw new Error(`Invalid ${field}: path traversal characters are forbidden.`);
    }
    return trimmed;
  }

  private resolvePluginDir(safePlugin: string): string {
    const resolved = path.resolve(this.rootDir, safePlugin);
    if (!resolved.startsWith(this.rootDir + path.sep) && resolved !== this.rootDir) {
      throw new Error(`Plugin storage path escaped root boundary.`);
    }
    return resolved;
  }

  private resolveBlobPath(pluginDir: string, safeKey: string): string {
    const blobsDir = path.resolve(pluginDir, 'blobs');
    const encoded = `${createHash('sha256').update(safeKey).digest('hex')}.bin`;
    const resolved = path.resolve(blobsDir, encoded);
    if (!resolved.startsWith(blobsDir + path.sep)) {
      throw new Error(`Blob file path escaped plugin boundary.`);
    }
    return resolved;
  }

  private readIndex(pluginDir: string): PluginBlobIndex {
    const indexPath = path.join(pluginDir, 'index.json');
    if (!fs.existsSync(indexPath)) {
      return { entries: {} };
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as PluginBlobIndex;
      if (parsed && typeof parsed.entries === 'object' && parsed.entries !== null) {
        return parsed;
      }
      return { entries: {} };
    } catch {
      return { entries: {} };
    }
  }

  private writeIndex(pluginDir: string, index: PluginBlobIndex): void {
    fs.mkdirSync(pluginDir, { recursive: true });
    this.writeAtomic(path.join(pluginDir, 'index.json'), Buffer.from(JSON.stringify(index, null, 2), 'utf8'));
  }

  private writeAtomic(filePath: string, data: Buffer): void {
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, data);
    fs.renameSync(tmpPath, filePath);
  }
}
