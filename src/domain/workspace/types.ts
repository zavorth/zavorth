/**
 * Workspace domain contracts — Fase W1 (canonical workspace bindings, session
 * modes and the single containment primitive).
 *
 * Canonical model:
 * - bound sessions are jailed to a specific root path (terminal, filesystem
 *   and tools all evaluate against the same binding).
 * - ephemeral sessions are real conversation-only: every disk/terminal
 *   access returns a typed structural block. There is NO fallback to
 *   process.cwd() anywhere in this domain.
 * - escapes from a bound root are never silently denied or silently allowed:
 *   they are classified and prepared as HITL payloads (human approval with
 *   an Ed25519 receipt via the AgentActionBarrier, wired in Fase W3).
 *
 * Pure contracts + native Node primitives only (path, fs/promises, crypto).
 * Zero domain-to-domain imports: the escape approval descriptor mirrors the
 * AgentActionDescriptor shape structurally.
 */

/** Session binding modes. */
export type WorkspaceMode = 'bound' | 'ephemeral';

/** Session jailed to a specific root directory. */
export interface BoundWorkspace {
  mode: 'bound';
  /** Absolute, existing, non-dangerous directory. Normalized at bind time. */
  rootPath: string;
  /** Stable identifier for the workspace (independent of the session id). */
  workspaceId: string;
}

/** Pure conversation-only session: memory-bound, zero disk side effects. */
export interface EphemeralWorkspace {
  mode: 'ephemeral';
  memoryOnly: true;
}

/** Canonical session-to-workspace contract. */
export type WorkspaceBinding = BoundWorkspace | EphemeralWorkspace;

/** Filesystem/terminal access kinds evaluated against a binding. */
export type WorkspaceOperation =
  | 'read'
  | 'list'
  | 'write'
  | 'edit'
  | 'apply_patch'
  | 'command';

/** Access request evaluated against a session binding. */
export interface WorkspaceAccessRequest {
  operation: WorkspaceOperation;
  /** Target path for filesystem operations (relative to root or absolute). */
  targetPath?: string;
  /** Working directory candidate for command operations. */
  cwd?: string;
}

/** Why a path landed outside a bound root. */
export type WorkspaceEscapeReason =
  | 'PATH_TRAVERSAL'
  | 'ABSOLUTE_OUTSIDE'
  | 'SYMLINK_ESCAPE';

/**
 * HITL-ready escape payload. `approvalDescriptor` mirrors the barrier's
 * action descriptor structurally; its actionDigest uses the exact
 * sha256(toolName + JSON.stringify(toolArgs) + proposedAt) formula of
 * AgentTurnControl.computeDigest so a Fase W3 caller can submit it directly
 * without recomputation drift.
 */
export interface WorkspaceEscapePayload {
  escapeId: string;
  sessionId: string;
  workspaceId: string;
  rootPath: string;
  /** Original input as requested (pre-normalization). */
  requestedPath: string;
  /** Absolute path the access would have landed on. */
  resolvedPath: string;
  operation: WorkspaceOperation;
  reason: WorkspaceEscapeReason;
  approvalDescriptor: {
    toolName: string;
    toolArgs: Record<string, unknown>;
    riskClass: 'high' | 'critical';
    surface: 'filesystem' | 'terminal';
    proposedAt: string;
    actionDigest: string;
  };
}

/** Typed evaluation verdict — fail-closed, never a silent cwd fallback. */
export type WorkspaceAccessVerdict =
  | {
      verdict: 'ALLOWED';
      rootPath: string;
      workspaceId: string;
      resolvedPath: string;
    }
  | { verdict: 'BLOCKED_EPHEMERAL'; reason: string }
  | {
      verdict: 'BLOCKED_BY_POLICY';
      ruleId: string;
      resolvedPath: string;
      rootPath: string;
    }
  | { verdict: 'SESSION_NOT_BOUND'; sessionId: string }
  | { verdict: 'OUTSIDE_WORKSPACE_ESCAPE'; escape: WorkspaceEscapePayload };
