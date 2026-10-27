/**
 * WorkspaceBoundTerminalRuntime — Fase W3: the cohesive terminal port that
 * absorbs the orphaned TerminalPtyHost role, jailing every shell/PTY spawn
 * to the session's WorkspaceBinding and physically wiring the three planes:
 *
 * - Workspace: cwd validated against the binding through the canonical
 *   containment; ephemeral/unbound sessions are structurally refused BEFORE
 *   any OS process exists; outside-root cwds become HITL escapes adjudicated
 *   by the AgentActionBarrier.
 * - Barrier + preemptor: every spawn is admitted through the session barrier
 *   and physically bound to the PhysicalProcessPreemptor via the admission's
 *   AbortSignal, so takeWheel() delivers a synchronous OS-level tree kill
 *   (well under 10ms).
 * - Bus: terminal lifecycle events (spawned / interrupted / exited) are
 *   emitted fire-and-forget through a structural sink satisfied by the
 *   RuntimeEventBusBridge (monotonic sequenceIds, causal traceability).
 *
 * Zero external dependencies; zero cross-domain edge exposure (both imported
 * domains are non-official segments for the boundary auditor, and infra ->
 * domain is the correct DDD direction).
 */

import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import {
  CanonicalWorkspaceContainment,
  normalizePath,
} from '../../domain/workspace/CanonicalWorkspaceContainment.js';
import type { WorkspaceEscapePayload } from '../../domain/workspace/types.js';
import type { WorkspaceRegistry } from '../../domain/workspace/WorkspaceRegistry.js';
import type { ActionAdmission } from '../../domain/agent-control/AgentActionBarrier.js';
import type { AgentActionBarrier } from '../../domain/agent-control/AgentActionBarrier.js';
import type { PhysicalProcessPreemptor } from './PhysicalProcessPreemptor.js';

/** Structural lifecycle sink — satisfied by RuntimeEventBusBridge. */
export interface TerminalLifecycleEventSink {
  emit(type: string, payload?: Record<string, unknown>): void;
}

/** Structural HITL escape admitter — satisfied by WorkspaceCommandBarrierAdmitter. */
export interface TerminalEscapeAdmitter {
  submitForApproval(
    descriptor: WorkspaceEscapePayload['approvalDescriptor'],
    sessionId: string,
  ): Promise<{
    decision: 'approved' | 'rejected' | 'modified' | 'timeout';
    denialCount?: number;
    circuitBreakerTripped?: boolean;
  }>;
}

export type WorkspaceTerminalBlockReason =
  | 'session-not-bound'
  | 'ephemeral-session'
  | 'policy'
  | 'escape-blocked'
  | 'escape-rejected'
  | 'agent-does-not-hold-the-wheel';

/** Typed structural refusal — thrown BEFORE any OS process exists. */
export class WorkspaceTerminalBlockedError extends Error {
  readonly reason: WorkspaceTerminalBlockReason;
  readonly denialCount?: number;
  readonly circuitBreakerTripped?: boolean;

  constructor(
    reason: WorkspaceTerminalBlockReason,
    message: string,
    extra?: { denialCount?: number; circuitBreakerTripped?: boolean },
  ) {
    super(message);
    this.name = 'WorkspaceTerminalBlockedError';
    this.reason = reason;
    if (extra?.denialCount !== undefined) {
      this.denialCount = extra.denialCount;
    }
    if (extra?.circuitBreakerTripped !== undefined) {
      this.circuitBreakerTripped = extra.circuitBreakerTripped;
    }
  }
}

export interface WorkspaceTerminalSpawnRequest {
  sessionId: string;
  /** Executable to spawn (resolved by the caller; spawned without a shell). */
  command: string;
  args?: readonly string[];
  /** Working directory relative to the bound root or absolute inside it. */
  cwd?: string;
  /** Allow a shell wrapper (default false — PTY-host style direct exec). */
  shell?: boolean;
  /**
   * Escape descriptor already adjudicated by the caller (HITL approved
   * through the SandboxedPathEnforcer). The runtime verifies the digest's
   * internal consistency (sha256 recomputation) and skips its own barrier
   * admission (no duplicate human approval); any inconsistency fails closed.
   */
  preAdmittedEscape?: WorkspaceEscapePayload['approvalDescriptor'];
}

export interface WorkspaceTerminalExitInfo {
  code: number | null;
  signal: NodeJS.Signals | null;
  durationMs: number;
  interrupted: boolean;
}

export interface WorkspaceTerminalHandle {
  readonly pid: number | null;
  readonly cwd: string;
  readonly command: string;
  /** Preemption signal — aborted by takeWheel() (physically kills the tree). */
  readonly signal: AbortSignal;
  readonly exit: Promise<WorkspaceTerminalExitInfo>;
}

export interface WorkspaceBoundTerminalRuntimeOptions {
  registry: WorkspaceRegistry;
  barrier: AgentActionBarrier;
  preemptor: PhysicalProcessPreemptor;
  /** Fire-and-forget lifecycle sink (RuntimeEventBusBridge). */
  events: TerminalLifecycleEventSink;
  containment?: CanonicalWorkspaceContainment;
  escapeAdmitter?: TerminalEscapeAdmitter;
}

export class WorkspaceBoundTerminalRuntime {
  private readonly registry: WorkspaceRegistry;
  private readonly barrier: AgentActionBarrier;
  private readonly preemptor: PhysicalProcessPreemptor;
  private readonly events: TerminalLifecycleEventSink;
  private readonly containment: CanonicalWorkspaceContainment;
  private readonly escapeAdmitter: TerminalEscapeAdmitter | undefined;

  constructor(options: WorkspaceBoundTerminalRuntimeOptions) {
    this.registry = options.registry;
    this.barrier = options.barrier;
    this.preemptor = options.preemptor;
    this.events = options.events;
    this.containment = options.containment ?? new CanonicalWorkspaceContainment();
    this.escapeAdmitter = options.escapeAdmitter;
  }

  /**
   * Spawns a jailed terminal process: binding validation (no OS process for
   * ephemeral/unbound sessions), cwd containment with HITL escape, barrier
   * admission, physical preemptor binding and lifecycle event emission.
   */
  async spawn(request: WorkspaceTerminalSpawnRequest): Promise<WorkspaceTerminalHandle> {
    const binding = this.registry.getBinding(request.sessionId) ?? null;
    if (!binding) {
      throw new WorkspaceTerminalBlockedError(
        'session-not-bound',
        `WorkspaceTerminalRuntime: session "${request.sessionId}" is not bound to a workspace; refusing to spawn.`,
      );
    }
    if (binding.mode === 'ephemeral') {
      throw new WorkspaceTerminalBlockedError(
        'ephemeral-session',
        `WorkspaceTerminalRuntime: session "${request.sessionId}" is ephemeral (conversation-only); terminal spawn is structurally forbidden.`,
      );
    }

    const workspaceRoot = normalizePath(binding.rootPath);
    const cwd = path.resolve(workspaceRoot, request.cwd ?? '.');
    const containmentVerdict = await this.containment.evaluate(request.sessionId, binding, {
      operation: 'command',
      targetPath: cwd,
    });
    if (containmentVerdict.verdict === 'OUTSIDE_WORKSPACE_ESCAPE') {
      await this.adjudicateEscape(request.sessionId, containmentVerdict.escape, request.preAdmittedEscape);
    } else if (containmentVerdict.verdict === 'BLOCKED_BY_POLICY') {
      throw new WorkspaceTerminalBlockedError(
        'policy',
        `WorkspaceTerminalRuntime: cwd blocked by policy rule "${containmentVerdict.ruleId}".`,
      );
    }

    const admission = await this.barrier.admit(request.sessionId, {
      toolName: 'terminal.spawn',
      surface: 'terminal',
    });
    if (!admission) {
      throw new WorkspaceTerminalBlockedError(
        'agent-does-not-hold-the-wheel',
        `WorkspaceTerminalRuntime: the human holds the wheel for session "${request.sessionId}"; agent terminal spawn refused.`,
      );
    }

    const child: ChildProcess = spawn(request.command, [...(request.args ?? [])], {
      cwd,
      shell: request.shell ?? false,
      stdio: 'ignore',
      windowsHide: true,
    });

    // Physical binding: takeWheel() preemption aborts the admission signal and
    // the preemptor kills the process tree synchronously (<= 10ms dispatch).
    this.preemptor.bindSignal(admission.signal, child, request.sessionId);

    const startedAt = Date.now();
    this.events.emit('terminal.spawned', {
      sessionId: request.sessionId,
      pid: child.pid ?? null,
      cwd,
      command: request.command,
    });

    let interrupted = false;
    const onAbort = (): void => {
      interrupted = true;
      this.events.emit('terminal.interrupted', {
        sessionId: request.sessionId,
        pid: child.pid ?? null,
        reason: typeof admission.signal.reason === 'string' ? admission.signal.reason : 'aborted',
      });
    };
    if (admission.signal.aborted) {
      onAbort();
    } else {
      admission.signal.addEventListener('abort', onAbort, { once: true });
    }

    const exit = new Promise<WorkspaceTerminalExitInfo>((resolve) => {
      child.once('exit', (code, signalName) => {
        admission.release();
        admission.signal.removeEventListener('abort', onAbort);
        const durationMs = Date.now() - startedAt;
        this.events.emit('terminal.exited', {
          sessionId: request.sessionId,
          pid: child.pid ?? null,
          code,
          durationMs,
        });
        resolve({ code, signal: signalName, durationMs, interrupted });
      });
    });

    return {
      pid: child.pid ?? null,
      cwd,
      command: request.command,
      signal: admission.signal,
      exit,
    };
  }

  private async adjudicateEscape(
    sessionId: string,
    escape: WorkspaceEscapePayload,
    preAdmittedEscape?: WorkspaceEscapePayload['approvalDescriptor'],
  ): Promise<void> {
    if (preAdmittedEscape) {
      // The caller already ran the HITL through the enforcer. Verify the
      // descriptor's internal digest consistency (tamper-proofing): the
      // canonical formula is sha256(toolName + args + proposedAt).
      const recomputed = crypto
        .createHash('sha256')
        .update(
          preAdmittedEscape.toolName
          + JSON.stringify(preAdmittedEscape.toolArgs)
          + preAdmittedEscape.proposedAt,
        )
        .digest('hex');
      if (recomputed !== preAdmittedEscape.actionDigest) {
        throw new WorkspaceTerminalBlockedError(
          'escape-blocked',
          `WorkspaceTerminalRuntime: pre-admitted escape digest inconsistency for session "${sessionId}" (fail-closed).`,
        );
      }
      return;
    }
    if (!this.escapeAdmitter) {
      throw new WorkspaceTerminalBlockedError(
        'escape-blocked',
        `WorkspaceTerminalRuntime: cwd escape requires HITL admission but no admitter is configured (fail-closed).`,
      );
    }
    const decision = await this.escapeAdmitter.submitForApproval(escape.approvalDescriptor, sessionId);
    if (decision.decision !== 'approved') {
      throw new WorkspaceTerminalBlockedError(
        'escape-rejected',
        `WorkspaceTerminalRuntime: cwd escape was ${decision.decision} by the human gatekeeper.`,
        { denialCount: decision.denialCount, circuitBreakerTripped: decision.circuitBreakerTripped },
      );
    }
  }
}

/** Re-exported admission type for consumer convenience. */
export type { ActionAdmission };
