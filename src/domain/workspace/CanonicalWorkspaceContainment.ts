/**
 * CanonicalWorkspaceContainment — THE single path containment primitive for
 * the workspace domain (Fase W1). Unifies what was previously fragmented
 * across WorkspaceResolver.ensurePathInsideWorkspace, WorkspacePathGuard,
 * WorkspaceFsPolicy and 20+ ad hoc path.relative copies:
 *
 * - Cross-platform normalization (win32 case-insensitive comparison).
 * - Lexical containment (path.relative based, traversal-proof).
 * - Realpath resolution (fs/promises) catching symlink/junction escapes,
 *   including escapes through the nearest existing ancestor for
 *   not-yet-created targets.
 * - Composable blocklist policies (PathBlocklist).
 * - Escape protocol: outside-root paths are never silently denied or
 *   allowed — they are classified as OUTSIDE_WORKSPACE_ESCAPE with a
 *   HITL-ready approval payload (Ed25519 receipt handled by the barrier in
 *   Fase W3; the digest formula matches AgentTurnControl.computeDigest).
 *
 * Zero domain-to-domain imports. Native primitives only.
 */

import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  PathBlocklist,
  sensitiveCredentialsBlocklist,
  vcsMetadataBlocklist,
} from './PathBlocklist.js';
import type {
  BoundWorkspace,
  WorkspaceAccessRequest,
  WorkspaceAccessVerdict,
  WorkspaceBinding,
  WorkspaceEscapePayload,
  WorkspaceEscapeReason,
} from './types.js';

/** Default blocklist: credentials + VCS metadata (composable by callers). */
export function standardWorkspaceBlocklist(): PathBlocklist {
  return sensitiveCredentialsBlocklist().concat(vcsMetadataBlocklist());
}

/** Normalizes to an absolute path with forward slashes. */
export function normalizePath(target: string): string {
  return path.resolve(target).replace(/\\/g, '/');
}

/** Normalizes for cross-platform comparison (case-insensitive on win32). */
export function normalizeForComparison(target: string): string {
  const normalized = path.normalize(path.resolve(target));
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

/** Lexical containment check (no filesystem access). */
export function isInsideRoot(rootPath: string, targetPath: string): boolean {
  const base = normalizeForComparison(rootPath);
  const target = normalizeForComparison(targetPath);
  const relative = path.relative(base, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/** Rejects filesystem roots that must never be bound as a workspace. */
export function isDangerousRoot(rootPath: string): boolean {
  const normalized = normalizePath(rootPath).toLowerCase();
  return (
    /^[a-z]:\/$/.test(normalized) ||
    normalized === '/' ||
    normalized === 'c:/windows' ||
    normalized === 'c:/windows/system32'
  );
}

export interface CanonicalWorkspaceContainmentOptions {
  blocklist?: PathBlocklist;
  /** Disable realpath resolution (pure lexical mode); default false. */
  skipSymlinkResolution?: boolean;
}

interface ResolvedRealPath {
  /** realpath of the target or of its nearest existing ancestor. */
  real: string;
  /** True when the realpath belongs to an ancestor (target does not exist yet). */
  anchoredToAncestor: boolean;
}

/**
 * Resolves the realpath of a target. When the target does not exist (write
 * candidates), walks up to the nearest existing ancestor — a symlinked
 * ancestor is just as much an escape as a symlinked target.
 */
async function resolveRealPath(targetAbsolute: string): Promise<ResolvedRealPath> {
  try {
    return { real: normalizePath(await fsp.realpath(targetAbsolute)), anchoredToAncestor: false };
  } catch {
    let cursor = path.dirname(targetAbsolute);
    while (true) {
      try {
        return { real: normalizePath(await fsp.realpath(cursor)), anchoredToAncestor: true };
      } catch {
        const parent = path.dirname(cursor);
        if (parent === cursor) {
          // Reached the filesystem root without a resolvable anchor.
          return { real: normalizePath(targetAbsolute), anchoredToAncestor: true };
        }
        cursor = parent;
      }
    }
  }
}

export class CanonicalWorkspaceContainment {
  private readonly blocklist: PathBlocklist;
  private readonly skipSymlinkResolution: boolean;

  constructor(options: CanonicalWorkspaceContainmentOptions = {}) {
    this.blocklist = options.blocklist ?? standardWorkspaceBlocklist();
    this.skipSymlinkResolution = options.skipSymlinkResolution ?? false;
  }

  /**
   * Full evaluation of an access request against a session binding.
   * Fail-closed: ephemeral blocks everything; unbound sessions are refused;
   * escapes produce a HITL payload; only clean inside-root paths pass.
   */
  async evaluate(
    sessionId: string,
    binding: WorkspaceBinding | null,
    request: WorkspaceAccessRequest,
  ): Promise<WorkspaceAccessVerdict> {
    if (!binding) {
      return { verdict: 'SESSION_NOT_BOUND', sessionId };
    }
    if (binding.mode === 'ephemeral') {
      return {
        verdict: 'BLOCKED_EPHEMERAL',
        reason: `Session "${sessionId}" is ephemeral (conversation-only): "${request.operation}" would touch the filesystem, which is structurally forbidden.`,
      };
    }
    return this.evaluateBound(sessionId, binding, request);
  }

  private async evaluateBound(
    sessionId: string,
    binding: BoundWorkspace,
    request: WorkspaceAccessRequest,
  ): Promise<WorkspaceAccessVerdict> {
    const rootPath = normalizePath(binding.rootPath);
    const targetInput = request.targetPath ?? request.cwd;

    // Command operations without any path candidate carry no filesystem
    // constraint at this layer (command caging lands in Fase W3).
    if (targetInput === undefined) {
      return { verdict: 'ALLOWED', rootPath, workspaceId: binding.workspaceId, resolvedPath: rootPath };
    }

    const resolvedPath = this.resolveLexical(rootPath, targetInput);

    // 1. Lexical containment (fast fail, no fs access).
    if (!isInsideRoot(rootPath, resolvedPath)) {
      const reason: WorkspaceEscapeReason = path.isAbsolute(targetInput) || /^[A-Za-z]:[\\/]/.test(targetInput)
        ? 'ABSOLUTE_OUTSIDE'
        : 'PATH_TRAVERSAL';
      return this.escapePayload(sessionId, binding, request, targetInput, resolvedPath, reason);
    }

    // 2. Symlink/junction escape: realpath of target (or nearest existing
    //    ancestor) must remain inside the root.
    if (!this.skipSymlinkResolution) {
      const resolved = await resolveRealPath(resolvedPath);
      if (!isInsideRoot(rootPath, resolved.real)) {
        return this.escapePayload(sessionId, binding, request, targetInput, resolved.real, 'SYMLINK_ESCAPE');
      }
    }

    // 3. Blocklist policy on the final path.
    const relativePosix = path.relative(rootPath, resolvedPath).replace(/\\/g, '/');
    const ruleId = this.blocklist.evaluate(relativePosix, resolvedPath);
    if (ruleId !== null) {
      return { verdict: 'BLOCKED_BY_POLICY', ruleId, resolvedPath, rootPath };
    }

    return { verdict: 'ALLOWED', rootPath, workspaceId: binding.workspaceId, resolvedPath };
  }

  /** Lexical resolution relative to the root (absolute inputs win). */
  private resolveLexical(rootPath: string, targetInput: string): string {
    const posixCandidate = targetInput.replace(/\\/g, '/');
    const looksAbsolute =
      path.isAbsolute(targetInput) ||
      path.isAbsolute(posixCandidate) ||
      /^[A-Za-z]:\//.test(posixCandidate) ||
      posixCandidate.startsWith('//');
    const raw = looksAbsolute ? posixCandidate : path.join(rootPath, targetInput);
    return normalizePath(raw);
  }

  /**
   * Builds the HITL-ready escape payload. The approvalDescriptor mirrors the
   * AgentActionBarrier descriptor shape and its actionDigest uses the exact
   * sha256(toolName + JSON.stringify(toolArgs) + proposedAt) formula of
   * AgentTurnControl.computeDigest — a Fase W3 caller submits it directly.
   */
  private escapePayload(
    sessionId: string,
    binding: BoundWorkspace,
    request: WorkspaceAccessRequest,
    requestedPath: string,
    resolvedPath: string,
    reason: WorkspaceEscapeReason,
  ): WorkspaceAccessVerdict {
    const proposedAt = new Date().toISOString();
    const toolName = 'workspace_escape_request';
    const toolArgs: Record<string, unknown> = {
      sessionId,
      workspaceId: binding.workspaceId,
      operation: request.operation,
      requestedPath,
      resolvedPath,
      escapeReason: reason,
    };
    const actionDigest = crypto
      .createHash('sha256')
      .update(toolName + JSON.stringify(toolArgs) + proposedAt)
      .digest('hex');

    const payload: WorkspaceEscapePayload = {
      escapeId: crypto.randomUUID(),
      sessionId,
      workspaceId: binding.workspaceId,
      rootPath: normalizePath(binding.rootPath),
      requestedPath,
      resolvedPath,
      operation: request.operation,
      reason,
      approvalDescriptor: {
        toolName,
        toolArgs,
        riskClass: 'high',
        surface: request.operation === 'command' ? 'terminal' : 'filesystem',
        proposedAt,
        actionDigest,
      },
    };
    return { verdict: 'OUTSIDE_WORKSPACE_ESCAPE', escape: payload };
  }
}
