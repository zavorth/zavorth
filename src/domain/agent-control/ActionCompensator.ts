/**
 * ActionCompensator — Fase W4 reversibility engine for the agent-control
 * subdomain: records the last disk-mutative action performed by the agent
 * for a session (path, create/modify/delete, pre-mutation snapshot) and
 * executes the matching compensating action atomically on demand
 * (takeWheel({ rollbackLastAction: true, sessionId })).
 *
 * Atomicity: content restores go through a temp file + rename so a crashed
 * compensation never leaves a half-written target. Zero external
 * dependencies (node:fs/promises only).
 */

import fsp from 'node:fs/promises';
import path from 'node:path';

export type DiskMutationKind = 'create' | 'modify' | 'delete';

/** Pre-mutation state captured before the agent touched the path. */
export interface DiskMutationSnapshot {
  existed: boolean;
  isDirectory: boolean;
  /** File content before the mutation (null for directories and nonexistent paths). */
  content: Buffer | null;
}

export interface DiskMutationRecord {
  sessionId: string;
  kind: DiskMutationKind;
  /** Absolute, normalized mutated path. */
  absolutePath: string;
  snapshot: DiskMutationSnapshot;
  recordedAt: string;
}

export type DiskCompensationAction =
  | 'none'
  | 'removed-created-file'
  | 'restored-content'
  | 'recreated-deleted-file'
  | 'recreated-deleted-directory';

export interface DiskCompensationResult {
  record: DiskMutationRecord | null;
  action: DiskCompensationAction;
}

export class ActionCompensator {
  /** Last mutative action per session (single slot — the rollback target). */
  private readonly lastMutations = new Map<string, DiskMutationRecord>();

  /**
   * Captures the pre-mutation state of a path and registers it as the
   * session's last mutative action. Call BEFORE performing the mutation.
   */
  async capturePreMutation(
    sessionId: string,
    kind: DiskMutationKind,
    absolutePath: string,
  ): Promise<DiskMutationRecord> {
    const normalized = path.resolve(absolutePath);
    let snapshot: DiskMutationSnapshot = { existed: false, isDirectory: false, content: null };
    const stat = await fsp.lstat(normalized).catch(() => null);
    if (stat) {
      snapshot = {
        existed: true,
        isDirectory: stat.isDirectory(),
        content: stat.isDirectory() ? null : await fsp.readFile(normalized).catch(() => null),
      };
    }
    const record: DiskMutationRecord = {
      sessionId,
      kind,
      absolutePath: normalized,
      snapshot,
      recordedAt: new Date().toISOString(),
    };
    this.lastMutations.set(sessionId, record);
    return record;
  }

  /** The session's last mutative action (null when none was recorded). */
  getLastMutation(sessionId: string): DiskMutationRecord | null {
    return this.lastMutations.get(sessionId) ?? null;
  }

  /**
   * Executes the compensating action for the session's last mutative action
   * and clears the slot. Idempotent when there is nothing to compensate.
   */
  async compensateLast(sessionId: string): Promise<DiskCompensationResult> {
    const record = this.lastMutations.get(sessionId) ?? null;
    if (!record) {
      return { record: null, action: 'none' };
    }
    this.lastMutations.delete(sessionId);

    if (record.kind === 'create') {
      // The path did not exist before: the compensating action is removal.
      if (record.snapshot.isDirectory) {
        await fsp.rm(record.absolutePath, { recursive: true, force: true }).catch(() => undefined);
        return { record, action: 'removed-created-file' };
      }
      await fsp.unlink(record.absolutePath).catch(() => undefined);
      return { record, action: 'removed-created-file' };
    }

    if (record.kind === 'modify') {
      if (record.snapshot.content !== null) {
        await this.atomicRestore(record.absolutePath, record.snapshot.content);
        return { record, action: 'restored-content' };
      }
      return { record, action: 'none' };
    }

    // kind === 'delete': bring the pre-mutation state back.
    if (record.snapshot.isDirectory) {
      await fsp.mkdir(record.absolutePath, { recursive: true });
      return { record, action: 'recreated-deleted-directory' };
    }
    if (record.snapshot.content !== null) {
      await this.atomicRestore(record.absolutePath, record.snapshot.content);
      return { record, action: 'recreated-deleted-file' };
    }
    return { record, action: 'none' };
  }

  /** Atomic content restore: temp file + rename over the target. */
  private async atomicRestore(target: string, content: Buffer): Promise<void> {
    const temp = `${target}.zavorth-compensation-${Date.now().toString(36)}`;
    await fsp.writeFile(temp, content);
    await fsp.rename(temp, target);
  }
}
