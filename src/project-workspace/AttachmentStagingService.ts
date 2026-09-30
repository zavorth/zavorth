import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface StagedAttachment {
  readonly id: string;
  readonly workspaceId: string;
  readonly filename: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly createdAt: string;
  readonly materializedAt: string | null;
}

/**
 * Approval lease for materializing staged content into the workspace tree.
 * The caller resolves the lease through the existing approval machinery.
 */
export interface AttachmentMaterializeLease {
  readonly granted: boolean;
}

export type AttachmentMaterializeResult =
  | { status: 'materialized'; targetPath: string; attachment: StagedAttachment }
  | { status: 'lease-denied'; attachment: StagedAttachment }
  | { status: 'not-found' };

export interface AttachmentStagingRuntime {
  /** Staging root; every workspace gets its own isolated subtree below it. */
  readonly rootDir: string;
  readonly now?: () => Date;
}

const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/u;

/**
 * Content-addressed, workspace-isolated attachment staging. Local-first: the
 * staging area is plain workspace filesystem; identical content is stored once
 * (hash-addressed) and materialization into the workspace tree requires an
 * explicit approval lease.
 */
export class AttachmentStagingService {
  private readonly rootDir: string;
  private readonly now: () => Date;

  constructor(runtime: AttachmentStagingRuntime) {
    this.rootDir = path.resolve(runtime.rootDir);
    this.now = runtime.now || (() => new Date());
  }

  public stage(workspaceId: string, filename: string, content: Uint8Array): StagedAttachment {
    this.assertWorkspaceId(workspaceId);
    const safeName = String(filename || 'attachment').trim() || 'attachment';
    const sha256 = createHash('sha256').update(content).digest('hex');
    const objectPath = this.objectPath(workspaceId, sha256);
    fs.mkdirSync(path.dirname(objectPath), { recursive: true });
    if (!fs.existsSync(objectPath)) {
      fs.writeFileSync(objectPath, content);
    }
    return this.upsertMetadata(workspaceId, {
      id: sha256,
      workspaceId,
      filename: safeName,
      sha256,
      sizeBytes: content.byteLength,
      createdAt: this.now().toISOString(),
      materializedAt: null,
    });
  }

  public list(workspaceId: string): StagedAttachment[] {
    this.assertWorkspaceId(workspaceId);
    const indexDir = this.indexDir(workspaceId);
    if (!fs.existsSync(indexDir)) {
      return [];
    }
    const attachments: StagedAttachment[] = [];
    for (const entry of fs.readdirSync(indexDir)) {
      if (!entry.endsWith('.json')) {
        continue;
      }
      const metadata = this.readMetadata(workspaceId, entry.slice(0, -'.json'.length));
      if (metadata) {
        attachments.push(metadata);
      }
    }
    return attachments.sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)));
  }

  public read(workspaceId: string, id: string): { attachment: StagedAttachment; content: Buffer } | null {
    this.assertWorkspaceId(workspaceId);
    const metadata = this.readMetadata(workspaceId, id);
    if (!metadata) {
      return null;
    }
    const objectPath = this.objectPath(workspaceId, metadata.sha256);
    if (!fs.existsSync(objectPath)) {
      return null;
    }
    return { attachment: metadata, content: fs.readFileSync(objectPath) };
  }

  public materialize(
    workspaceId: string,
    id: string,
    targetPath: string,
    lease: AttachmentMaterializeLease,
  ): AttachmentMaterializeResult {
    this.assertWorkspaceId(workspaceId);
    const metadata = this.readMetadata(workspaceId, id);
    if (!metadata) {
      return { status: 'not-found' };
    }
    if (lease.granted !== true) {
      return { status: 'lease-denied', attachment: metadata };
    }
    const objectPath = this.objectPath(workspaceId, metadata.sha256);
    const resolvedTarget = path.resolve(targetPath);
    fs.mkdirSync(path.dirname(resolvedTarget), { recursive: true });
    fs.copyFileSync(objectPath, resolvedTarget);
    const updated: StagedAttachment = { ...metadata, materializedAt: this.now().toISOString() };
    this.writeMetadata(workspaceId, updated);
    return { status: 'materialized', targetPath: resolvedTarget, attachment: updated };
  }

  /** Retention hook: expunges staged attachments that were never materialized and are older than maxAgeMs. */
  public purgeExpired(maxAgeMs: number): string[] {
    const purged: string[] = [];
    const cutoff = this.now().getTime() - Math.max(0, maxAgeMs);
    if (!fs.existsSync(this.rootDir)) {
      return purged;
    }
    for (const workspaceDir of fs.readdirSync(this.rootDir, { withFileTypes: true })) {
      if (!workspaceDir.isDirectory()) {
        continue;
      }
      const indexDir = this.indexDir(workspaceDir.name);
      if (!fs.existsSync(indexDir)) {
        continue;
      }
      for (const entry of fs.readdirSync(indexDir)) {
        if (!entry.endsWith('.json')) {
          continue;
        }
        const id = entry.slice(0, -'.json'.length);
        const metadata = this.readMetadata(workspaceDir.name, id);
        if (!metadata || metadata.materializedAt !== null) {
          continue;
        }
        if (Date.parse(metadata.createdAt) > cutoff) {
          continue;
        }
        const objectPath = this.objectPath(workspaceDir.name, metadata.sha256);
        if (fs.existsSync(objectPath)) {
          fs.rmSync(objectPath, { force: true });
        }
        fs.rmSync(path.join(indexDir, entry), { force: true });
        purged.push(metadata.id);
      }
    }
    return purged;
  }

  private upsertMetadata(workspaceId: string, next: StagedAttachment): StagedAttachment {
    const existing = this.readMetadata(workspaceId, next.id);
    const record: StagedAttachment = existing
      ? { ...next, createdAt: existing.createdAt, materializedAt: existing.materializedAt }
      : next;
    return this.writeMetadata(workspaceId, record);
  }

  /** Writes the final metadata record as given; used by stage (via merge) and by materialize (explicit update). */
  private writeMetadata(workspaceId: string, record: StagedAttachment): StagedAttachment {
    const indexDir = this.indexDir(workspaceId);
    fs.mkdirSync(indexDir, { recursive: true });
    const file = path.join(indexDir, `${record.id}.json`);
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(record, null, 2), 'utf8');
    fs.renameSync(temporary, file);
    return record;
  }

  private readMetadata(workspaceId: string, id: string): StagedAttachment | null {
    if (!ID_PATTERN.test(id)) {
      return null;
    }
    const file = path.join(this.indexDir(workspaceId), `${id}.json`);
    if (!fs.existsSync(file)) {
      return null;
    }
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8')) as StagedAttachment;
    } catch {
      return null;
    }
  }

  private indexDir(workspaceId: string): string {
    return path.join(this.rootDir, this.assertWorkspaceId(workspaceId), 'index');
  }

  private objectPath(workspaceId: string, sha256: string): string {
    return path.join(this.rootDir, workspaceId, 'objects', sha256.slice(0, 2), sha256);
  }

  private assertWorkspaceId(workspaceId: string): string {
    const normalized = String(workspaceId || '').trim();
    if (!ID_PATTERN.test(normalized)) {
      throw new TypeError('workspaceId is invalid.');
    }
    return normalized;
  }
}
