/**
 * WorkspaceCodeSyncService (PLANO-N Frente 3 - Studio Canvas).
 * Orchestrates sandboxed code writes, surgical JSX/AST patching, and node-level compensatory rollbacks.
 *
 * Responsibilities:
 * - Evaluates every file write through SandboxedPathEnforcer from canonical barrel
 * - Bypasses disk I/O cleanly on ephemeral sessions (BLOCKED_EPHEMERAL -> BYPASSED_EPHEMERAL)
 * - Surgical targeted JSX/TSX element patcher (preserves imports, hooks, types byte-for-byte)
 * - Validates syntactic validity of content before writing (JSON parse, balanced markup/syntax)
 * - Throttles disk writes via DebouncedDiskSyncer with in-memory staging (coalesces burst stress)
 * - Per-file FIFO queuing ensuring deterministic ordering during concurrent bursts
 * - Resilient Windows I/O with exponential backoff on EBUSY/EPERM/EACCES locks
 * - Race-condition safe rollback with cancellation of pending debounce timers
 * - Defensive security: blocks prototype pollution (__proto__, constructor, on*) and injection
 */

import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import {
  SandboxedPathEnforcer,
  type SandboxPathVerdict,
} from '../../../workspace/index.js';
import {
  type CodeSyncRequest,
  type CodeSyncResult,
  type CompensatoryNodeSnapshot,
  type NodePatchTarget,
  createCompensatorySnapshot,
  isSafePropertyKey,
  containsDangerousInjection,
  safeParseCodeSyncRequest,
  safeParseCompensatorySnapshot,
} from '../contracts/sync/WorkspaceCodeSyncContract.js';
import {
  ArtifactTreeSchema,
  type ArtifactTree,
  type ArtifactNode,
} from '../contracts/artifact/ArtifactTreeContract.js';
import { logger } from '../../../../logger.js';
export interface IDiskSyncerPort {
  schedule(key: string, syncFn: () => Promise<void> | void): void;
  flush(key: string): Promise<void>;
  cancel(key: string): void;
  destroy?(): void;
}

export class DefaultDebouncedDiskSyncer implements IDiskSyncerPort {
  private readonly pendingWrites = new Map<string, { timeout: NodeJS.Timeout; syncFn: () => Promise<void> | void }>();
  private readonly debounceMs: number;

  public constructor(debounceMs: number = 750) {
    this.debounceMs = Math.max(500, Math.min(debounceMs, 2000));
  }

  public schedule(key: string, syncFn: () => Promise<void> | void): void {
    const existing = this.pendingWrites.get(key);
    if (existing) {
      clearTimeout(existing.timeout);
    }

    const timeout = setTimeout(async () => {
      this.pendingWrites.delete(key);
      try {
        await syncFn();
      } catch (error) { logger.debug('Non-fatal write failure', error); }
    }, this.debounceMs);

    timeout.unref();
    this.pendingWrites.set(key, { timeout, syncFn });
  }

  public async flush(key: string): Promise<void> {
    const existing = this.pendingWrites.get(key);
    if (existing) {
      clearTimeout(existing.timeout);
      this.pendingWrites.delete(key);
      await existing.syncFn();
    }
  }

  public cancel(key: string): void {
    const existing = this.pendingWrites.get(key);
    if (existing) {
      clearTimeout(existing.timeout);
      this.pendingWrites.delete(key);
    }
  }

  public destroy(): void {
    for (const pending of this.pendingWrites.values()) {
      clearTimeout(pending.timeout);
    }
    this.pendingWrites.clear();
  }
}

export interface IFileSystemDriver {
  readFile(filePath: string, encoding: string): Promise<string>;
  writeFile(filePath: string, content: string, encoding: string): Promise<void>;
  mkdir(dirPath: string, options?: { recursive?: boolean }): Promise<void>;
}

export interface RetryOptions {
  readonly maxRetries?: number;
  readonly initialDelayMs?: number;
  readonly backoffMultiplier?: number;
}

export interface WorkspaceCodeSyncServiceOptions {
  readonly enforcer: SandboxedPathEnforcer;
  readonly diskSyncer?: IDiskSyncerPort;
  readonly debounceMs?: number;
  readonly retryOptions?: RetryOptions;
  readonly fsDriver?: IFileSystemDriver;
}

export interface SyncExecutionOptions {
  readonly immediate?: boolean;
}

const defaultFsDriver: IFileSystemDriver = {
  readFile: (filePath, encoding) => fsp.readFile(filePath, encoding as BufferEncoding),
  writeFile: (filePath, content, encoding) => fsp.writeFile(filePath, content, encoding as BufferEncoding),
  mkdir: async (dirPath, options) => {
    await fsp.mkdir(dirPath, options);
  },
};

export class WorkspaceCodeSyncService {
  private readonly enforcer: SandboxedPathEnforcer;
  private readonly diskSyncer: IDiskSyncerPort;
  private readonly retryOptions: RetryOptions;
  private readonly fs: IFileSystemDriver;

  /** In-memory buffer staging pending writes across debounce cycles to coalesce concurrent bursts */
  private readonly pendingBuffers = new Map<string, string>();

  /** Physical write count per resolved file path (for audit and stress testing verification) */
  private readonly physicalWriteCounts = new Map<string, number>();

  /** Per-file FIFO serialization queues preventing in-memory race conditions on burst writes */
  private readonly fileQueues = new Map<string, Promise<unknown>>();

  public constructor(options: WorkspaceCodeSyncServiceOptions) {
    this.enforcer = options.enforcer;
    this.diskSyncer = options.diskSyncer ?? new DefaultDebouncedDiskSyncer(options.debounceMs ?? 750);
    this.retryOptions = options.retryOptions ?? {
      maxRetries: 5,
      initialDelayMs: 30,
      backoffMultiplier: 2,
    };
    this.fs = options.fsDriver ?? defaultFsDriver;
  }

  public getDiskSyncer(): IDiskSyncerPort {
    return this.diskSyncer;
  }

  /**
   * Returns the count of actual physical disk writes performed on a given file.
   */
  public getPhysicalWriteCount(filePath: string): number {
    const normalized = filePath.replace(/\\/g, '/');
    return this.physicalWriteCounts.get(normalized) ?? 0;
  }

  /**
   * Synchronizes a targeted node modification to disk, checking sandbox containment,
   * validating security constraints and capturing a node-level compensatory snapshot.
   */
  public async syncNodeChange(
    request: CodeSyncRequest,
    options?: SyncExecutionOptions,
  ): Promise<CodeSyncResult> {
    // 1. Prototype pollution and script injection defense
    const securityCheck = this.validateSecurityPayload(request.patch);
    if (!securityCheck.safe) {
      return {
        success: false,
        status: 'SECURITY_VIOLATION',
        error: securityCheck.error || 'Security constraint violated in patch.',
      };
    }

    // 2. Validate request schema
    const parseResult = safeParseCodeSyncRequest(request);
    if (!parseResult.success || !parseResult.data) {
      const isSecurityError =
        parseResult.error?.includes('Prohibited property key') ||
        parseResult.error?.includes('Prohibited content');
      return {
        success: false,
        status: isSecurityError ? 'SECURITY_VIOLATION' : 'INVALID_SYNTAX',
        error: parseResult.error || 'Invalid CodeSyncRequest structure.',
      };
    }

    const validReq = parseResult.data;
    const queueKey = `${validReq.sessionId}:${path.normalize(validReq.targetFile).replace(/\\/g, '/')}`;

    // 3. Execute file mutation in strict per-file FIFO queue to preserve deterministic ordering during bursts
    return this.runInFileQueue(queueKey, async () => {
      // Evaluate access through the canonical SandboxedPathEnforcer
      const verdict: SandboxPathVerdict = await this.enforcer.evaluate(
        validReq.sessionId,
        'write',
        validReq.targetFile,
      );

      if (verdict.verdict === 'BLOCKED_EPHEMERAL') {
        return {
          success: true,
          status: 'BYPASSED_EPHEMERAL',
          sessionId: validReq.sessionId,
          reason: verdict.reason,
        };
      }

      if (verdict.verdict !== 'ALLOWED') {
        return {
          success: false,
          status: 'BLOCKED_SECURITY',
          verdict,
          error: `Sandbox security check denied write: ${verdict.verdict}`,
        };
      }

      const resolvedPath = verdict.resolvedPath;

      let fileContent: string;
      try {
        fileContent =
          this.pendingBuffers.get(resolvedPath) ??
          (await this.readFileWithRetry(resolvedPath));
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        if (code === 'ENOENT') {
          return {
            success: false,
            status: 'TARGET_NOT_FOUND',
            error: `Target file not found at "${resolvedPath}".`,
          };
        }
        return {
          success: false,
          status: 'IO_ERROR',
          error: `Failed to read target file: ${err instanceof Error ? err.message : String(err)}`,
        };
      }

      const isJson = resolvedPath.toLowerCase().endsWith('.json');
      const isTsxOrJsx =
        resolvedPath.toLowerCase().endsWith('.tsx') ||
        resolvedPath.toLowerCase().endsWith('.jsx');

      let updatedContent: string;
      let compensatorySnapshot: CompensatoryNodeSnapshot;

      if (isJson) {
        const jsonResult = this.applyJsonNodePatch(fileContent, validReq.patch, validReq.compensatorySnapshot);
        if (!jsonResult.success || !jsonResult.updatedContent || !jsonResult.compensatorySnapshot) {
          const failureStatus = jsonResult.status === 'TARGET_NOT_FOUND' ? 'TARGET_NOT_FOUND' : 'INVALID_SYNTAX';
          return {
            success: false,
            status: failureStatus,
            error: jsonResult.error || 'Failed to apply JSON node patch.',
          };
        }
        updatedContent = jsonResult.updatedContent;
        compensatorySnapshot = jsonResult.compensatorySnapshot;
      } else if (isTsxOrJsx) {
        const jsxResult = this.applyJsxNodePatch(fileContent, validReq.patch, validReq.compensatorySnapshot);
        if (!jsxResult.success || !jsxResult.updatedContent || !jsxResult.compensatorySnapshot) {
          const failureStatus = jsxResult.status === 'TARGET_NOT_FOUND' ? 'TARGET_NOT_FOUND' : 'INVALID_SYNTAX';
          return {
            success: false,
            status: failureStatus,
            error: jsxResult.error || 'Failed to apply JSX node patch.',
          };
        }
        updatedContent = jsxResult.updatedContent;
        compensatorySnapshot = jsxResult.compensatorySnapshot;
      } else {
        return {
          success: false,
          status: 'INVALID_SYNTAX',
          error: `Unsupported file extension for node synchronization: "${path.extname(resolvedPath)}"`,
        };
      }

      // 5. Syntax validation of mutated document before persisting
      const syntaxVerify = this.validateSyntax(updatedContent, resolvedPath);
      if (!syntaxVerify.valid) {
        return {
          success: false,
          status: 'INVALID_SYNTAX',
          error: syntaxVerify.error || 'Mutated file produced invalid syntax.',
        };
      }

      const diffHash = createHash('sha256')
        .update(updatedContent)
        .digest('hex')
        .slice(0, 7);

      const bytesWritten = Buffer.byteLength(updatedContent, 'utf8');
      const syncKey = this.computeSyncKey(validReq.sessionId, resolvedPath);

      // 6. Update in-memory staging buffer
      this.pendingBuffers.set(resolvedPath, updatedContent);

      // 7. Persist to disk (immediate or scheduled via DebouncedDiskSyncer)
      if (options?.immediate) {
        this.diskSyncer.cancel(syncKey);
        await this.writeFileAtomicWithRetry(resolvedPath, updatedContent);
        this.pendingBuffers.delete(resolvedPath);
      } else {
        this.diskSyncer.schedule(syncKey, async () => {
          const stagedContent = this.pendingBuffers.get(resolvedPath);
          if (stagedContent !== undefined) {
            await this.writeFileAtomicWithRetry(resolvedPath, stagedContent);
            this.pendingBuffers.delete(resolvedPath);
          }
        });
      }

      return {
        success: true,
        status: 'SYNCED',
        filePath: resolvedPath,
        diffHash,
        bytesWritten,
        compensatorySnapshot,
        syncKey,
      };
    });
  }

  /**
   * Applies a surgical compensatory rollback to a single target node without
   * touching sibling or concurrent nodes in the file.
   * Cancels any pending scheduled debounce write to eliminate race conditions.
   */
  public async applyCompensatoryRollback(
    sessionId: string,
    targetFile: string,
    snapshot: CompensatoryNodeSnapshot,
    options?: SyncExecutionOptions,
  ): Promise<CodeSyncResult> {
    const parseResult = safeParseCompensatorySnapshot(snapshot);
    if (!parseResult.success || !parseResult.data) {
      return {
        success: false,
        status: 'INVALID_SYNTAX',
        error: parseResult.error || 'Invalid CompensatoryNodeSnapshot structure.',
      };
    }

    const validSnapshot = parseResult.data;
    const queueKey = `${sessionId}:${path.normalize(targetFile).replace(/\\/g, '/')}`;

    return this.runInFileQueue(queueKey, async () => {
      // Evaluate access through canonical SandboxedPathEnforcer
      const verdict = await this.enforcer.evaluate(sessionId, 'write', targetFile);

      if (verdict.verdict === 'BLOCKED_EPHEMERAL') {
        return {
          success: true,
          status: 'BYPASSED_EPHEMERAL',
          sessionId,
          reason: verdict.reason,
        };
      }

      if (verdict.verdict !== 'ALLOWED') {
        return {
          success: false,
          status: 'BLOCKED_SECURITY',
          verdict,
          error: `Sandbox security check denied rollback write: ${verdict.verdict}`,
        };
      }

      const resolvedPath = verdict.resolvedPath;
      const syncKey = this.computeSyncKey(sessionId, resolvedPath);

      // CRITICAL RACE CONDITION GUARD: Cancel any pending debounced writes for this file immediately
      this.diskSyncer.cancel(syncKey);

      let fileContent: string;
      try {
        fileContent =
          this.pendingBuffers.get(resolvedPath) ??
          (await this.readFileWithRetry(resolvedPath));
      } catch (err: unknown) {
        return {
          success: false,
          status: 'IO_ERROR',
          error: `Failed to read target file for rollback: ${err instanceof Error ? err.message : String(err)}`,
        };
      }

      const isJson = resolvedPath.toLowerCase().endsWith('.json');
      const isTsxOrJsx =
        resolvedPath.toLowerCase().endsWith('.tsx') ||
        resolvedPath.toLowerCase().endsWith('.jsx');

      let restoredContent: string;

      if (isJson) {
        const rollbackResult = this.rollbackJsonNode(fileContent, validSnapshot);
        if (!rollbackResult.success || !rollbackResult.restoredContent) {
          const failureStatus = rollbackResult.status === 'TARGET_NOT_FOUND' ? 'TARGET_NOT_FOUND' : 'INVALID_SYNTAX';
          return {
            success: false,
            status: failureStatus,
            error: rollbackResult.error || 'Failed to rollback JSON node.',
          };
        }
        restoredContent = rollbackResult.restoredContent;
      } else if (isTsxOrJsx) {
        const rollbackResult = this.rollbackJsxNode(fileContent, validSnapshot);
        if (!rollbackResult.success || !rollbackResult.restoredContent) {
          const failureStatus = rollbackResult.status === 'TARGET_NOT_FOUND' ? 'TARGET_NOT_FOUND' : 'INVALID_SYNTAX';
          return {
            success: false,
            status: failureStatus,
            error: rollbackResult.error || 'Failed to rollback JSX node.',
          };
        }
        restoredContent = rollbackResult.restoredContent;
      } else {
        return {
          success: false,
          status: 'INVALID_SYNTAX',
          error: `Unsupported file extension for rollback: "${path.extname(resolvedPath)}"`,
        };
      }

      const syntaxVerify = this.validateSyntax(restoredContent, resolvedPath);
      if (!syntaxVerify.valid) {
        return {
          success: false,
          status: 'INVALID_SYNTAX',
          error: syntaxVerify.error || 'Rollback produced invalid syntax.',
        };
      }

      const bytesWritten = Buffer.byteLength(restoredContent, 'utf8');

      // Update staging buffer with restored content
      this.pendingBuffers.set(resolvedPath, restoredContent);

      if (options?.immediate) {
        await this.writeFileAtomicWithRetry(resolvedPath, restoredContent);
        this.pendingBuffers.delete(resolvedPath);
      } else {
        this.diskSyncer.schedule(syncKey, async () => {
          const staged = this.pendingBuffers.get(resolvedPath);
          if (staged !== undefined) {
            await this.writeFileAtomicWithRetry(resolvedPath, staged);
            this.pendingBuffers.delete(resolvedPath);
          }
        });
      }

      return {
        success: true,
        status: 'SYNCED',
        filePath: resolvedPath,
        diffHash: validSnapshot.diffHash,
        bytesWritten,
      };
    });
  }

  /**
   * Explicitly cancels any pending scheduled writes for a session and target file.
   */
  public async cancelPending(sessionId: string, targetFile: string): Promise<void> {
    const verdict = await this.enforcer.evaluate(sessionId, 'write', targetFile);
    if (verdict.verdict === 'ALLOWED') {
      const syncKey = this.computeSyncKey(sessionId, verdict.resolvedPath);
      this.diskSyncer.cancel(syncKey);
      this.pendingBuffers.delete(verdict.resolvedPath);
    }
  }

  /**
   * Validates syntactic validity of content before disk write.
   */
  public validateSyntax(content: string, filePath: string): { valid: boolean; error?: string } {
    if (!content || typeof content !== 'string') {
      return { valid: false, error: 'Content must be a non-empty string.' };
    }

    const ext = path.extname(filePath).toLowerCase();

    if (ext === '.json') {
      try {
        JSON.parse(content);
        return { valid: true };
      } catch (err: unknown) {
        return { valid: false, error: `Invalid JSON syntax: ${err instanceof Error ? err.message : String(err)}` };
      }
    }

    if (ext === '.tsx' || ext === '.jsx' || ext === '.ts' || ext === '.js') {
      const stack: string[] = [];
      let inString: string | null = null;
      let inLineComment = false;
      let inBlockComment = false;

      for (let i = 0; i < content.length; i++) {
        const char = content[i];
        const nextChar = content[i + 1];

        if (inLineComment) {
          if (char === '\n') inLineComment = false;
          continue;
        }

        if (inBlockComment) {
          if (char === '*' && nextChar === '/') {
            inBlockComment = false;
            i++;
          }
          continue;
        }

        if (inString) {
          if (char === '\\') {
            i++;
            continue;
          }
          if (char === inString) {
            inString = null;
          }
          continue;
        }

        if (char === '/' && nextChar === '/') {
          inLineComment = true;
          i++;
          continue;
        }

        if (char === '/' && nextChar === '*') {
          inBlockComment = true;
          i++;
          continue;
        }

        if (char === '"' || char === "'" || char === '`') {
          inString = char;
          continue;
        }

        if (char === '{' || char === '(' || char === '[') {
          stack.push(char);
        } else if (char === '}') {
          if (stack.pop() !== '{') return { valid: false, error: 'Mismatched brace "}".' };
        } else if (char === ')') {
          if (stack.pop() !== '(') return { valid: false, error: 'Mismatched parenthesis ")".' };
        } else if (char === ']') {
          if (stack.pop() !== '[') return { valid: false, error: 'Mismatched bracket "]".' };
        }
      }

      if (inString) return { valid: false, error: `Unterminated string literal (${inString}).` };
      if (inBlockComment) return { valid: false, error: 'Unterminated block comment.' };
      if (stack.length > 0) return { valid: false, error: `Unclosed delimiters: ${stack.join(', ')}` };

      return { valid: true };
    }

    if (ext === '.html' || ext === '.htm') {
      if (!content.includes('<') || !content.includes('>')) {
        return { valid: false, error: 'HTML file must contain valid markup tags.' };
      }
      return { valid: true };
    }

    return { valid: true };
  }

  /**
   * Computes a canonical sync key for DebouncedDiskSyncer.
   */
  public computeSyncKey(sessionId: string, filePath: string): string {
    const normalized = filePath.replace(/\\/g, '/');
    return `sync:${sessionId}:${normalized}`;
  }

  /**
   * Flushes any pending debounced writes for a given sync key or session+targetFile.
   */
  public async flush(sessionIdOrKey: string, targetFile?: string): Promise<void> {
    if (targetFile) {
      const verdict = await this.enforcer.evaluate(sessionIdOrKey, 'write', targetFile);
      if (verdict.verdict === 'ALLOWED') {
        const key = this.computeSyncKey(sessionIdOrKey, verdict.resolvedPath);
        await this.diskSyncer.flush(key);
        return;
      }
    }
    await this.diskSyncer.flush(sessionIdOrKey);
  }

  // --- Internal Serialization Queue ---

  private async runInFileQueue<T>(filePath: string, fn: () => Promise<T>): Promise<T> {
    const normalized = filePath.replace(/\\/g, '/');
    const previousQueue = this.fileQueues.get(normalized) || Promise.resolve();
    let result!: T;

    const nextQueue = previousQueue
      .catch(() => {})
      .then(async () => {
        result = await fn();
      });

    this.fileQueues.set(normalized, nextQueue);
    await nextQueue;
    return result;
  }

  // --- Internal Security Defense ---

  private validateSecurityPayload(patch: NodePatchTarget): { safe: boolean; error?: string } {
    if (patch.props) {
      if (
        Object.prototype.hasOwnProperty.call(patch.props, '__proto__') ||
        Object.getOwnPropertyNames(patch.props).includes('__proto__') ||
        (Object.getPrototypeOf(patch.props) !== Object.prototype && Object.getPrototypeOf(patch.props) !== null)
      ) {
        return {
          safe: false,
          error: 'Security violation: Prohibited property key "__proto__" (prototype pollution detected).',
        };
      }

      for (const key of Object.keys(patch.props)) {
        if (!isSafePropertyKey(key)) {
          return {
            safe: false,
            error: `Security violation: Prohibited property key "${key}" (prototype pollution or event handler attribute).`,
          };
        }
      }
    }

    if (patch.content && containsDangerousInjection(patch.content)) {
      return {
        safe: false,
        error: 'Security violation: Dangerous script injection payload or unsafe executable URI detected in content.',
      };
    }

    return { safe: true };
  }

  // --- Internal JSON / ArtifactTree Patching ---

  private applyJsonNodePatch(
    rawContent: string,
    patch: NodePatchTarget,
    customSnapshot?: CompensatoryNodeSnapshot,
  ): {
    success: boolean;
    updatedContent?: string;
    compensatorySnapshot?: CompensatoryNodeSnapshot;
    status?: 'TARGET_NOT_FOUND' | 'INVALID_SYNTAX';
    error?: string;
  } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawContent);
    } catch {
      return { success: false, status: 'INVALID_SYNTAX', error: 'Target JSON file is corrupted.' };
    }

    const treeParse = ArtifactTreeSchema.safeParse(parsed);
    if (!treeParse.success) {
      return {
        success: false,
        status: 'INVALID_SYNTAX',
        error: `Target file does not match ArtifactTree schema: ${treeParse.error.message}`,
      };
    }

    const tree = treeParse.data;
    const targetNode = this.findNodeRecursive(tree.nodes, patch.nodeId);
    if (!targetNode) {
      return {
        success: false,
        status: 'TARGET_NOT_FOUND',
        error: `Target node "${patch.nodeId}" not found in ArtifactTree.`,
      };
    }

    const compensatorySnapshot =
      customSnapshot ??
      createCompensatorySnapshot(targetNode.nodeId, targetNode.content, targetNode.props);

    this.mutateNodeInPlace(targetNode, patch);

    const updatedContent = JSON.stringify(tree, null, 2);
    return { success: true, updatedContent, compensatorySnapshot };
  }

  private rollbackJsonNode(
    rawContent: string,
    snapshot: CompensatoryNodeSnapshot,
  ): { success: boolean; restoredContent?: string; status?: 'TARGET_NOT_FOUND' | 'INVALID_SYNTAX'; error?: string } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawContent);
    } catch {
      return { success: false, status: 'INVALID_SYNTAX', error: 'Corrupted JSON file during rollback.' };
    }

    const treeParse = ArtifactTreeSchema.safeParse(parsed);
    if (!treeParse.success) {
      return {
        success: false,
        status: 'INVALID_SYNTAX',
        error: `Target file is not a valid ArtifactTree: ${treeParse.error.message}`,
      };
    }

    const tree = treeParse.data;
    const targetNode = this.findNodeRecursive(tree.nodes, snapshot.nodeId);
    if (!targetNode) {
      return {
        success: false,
        status: 'TARGET_NOT_FOUND',
        error: `Target node "${snapshot.nodeId}" not found for rollback.`,
      };
    }

    if (snapshot.previousContent !== undefined) {
      (targetNode as { content?: string }).content = snapshot.previousContent;
    }
    if (snapshot.previousProps !== undefined) {
      (targetNode as { props?: Record<string, unknown> }).props = snapshot.previousProps;
    }

    return { success: true, restoredContent: JSON.stringify(tree, null, 2) };
  }

  // --- Internal Real .tsx / .jsx Surgical Patching ---

  public applyJsxNodePatch(
    sourceCode: string,
    patch: NodePatchTarget,
    customSnapshot?: CompensatoryNodeSnapshot,
  ): {
    success: boolean;
    updatedContent?: string;
    compensatorySnapshot?: CompensatoryNodeSnapshot;
    status?: 'TARGET_NOT_FOUND' | 'INVALID_SYNTAX';
    error?: string;
  } {
    const range = this.findJsxElementRange(sourceCode, patch.nodeId);
    if (!range) {
      return {
        success: false,
        status: 'TARGET_NOT_FOUND',
        error: `Target node with id "${patch.nodeId}" not found in JSX/TSX document.`,
      };
    }

    const compensatorySnapshot =
      customSnapshot ??
      createCompensatorySnapshot(patch.nodeId, range.innerContent, range.props);

    let newElement: string;
    if (range.isSelfClosing) {
      const updatedProps = { ...range.props, ...(patch.props || {}) };
      const propsStr = this.serializeJsxProps(updatedProps, patch.nodeId);
      newElement = `<${range.tagName} ${propsStr} />`;
    } else {
      const updatedProps = { ...range.props, ...(patch.props || {}) };
      const propsStr = this.serializeJsxProps(updatedProps, patch.nodeId);
      const newInner = patch.content !== undefined ? patch.content : range.innerContent;
      newElement = `<${range.tagName} ${propsStr}>${newInner}</${range.tagName}>`;
    }

    // Replace ONLY the range of the target element, preserving 100% of the rest of the file
    const updatedContent =
      sourceCode.slice(0, range.startIndex) +
      newElement +
      sourceCode.slice(range.endIndex);

    return { success: true, updatedContent, compensatorySnapshot };
  }

  public rollbackJsxNode(
    sourceCode: string,
    snapshot: CompensatoryNodeSnapshot,
  ): { success: boolean; restoredContent?: string; status?: 'TARGET_NOT_FOUND' | 'INVALID_SYNTAX'; error?: string } {
    const range = this.findJsxElementRange(sourceCode, snapshot.nodeId);
    if (!range) {
      return {
        success: false,
        status: 'TARGET_NOT_FOUND',
        error: `Target node "${snapshot.nodeId}" not found in JSX/TSX for rollback.`,
      };
    }

    let restoredElement: string;
    const restoredProps = (snapshot.previousProps as Record<string, unknown>) || range.props;
    const propsStr = this.serializeJsxProps(restoredProps, snapshot.nodeId);

    if (range.isSelfClosing) {
      restoredElement = `<${range.tagName} ${propsStr} />`;
    } else {
      const restoredInner = snapshot.previousContent !== undefined ? snapshot.previousContent : range.innerContent;
      restoredElement = `<${range.tagName} ${propsStr}>${restoredInner}</${range.tagName}>`;
    }

    const restoredContent =
      sourceCode.slice(0, range.startIndex) +
      restoredElement +
      sourceCode.slice(range.endIndex);

    return { success: true, restoredContent };
  }

  private findJsxElementRange(
    source: string,
    nodeId: string,
  ): {
    startIndex: number;
    endIndex: number;
    tagName: string;
    isSelfClosing: boolean;
    innerContent: string;
    props: Record<string, unknown>;
  } | null {
    const escaped = nodeId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const attrRegex = new RegExp(`(?:data-zv-node-id|id|data-testid)\\s*=\\s*["'{]${escaped}["'}]`, 'i');
    const attrMatch = attrRegex.exec(source);
    if (!attrMatch) return null;

    const attrIndex = attrMatch.index;

    // Search backwards for the '<' opening the tag
    let tagStartIndex = -1;
    for (let i = attrIndex - 1; i >= 0; i--) {
      if (source[i] === '<' && source[i + 1] !== '/' && source[i + 1] !== '!') {
        tagStartIndex = i;
        break;
      }
    }
    if (tagStartIndex === -1) return null;

    const nameMatch = source.slice(tagStartIndex + 1).match(/^[a-zA-Z0-9_$.-]+/);
    if (!nameMatch) return null;
    const tagName = nameMatch[0];

    // Find the end of opening tag '>'
    let inString: string | null = null;
    let openTagEndIndex = -1;
    for (let i = tagStartIndex + 1; i < source.length; i++) {
      const char = source[i];
      if (inString) {
        if (char === inString) inString = null;
        continue;
      }
      if (char === '"' || char === "'" || char === '`') {
        inString = char;
        continue;
      }
      if (char === '>') {
        openTagEndIndex = i + 1;
        break;
      }
    }
    if (openTagEndIndex === -1) return null;

    const openTagSubstr = source.slice(tagStartIndex, openTagEndIndex);
    const isSelfClosing = openTagSubstr.trimEnd().endsWith('/>');
    const props = this.parseJsxProps(openTagSubstr);

    if (isSelfClosing) {
      return {
        startIndex: tagStartIndex,
        endIndex: openTagEndIndex,
        tagName,
        isSelfClosing: true,
        innerContent: '',
        props,
      };
    }

    const closeTagStr = `</${tagName}>`;
    let depth = 1;
    let searchPos = openTagEndIndex;
    let closeTagStartIndex = -1;

    while (depth > 0 && searchPos < source.length) {
      const nextOpen = source.indexOf(`<${tagName}`, searchPos);
      const nextClose = source.indexOf(closeTagStr, searchPos);

      if (nextClose === -1) break;

      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth++;
        searchPos = nextOpen + tagName.length + 1;
      } else {
        depth--;
        if (depth === 0) {
          closeTagStartIndex = nextClose;
          break;
        }
        searchPos = nextClose + closeTagStr.length;
      }
    }

    if (closeTagStartIndex === -1) return null;

    const tagEndIndex = closeTagStartIndex + closeTagStr.length;
    const innerContent = source.slice(openTagEndIndex, closeTagStartIndex);

    return {
      startIndex: tagStartIndex,
      endIndex: tagEndIndex,
      tagName,
      isSelfClosing: false,
      innerContent,
      props,
    };
  }

  private parseJsxProps(openTagStr: string): Record<string, unknown> {
    const props: Record<string, unknown> = {};
    const propRegex = /([a-zA-Z0-9_-]+)\s*=\s*(?:["']([^"']*)["']|\{([^}]+)\})/g;
    let match: RegExpExecArray | null;
    while ((match = propRegex.exec(openTagStr)) !== null) {
      const key = match[1]!;
      const val = match[2] !== undefined ? match[2] : match[3];
      if (key !== 'data-zv-node-id' && key !== 'id' && key !== 'data-testid') {
        props[key] = val;
      }
    }
    return props;
  }

  private serializeJsxProps(props: Record<string, unknown>, nodeId: string): string {
    const parts = [`data-zv-node-id="${nodeId}"`];
    for (const [key, value] of Object.entries(props)) {
      if (key === 'data-zv-node-id') continue;
      if (typeof value === 'boolean') {
        if (value) parts.push(key);
      } else if (typeof value === 'number') {
        parts.push(`${key}={${value}}`);
      } else if (typeof value === 'string') {
        parts.push(`${key}="${value}"`);
      } else if (value !== null && value !== undefined) {
        parts.push(`${key}={${JSON.stringify(value)}}`);
      }
    }
    return parts.join(' ');
  }

  // --- Resilient File I/O with Windows File Lock Retry ---

  private async readFileWithRetry(filePath: string): Promise<string> {
    let delay = this.retryOptions.initialDelayMs ?? 30;
    const maxRetries = this.retryOptions.maxRetries ?? 5;
    const multiplier = this.retryOptions.backoffMultiplier ?? 2;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await this.fs.readFile(filePath, 'utf8');
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        const isLock = code === 'EBUSY' || code === 'EPERM' || code === 'EACCES';
        if (isLock && attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, delay));
          delay *= multiplier;
          continue;
        }
        throw err;
      }
    }
    throw new Error(`Failed to read file after retries: ${filePath}`);
  }

  private async writeFileAtomicWithRetry(filePath: string, content: string): Promise<void> {
    const dir = path.dirname(filePath);
    await this.fs.mkdir(dir, { recursive: true });

    let delay = this.retryOptions.initialDelayMs ?? 30;
    const maxRetries = this.retryOptions.maxRetries ?? 5;
    const multiplier = this.retryOptions.backoffMultiplier ?? 2;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        await this.fs.writeFile(filePath, content, 'utf8');
        const normalized = filePath.replace(/\\/g, '/');
        const currentCount = this.physicalWriteCounts.get(normalized) ?? 0;
        this.physicalWriteCounts.set(normalized, currentCount + 1);
        return;
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        const isLock = code === 'EBUSY' || code === 'EPERM' || code === 'EACCES';
        if (isLock && attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, delay));
          delay *= multiplier;
          continue;
        }
        throw err;
      }
    }
  }

  private findNodeRecursive(nodes: ArtifactNode[] | readonly ArtifactNode[], nodeId: string): ArtifactNode | null {
    for (const node of nodes) {
      if (node.nodeId === nodeId) {
        return node as ArtifactNode;
      }
      if (node.children && node.children.length > 0) {
        const found = this.findNodeRecursive(node.children, nodeId);
        if (found) return found;
      }
    }
    return null;
  }

  private mutateNodeInPlace(node: ArtifactNode, patch: NodePatchTarget): void {
    if (patch.content !== undefined) {
      (node as { content?: string }).content = patch.content;
    }
    if (patch.props !== undefined) {
      (node as { props?: Record<string, unknown> }).props = {
        ...(node.props ?? {}),
        ...patch.props,
      };
    }
  }
}
