/**
 * SandboxedPathEnforcer — Fase W4 edge interceptor for tools that touch the
 * filesystem. The single entry point a tool runtime calls before ANY disk I/O:
 *
 * - ephemeral sessions: typed structural block (zero disk I/O);
 * - unbound sessions: typed refusal (no process.cwd() fallback anywhere);
 * - bound sessions: containment + composable blocklist policies through the
 *   CanonicalWorkspaceContainment;
 * - outside-root paths: classified as escapes and adjudicated by the
 *   AgentActionBarrier (HITL with an Ed25519 receipt); without an admitter
 *   they fail closed.
 *
 * Pure verdicts (no throwing) so callers compose the outcome with their own
 * error surfaces. Structural ports only: zero domain-to-domain imports.
 */

import {
  CanonicalWorkspaceContainment,
} from './CanonicalWorkspaceContainment.js';
import type { WorkspaceEscapePayload, WorkspaceOperation } from './types.js';
import type { WorkspaceRegistry } from './WorkspaceRegistry.js';

/** Structural HITL escape admitter (satisfied by the barrier adapter). */
export interface SandboxEscapeAdmitter {
  submitForApproval(
    descriptor: WorkspaceEscapePayload['approvalDescriptor'],
    sessionId: string,
  ): Promise<{
    decision: 'approved' | 'rejected' | 'modified' | 'timeout';
    denialCount?: number;
    circuitBreakerTripped?: boolean;
  }>;
}

/** Typed verdict returned for every evaluated tool path. */
export type SandboxPathVerdict =
  | {
      verdict: 'ALLOWED';
      rootPath: string;
      workspaceId: string;
      resolvedPath: string;
    }
  | { verdict: 'BLOCKED_EPHEMERAL'; reason: string }
  | { verdict: 'BLOCKED_UNBOUND'; sessionId: string }
  | { verdict: 'BLOCKED_BY_POLICY'; ruleId: string; resolvedPath: string }
  | { verdict: 'ESCAPE_BLOCKED'; escape: WorkspaceEscapePayload }
  | {
      verdict: 'ESCAPE_ADMITTED';
      escape: WorkspaceEscapePayload;
      decision: 'approved' | 'rejected' | 'modified' | 'timeout';
      denialCount?: number;
      circuitBreakerTripped?: boolean;
    };

export interface SandboxedPathEnforcerOptions {
  registry: WorkspaceRegistry;
  containment?: CanonicalWorkspaceContainment;
  /** HITL escape admission; when absent, escapes fail closed. */
  escapeAdmitter?: SandboxEscapeAdmitter;
}

export class SandboxedPathEnforcer {
  private readonly registry: WorkspaceRegistry;
  private readonly containment: CanonicalWorkspaceContainment;
  private readonly escapeAdmitter: SandboxEscapeAdmitter | undefined;

  constructor(options: SandboxedPathEnforcerOptions) {
    this.registry = options.registry;
    this.containment = options.containment ?? new CanonicalWorkspaceContainment();
    this.escapeAdmitter = options.escapeAdmitter;
  }

  /**
   * Evaluates a tool filesystem access against the session binding. The
   * resolvedPath on ALLOWED is the only path a tool may touch. When
   * `options.admitEscapes` is false, escapes are blocked before any HITL
   * submission even with an admitter configured.
   */
  async evaluate(
    sessionId: string,
    operation: WorkspaceOperation,
    targetPath?: string,
    options?: { admitEscapes?: boolean },
  ): Promise<SandboxPathVerdict> {
    const binding = this.registry.getBinding(sessionId) ?? null;
    if (!binding) {
      return { verdict: 'BLOCKED_UNBOUND', sessionId };
    }
    if (binding.mode === 'ephemeral') {
      return {
        verdict: 'BLOCKED_EPHEMERAL',
        reason: `Session "${sessionId}" is ephemeral (conversation-only): "${operation}" would touch the filesystem, which is structurally forbidden.`,
      };
    }

    const verdict = await this.containment.evaluate(sessionId, binding, {
      operation,
      targetPath,
    });

    if (verdict.verdict === 'ALLOWED') {
      return {
        verdict: 'ALLOWED',
        rootPath: verdict.rootPath,
        workspaceId: verdict.workspaceId,
        resolvedPath: verdict.resolvedPath,
      };
    }
    if (verdict.verdict === 'BLOCKED_BY_POLICY') {
      return {
        verdict: 'BLOCKED_BY_POLICY',
        ruleId: verdict.ruleId,
        resolvedPath: verdict.resolvedPath,
      };
    }
    if (verdict.verdict === 'OUTSIDE_WORKSPACE_ESCAPE') {
      if (options?.admitEscapes === false || !this.escapeAdmitter) {
        return { verdict: 'ESCAPE_BLOCKED', escape: verdict.escape };
      }
      const decision = await this.escapeAdmitter.submitForApproval(
        verdict.escape.approvalDescriptor,
        sessionId,
      );
      return {
        verdict: 'ESCAPE_ADMITTED',
        escape: verdict.escape,
        decision: decision.decision,
        denialCount: decision.denialCount,
        circuitBreakerTripped: decision.circuitBreakerTripped,
      };
    }
    // Unreachable with a bound binding (ephemeral already returned).
    return {
      verdict: 'BLOCKED_EPHEMERAL',
      reason: `SandboxedPathEnforcer: unexpected containment verdict for session "${sessionId}".`,
    };
  }
}
