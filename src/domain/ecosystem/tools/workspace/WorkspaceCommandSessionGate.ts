/**
 * WorkspaceCommandSessionGate — Fase W2 admission unification for command
 * execution: binds the WorkspaceCommandRunTool pipeline to the session's
 * WorkspaceBinding through the CanonicalWorkspaceContainment and forwards
 * outside-workspace escapes to the AgentActionBarrier (HITL with Ed25519
 * receipts).
 *
 * Outcomes are fail-closed: unbound and ephemeral sessions are structurally
 * blocked; escapes without a configured admitter are blocked (never silently
 * executed); only clean inside-root command plans proceed.
 */

import path from 'path';
import { CanonicalWorkspaceContainment, normalizePath } from '../../../workspace/CanonicalWorkspaceContainment.js';
import type { WorkspaceEscapePayload, WorkspaceRegistry } from '../../../workspace/index.js';
import { AgentTurnControl } from '../../../agent-control/AgentTurnControl.js';

/** Structural port for HITL escape admission. */
export interface WorkspaceCommandEscapeAdmitter {
  submitForApproval(
    descriptor: WorkspaceEscapePayload['approvalDescriptor'],
    sessionId: string,
  ): Promise<{
    decision: 'approved' | 'rejected' | 'modified' | 'timeout';
    denialCount?: number;
    circuitBreakerTripped?: boolean;
  }>;
}

/**
 * Direct bridge to the AgentActionBarrier. The barrier recomputes the action
 * digest from toolName+args+proposedAt (formula identical to the escape
 * payload's), so the descriptor is submitted without its precomputed digest.
 */
export class WorkspaceCommandBarrierAdmitter implements WorkspaceCommandEscapeAdmitter {
  constructor(private readonly control: AgentTurnControl) {}

  async submitForApproval(
    descriptor: WorkspaceEscapePayload['approvalDescriptor'],
    sessionId: string,
  ): Promise<{
    decision: 'approved' | 'rejected' | 'modified' | 'timeout';
    denialCount?: number;
    circuitBreakerTripped?: boolean;
  }> {
    const result = await this.control.submitForApproval(
      {
        toolName: descriptor.toolName,
        toolArgs: descriptor.toolArgs,
        riskClass: descriptor.riskClass,
        surface: descriptor.surface,
        proposedAt: descriptor.proposedAt,
      },
      sessionId,
    );
    return {
      decision: result.decision,
      denialCount: result.denialCount,
      circuitBreakerTripped: result.circuitBreakerTripped,
    };
  }
}

export type WorkspaceCommandGateOutcome =
  | { outcome: 'ALLOWED'; workspaceId: string; workspaceRoot: string; cwd: string }
  | { outcome: 'BLOCKED_UNBOUND' }
  | { outcome: 'BLOCKED_EPHEMERAL' }
  | { outcome: 'BLOCKED_BY_POLICY'; ruleId: string }
  | { outcome: 'ESCAPE_BLOCKED'; escape: WorkspaceEscapePayload }
  | {
      outcome: 'ESCAPE_DECIDED';
      escape: WorkspaceEscapePayload;
      decision: 'approved' | 'rejected' | 'modified' | 'timeout';
      denialCount?: number;
      circuitBreakerTripped?: boolean;
    };

export interface WorkspaceCommandSessionGateOptions {
  registry: WorkspaceRegistry;
  /** HITL escape admission; when absent, escapes fail closed. */
  admitter?: WorkspaceCommandEscapeAdmitter;
  containment?: CanonicalWorkspaceContainment;
  /** Upper bound of command path tokens evaluated per plan. */
  maxTokens?: number;
}

export class WorkspaceCommandSessionGate {
  private readonly registry: WorkspaceRegistry;
  private readonly admitter: WorkspaceCommandEscapeAdmitter | undefined;
  private readonly containment: CanonicalWorkspaceContainment;
  private readonly maxTokens: number;

  constructor(options: WorkspaceCommandSessionGateOptions) {
    this.registry = options.registry;
    this.admitter = options.admitter;
    this.containment = options.containment ?? new CanonicalWorkspaceContainment();
    this.maxTokens = options.maxTokens ?? 16;
  }

  /**
   * Plans a command execution against the session binding: evaluates the
   * working directory and every path-like command token; the first escape
   * triggers the HITL flow (or fails closed without an admitter).
   */
  async evaluateCommand(
    sessionId: string,
    command: string,
    cwdInput: string,
  ): Promise<WorkspaceCommandGateOutcome> {
    const binding = this.registry.getBinding(sessionId) ?? null;
    if (!binding) {
      return { outcome: 'BLOCKED_UNBOUND' };
    }
    if (binding.mode === 'ephemeral') {
      return { outcome: 'BLOCKED_EPHEMERAL' };
    }
    const workspaceRoot = normalizePath(binding.rootPath);
    const cwd = path.resolve(workspaceRoot, cwdInput);

    const candidates = [cwd, ...this.pathLikeTokens(command, cwd)];
    for (const candidate of candidates) {
      const verdict = await this.containment.evaluate(sessionId, binding, {
        operation: 'command',
        targetPath: candidate,
      });
      if (verdict.verdict === 'OUTSIDE_WORKSPACE_ESCAPE') {
        return this.handleEscape(sessionId, verdict.escape);
      }
      if (verdict.verdict === 'BLOCKED_BY_POLICY') {
        return { outcome: 'BLOCKED_BY_POLICY', ruleId: verdict.ruleId };
      }
    }
    return { outcome: 'ALLOWED', workspaceId: binding.workspaceId, workspaceRoot, cwd };
  }

  private async handleEscape(
    sessionId: string,
    escape: WorkspaceEscapePayload,
  ): Promise<WorkspaceCommandGateOutcome> {
    if (!this.admitter) {
      return { outcome: 'ESCAPE_BLOCKED', escape };
    }
    const decision = await this.admitter.submitForApproval(escape.approvalDescriptor, sessionId);
    return {
      outcome: 'ESCAPE_DECIDED',
      escape,
      decision: decision.decision,
      denialCount: decision.denialCount,
      circuitBreakerTripped: decision.circuitBreakerTripped,
    };
  }

  /** Extracts path-like command tokens (legacy heuristic) resolved against cwd. */
  private pathLikeTokens(command: string, cwd: string): string[] {
    const tokens: string[] = [];
    for (const token of command.split(/\s+/u)) {
      if (tokens.length >= this.maxTokens) {
        break;
      }
      if (token.includes('/') || token.includes('\\') || token.startsWith('.')) {
        tokens.push(path.resolve(cwd, token));
      }
    }
    return tokens;
  }
}
