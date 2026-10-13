/**
 * ActionCompensator — G9.5 reversibility engine for the agent-control
 * subdomain: records disk-mutative actions performed by the agent for a
 * session in a LIFO stack (up to 50, mirroring the event RingBuffer) and
 * executes compensating actions atomically on demand.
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

export const MAX_COMPENSATION_STACK = 50;

export class ActionCompensator {
  /** LIFO stack of mutations per session (most recent last, max 50). */
  private readonly stacks = new Map<string, DiskMutationRecord[]>();

  /**
   * Captures the pre-mutation state of a path and pushes it onto the
   * session's compensation stack. Call BEFORE performing the mutation.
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
    let stack = this.stacks.get(sessionId);
    if (!stack) {
      stack = [];
      this.stacks.set(sessionId, stack);
    }
    stack.push(record);
    if (stack.length > MAX_COMPENSATION_STACK) {
      stack.shift();
    }
    return record;
  }

  /** The most recent mutative action for a session (null when none). */
  getLastMutation(sessionId: string): DiskMutationRecord | null {
    const stack = this.stacks.get(sessionId);
    return stack && stack.length > 0 ? stack[stack.length - 1] ?? null : null;
  }

  /** Number of pending compensations for a session. */
  pendingCount(sessionId: string): number {
    return this.stacks.get(sessionId)?.length ?? 0;
  }

  /**
   * Executes the compensating action for the session's most recent
   * mutative action (pop). Idempotent when nothing is pending.
   */
  async compensateLast(sessionId: string): Promise<DiskCompensationResult> {
    const stack = this.stacks.get(sessionId);
    if (!stack || stack.length === 0) {
      return { record: null, action: 'none' };
    }
    const record = stack.pop();
    if (!record) {
      return { record: null, action: 'none' };
    }
    const action = await this.compensateOne(record);
    return { record, action };
  }

  /**
   * Executes compensating actions for ALL pending mutations in reverse
   * order (LIFO — the most recent mutation is undone first so a file
   * created inside a since-deleted directory doesn't cause ENOENT).
   * Returns the total number of compensations executed.
   */
  async compensateAll(sessionId: string): Promise<number> {
    const stack = this.stacks.get(sessionId);
    if (!stack) return 0;
    let count = 0;
    while (stack.length > 0) {
      const record = stack.pop();
      if (!record) continue;
      await this.compensateOne(record);
      count += 1;
    }
    return count;
  }

  /** Removes all pending compensations without executing them. */
  discardAll(sessionId: string): void {
    this.stacks.delete(sessionId);
  }

  private async compensateOne(record: DiskMutationRecord): Promise<DiskCompensationAction> {
    if (record.kind === 'create') {
      if (record.snapshot.isDirectory) {
        await fsp.rm(record.absolutePath, { recursive: true, force: true }).catch(() => undefined);
        return 'removed-created-file';
      }
      await fsp.unlink(record.absolutePath).catch(() => undefined);
      return 'removed-created-file';
    }
    if (record.kind === 'modify') {
      if (record.snapshot.content !== null) {
        await this.atomicRestore(record.absolutePath, record.snapshot.content);
        return 'restored-content';
      }
      return 'none';
    }
    if (record.snapshot.isDirectory) {
      await fsp.mkdir(record.absolutePath, { recursive: true });
      return 'recreated-deleted-directory';
    }
    if (record.snapshot.content !== null) {
      await this.atomicRestore(record.absolutePath, record.snapshot.content);
      return 'recreated-deleted-file';
    }
    return 'none';
  }

  /** Atomic content restore: temp file + rename over the target. */
  private async atomicRestore(target: string, content: Buffer): Promise<void> {
    const temp = `${target}.zavorth-compensation-${Date.now().toString(36)}`;
    await fsp.writeFile(temp, content);
    await fsp.rename(temp, target);
  }
}
