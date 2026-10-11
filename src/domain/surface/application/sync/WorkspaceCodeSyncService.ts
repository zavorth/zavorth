/**
 * WorkspaceCodeSyncService (PLANO-N Frente 3 - Studio Canvas).
 * Orchestrates sandboxed code writes and node-level compensatory rollbacks.
 *
 * Responsibilities:
 * - Evaluates every file write through SandboxedPathEnforcer from canonical barrel
 * - Bypasses disk I/O cleanly on ephemeral sessions (BLOCKED_EPHEMERAL -> BYPASSED_EPHEMERAL)
 * - Validates syntactic validity of content before writing (JSON parse, balanced markup/syntax)
 * - Throttles disk writes via DebouncedDiskSyncer (protecting SSD storage)
 * - Executes surgical node-level rollback (reverting single nodes without touching neighbors)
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
  safeParseCodeSyncRequest,
  safeParseCompensatorySnapshot,
} from '../contracts/sync/WorkspaceCodeSyncContract.js';
import {
  ArtifactTreeSchema,
  type ArtifactTree,
  type ArtifactNode,
} from '../contracts/artifact/ArtifactTreeContract.js';
import { DebouncedDiskSyncer } from '../../../../services/collab/HocuspocusCollabServer.js';

export interface WorkspaceCodeSyncServiceOptions {
  readonly enforcer: SandboxedPathEnforcer;
  readonly diskSyncer?: DebouncedDiskSyncer;
  readonly debounceMs?: number;
}

export interface SyncExecutionOptions {
  readonly immediate?: boolean;
}

export class WorkspaceCodeSyncService {
  private readonly enforcer: SandboxedPathEnforcer;
  private readonly diskSyncer: DebouncedDiskSyncer;

  public constructor(options: WorkspaceCodeSyncServiceOptions) {
    this.enforcer = options.enforcer;
    this.diskSyncer = options.diskSyncer ?? new DebouncedDiskSyncer(options.debounceMs ?? 750);
  }

  public getDiskSyncer(): DebouncedDiskSyncer {
    return this.diskSyncer;
  }

  /**
   * Synchronizes a targeted node modification to disk, checking sandbox containment
   * and capturing a node-level compensatory snapshot.
   */
  public async syncNodeChange(
    request: CodeSyncRequest,
    options?: SyncExecutionOptions,
  ): Promise<CodeSyncResult> {
    const parseResult = safeParseCodeSyncRequest(request);
    if (!parseResult.success || !parseResult.data) {
      return {
        success: false,
        status: 'INVALID_SYNTAX',
        error: parseResult.error || 'Invalid CodeSyncRequest structure.',
      };
    }

    const validReq = parseResult.data;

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

    // Read and parse target file
    let fileContent: string;
    try {
      fileContent = await fsp.readFile(resolvedPath, 'utf8');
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
    if (!isJson) {
      // Non-JSON files: validate syntax soundness before applying write
      const syntaxCheck = this.validateSyntax(fileContent, resolvedPath);
      if (!syntaxCheck.valid) {
        return {
          success: false,
          status: 'INVALID_SYNTAX',
          error: syntaxCheck.error || 'Target file contains invalid syntax.',
        };
      }
      // For standalone non-JSON code files, check validity
      return {
        success: false,
        status: 'INVALID_SYNTAX',
        error: 'Node-level targeted synchronization requires an authoritative structured AST/JSON document in Step 1.',
      };
    }

    // JSON file (authoritative AST document)
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(fileContent);
    } catch (err: unknown) {
      return {
        success: false,
        status: 'INVALID_SYNTAX',
        error: `Target JSON file is corrupted: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    // Check if it's an ArtifactTree or generic node collection
    const treeParse = ArtifactTreeSchema.safeParse(parsedJson);
    if (!treeParse.success) {
      return {
        success: false,
        status: 'INVALID_SYNTAX',
        error: `Target file does not match ArtifactTree schema: ${treeParse.error.message}`,
      };
    }

    const tree: ArtifactTree = treeParse.data;
    const targetNode = this.findNodeRecursive(tree.nodes, validReq.patch.nodeId);
    if (!targetNode) {
      return {
        success: false,
        status: 'TARGET_NOT_FOUND',
        error: `Target node "${validReq.patch.nodeId}" not found in ArtifactTree.`,
      };
    }

    // Capture compensatory snapshot before mutation if not already provided
    const compensatorySnapshot =
      validReq.compensatorySnapshot ??
      createCompensatorySnapshot(targetNode.nodeId, targetNode.content, targetNode.props);

    // Apply surgical mutation exclusively to the target node
    this.mutateNodeInPlace(targetNode, validReq.patch);

    // Validate updated tree
    const serializedTree = JSON.stringify(tree, null, 2);
    const syntaxVerify = this.validateSyntax(serializedTree, resolvedPath);
    if (!syntaxVerify.valid) {
      return {
        success: false,
        status: 'INVALID_SYNTAX',
        error: syntaxVerify.error || 'Mutated ArtifactTree produced invalid syntax.',
      };
    }

    const diffHash = createHash('sha256')
      .update(serializedTree)
      .digest('hex')
      .slice(0, 7);

    const bytesWritten = Buffer.byteLength(serializedTree, 'utf8');

    const syncKey = this.computeSyncKey(validReq.sessionId, resolvedPath);

    // Persist to disk (immediate or scheduled via DebouncedDiskSyncer)
    if (options?.immediate) {
      await fsp.mkdir(path.dirname(resolvedPath), { recursive: true });
      await fsp.writeFile(resolvedPath, serializedTree, 'utf8');
    } else {
      this.diskSyncer.schedule(syncKey, async () => {
        await fsp.mkdir(path.dirname(resolvedPath), { recursive: true });
        await fsp.writeFile(resolvedPath, serializedTree, 'utf8');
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
  }

  /**
   * Applies a surgical compensatory rollback to a single target node without
   * touching sibling or concurrent nodes in the tree.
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

    let fileContent: string;
    try {
      fileContent = await fsp.readFile(resolvedPath, 'utf8');
    } catch (err: unknown) {
      return {
        success: false,
        status: 'IO_ERROR',
        error: `Failed to read target file for rollback: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(fileContent);
    } catch (err: unknown) {
      return {
        success: false,
        status: 'INVALID_SYNTAX',
        error: `Corrupted file during rollback: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    const treeParse = ArtifactTreeSchema.safeParse(parsedJson);
    if (!treeParse.success) {
      return {
        success: false,
        status: 'INVALID_SYNTAX',
        error: `Target file is not a valid ArtifactTree: ${treeParse.error.message}`,
      };
    }

    const tree: ArtifactTree = treeParse.data;
    const targetNode = this.findNodeRecursive(tree.nodes, validSnapshot.nodeId);
    if (!targetNode) {
      return {
        success: false,
        status: 'TARGET_NOT_FOUND',
        error: `Target node "${validSnapshot.nodeId}" not found for rollback.`,
      };
    }

    // Surgical rollback: restore previous content & props exclusively on targetNode
    if (validSnapshot.previousContent !== undefined) {
      (targetNode as { content?: string }).content = validSnapshot.previousContent;
    }
    if (validSnapshot.previousProps !== undefined) {
      (targetNode as { props?: Record<string, unknown> }).props = validSnapshot.previousProps;
    }

    const serializedTree = JSON.stringify(tree, null, 2);
    const syntaxVerify = this.validateSyntax(serializedTree, resolvedPath);
    if (!syntaxVerify.valid) {
      return {
        success: false,
        status: 'INVALID_SYNTAX',
        error: syntaxVerify.error || 'Rollback produced invalid syntax.',
      };
    }

    const bytesWritten = Buffer.byteLength(serializedTree, 'utf8');

    if (options?.immediate) {
      await fsp.mkdir(path.dirname(resolvedPath), { recursive: true });
      await fsp.writeFile(resolvedPath, serializedTree, 'utf8');
    } else {
      const syncKey = this.computeSyncKey(sessionId, resolvedPath);
      this.diskSyncer.schedule(syncKey, async () => {
        await fsp.mkdir(path.dirname(resolvedPath), { recursive: true });
        await fsp.writeFile(resolvedPath, serializedTree, 'utf8');
      });
    }

    return {
      success: true,
      status: 'SYNCED',
      filePath: resolvedPath,
      diffHash: validSnapshot.diffHash,
      bytesWritten,
    };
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
      // Balanced bracket/parenthesis/brace checking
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
            i++; // skip escaped char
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
