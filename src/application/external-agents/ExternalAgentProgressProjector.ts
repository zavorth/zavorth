/**
 * External Agent Progress Projector (PLANO-5 L3).
 *
 * Provides omnichannel state projection for external agent invocations across
 * all surfaces (Telegram, Discord, WhatsApp, CLI, Web, Desktop, Voice) without
 * per-channel branching.
 *
 * Produces:
 * 1. SurfaceResponse (surface-response/v1) with standardized visual cards,
 *    progress blocks, interactive actions, and audit receipts.
 * 2. ExternalAgentSessionEvent for real-time streaming to Desktop / Dashboard.
 * 3. Extended audit receipt payloads with 3-signal liveness timeline.
 *
 * Strictly typed (Zero any) and EN-First.
 */

import type {
  SurfaceResponse,
  SurfaceResponseTone,
  SurfaceProgressStatus,
  SurfaceReceiptStatus,
  SurfaceBlock,
  SurfaceResponseAction,
} from '../../domain/surface/application/surface-response/SurfaceResponseContract.js';
import { createSurfaceResponse } from '../../domain/surface/application/surface-response/SurfaceResponseContract.js';
import type {
  ExternalAgentInvocationState,
  ExternalAgentInvocationStatus,
  ExternalAgentLivenessRecord,
} from '../../domain/ecosystem/domain/external-agents/ExternalAgentInvocationState.js';
import type { ZavorthExternalAgentGatewayReceipt } from '../../contracts/external/ZavorthExternalAgentGatewayContract.js';

export type ExternalAgentSessionEventType =
  | 'invocation:queued'
  | 'invocation:running'
  | 'invocation:pulse'
  | 'invocation:completed'
  | 'invocation:failed'
  | 'invocation:cancelled'
  | 'invocation:timeout-heartbeat';

export interface ExternalAgentSessionEvent {
  readonly eventId: string;
  readonly invocationId: string;
  readonly profileId: string;
  readonly type: ExternalAgentSessionEventType;
  readonly timestamp: string;
  readonly state: ExternalAgentInvocationState;
  readonly summary: string;
  readonly metadata?: Record<string, unknown>;
}

export interface ProjectorSurfaceOptions {
  readonly channel?: string;
  readonly titlePrefix?: string;
  readonly includeOutputTail?: boolean;
}

export interface ExternalAgentProgressProjectorRuntime {
  readonly now?: () => string;
}

export class ExternalAgentProgressProjector {
  private readonly now: () => string;

  constructor(runtime: ExternalAgentProgressProjectorRuntime = {}) {
    this.now = runtime.now ?? (() => new Date().toISOString());
  }

  public projectToSurfaceResponse(
    state: ExternalAgentInvocationState,
    options: ProjectorSurfaceOptions = {},
  ): SurfaceResponse {
    const tone = this.mapStatusToTone(state.status);
    const progressStatus = this.mapStatusToProgressStatus(state.status);
    const receiptStatus = this.mapStatusToReceiptStatus(state.status);
    const summary = this.buildSummaryText(state);
    const prefix = options.titlePrefix ? `${options.titlePrefix}: ` : '';
    const title = `${prefix}External Agent [${state.profileId}]`;

    const blocks: SurfaceBlock[] = [];

    // 1. Progress Block
    blocks.push({
      kind: 'progress',
      id: `progress-${state.invocationId}`,
      progress: {
        label: `Agent ${state.profileId}`,
        status: progressStatus,
        detail: this.buildProgressDetail(state),
      },
      tone,
    });

    // 2. Text Summary Block
    let textContent = summary;
    if (options.includeOutputTail !== false) {
      const tails = [];
      if (state.stdoutTail.trim()) {
        tails.push(`[stdout]\n${state.stdoutTail.trim().slice(-600)}`);
      }
      if (state.stderrTail.trim()) {
        tails.push(`[stderr]\n${state.stderrTail.trim().slice(-400)}`);
      }
      if (tails.length > 0) {
        textContent += `\n\n\`\`\`\n${tails.join('\n\n')}\n\`\`\``;
      }
    }

    blocks.push({
      kind: 'text',
      id: `text-${state.invocationId}`,
      title: 'Status Details',
      text: textContent,
      tone,
    });

    // 3. Receipt Block
    const receipts = [
      {
        id: `rcpt-${state.invocationId}`,
        title: `External Invocation ${state.profileId}`,
        status: receiptStatus,
        reason: summary,
        createdAt: state.startedAt,
        metadata: {
          invocationId: state.invocationId,
          profileId: state.profileId,
          exitCode: state.exitCode,
          lastSignal: state.lastSignal,
          heartbeatMisses: state.heartbeatMisses,
          signalsCount: state.recentSignals?.length ?? 0,
        },
      },
    ];

    blocks.push({
      kind: 'receipt',
      id: `receipt-block-${state.invocationId}`,
      receipt: receipts[0],
      tone,
    });

    // 4. Actions
    const actions: SurfaceResponseAction[] = [];
    if (state.status === 'running') {
      actions.push({
        id: `cancel-${state.invocationId}`,
        label: 'Cancel Invocation',
        kind: 'command',
        style: 'danger',
        command: `zavorth external cancel ${state.invocationId}`,
        confirmationRequired: true,
        description: 'Terminate process tree and cancel active external execution.',
      });
    } else if (state.status === 'completed') {
      actions.push({
        id: `inspect-${state.invocationId}`,
        label: 'Inspect Output',
        kind: 'command',
        style: 'primary',
        command: `zavorth external inspect ${state.invocationId}`,
        description: 'View full captured stdout/stderr transcripts and observations.',
      });
    } else if (state.status === 'failed' || state.status === 'timeout-heartbeat') {
      actions.push({
        id: `retry-${state.invocationId}`,
        label: 'Retry Execution',
        kind: 'command',
        style: 'secondary',
        command: `zavorth external retry ${state.profileId}`,
        description: 'Retry invocation with a fresh process tree.',
      });
    }

    if (actions.length > 0) {
      blocks.push({
        kind: 'actions',
        id: `actions-${state.invocationId}`,
        title: 'Available Actions',
        actions,
        tone,
      });
    }

    return createSurfaceResponse({
      id: `sr-ext-${state.invocationId}`,
      intent: state.status === 'running' ? 'status' : 'receipt',
      title,
      summary,
      tone,
      blocks,
      actions,
      receipts,
      metadata: {
        invocationId: state.invocationId,
        profileId: state.profileId,
        status: state.status,
        lastSignal: state.lastSignal,
        channel: options.channel || 'generic',
      },
    });
  }

  public projectToSessionEvent(
    state: ExternalAgentInvocationState,
    eventTypeOverride?: ExternalAgentSessionEventType,
  ): ExternalAgentSessionEvent {
    const timestamp = this.now();
    const eventId = `evt-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

    let type: ExternalAgentSessionEventType = eventTypeOverride ?? 'invocation:running';
    if (!eventTypeOverride) {
      if (state.status === 'completed') {
        type = 'invocation:completed';
      } else if (state.status === 'failed') {
        type = 'invocation:failed';
      } else if (state.status === 'cancelled') {
        type = 'invocation:cancelled';
      } else if (state.status === 'timeout-heartbeat') {
        type = 'invocation:timeout-heartbeat';
      } else if (state.status === 'queued') {
        type = 'invocation:queued';
      } else if (state.lastSignal) {
        type = 'invocation:pulse';
      }
    }

    const summary = this.buildSummaryText(state);

    return {
      eventId,
      invocationId: state.invocationId,
      profileId: state.profileId,
      type,
      timestamp,
      state: { ...state },
      summary,
      metadata: {
        lastSignal: state.lastSignal,
        heartbeatMisses: state.heartbeatMisses,
        signalsCount: state.recentSignals?.length ?? 0,
      },
    };
  }

  public projectToReceiptUpdate(
    receipt: ZavorthExternalAgentGatewayReceipt,
    state: ExternalAgentInvocationState,
  ): ZavorthExternalAgentGatewayReceipt {
    return {
      ...receipt,
      execution: {
        ...receipt.execution,
        ...(receipt.execution || {}),
        liveness: {
          lastSignal: state.lastSignal,
          heartbeatMisses: state.heartbeatMisses,
          lastProgressAt: state.lastProgressAt,
          signalsCount: state.recentSignals?.length ?? 0,
          timeline: [...(state.recentSignals || [])],
        },
      } as typeof receipt.execution & { liveness: Record<string, unknown> },
    };
  }

  private mapStatusToTone(status: ExternalAgentInvocationStatus): SurfaceResponseTone {
    switch (status) {
      case 'completed':
        return 'success';
      case 'running':
        return 'info';
      case 'timeout-heartbeat':
        return 'warning';
      case 'failed':
        return 'danger';
      case 'cancelled':
      case 'queued':
      default:
        return 'neutral';
    }
  }

  private mapStatusToProgressStatus(status: ExternalAgentInvocationStatus): SurfaceProgressStatus {
    switch (status) {
      case 'running':
        return 'running';
      case 'completed':
        return 'done';
      case 'failed':
      case 'timeout-heartbeat':
        return 'failed';
      case 'cancelled':
        return 'blocked';
      case 'queued':
      default:
        return 'pending';
    }
  }

  private mapStatusToReceiptStatus(status: ExternalAgentInvocationStatus): SurfaceReceiptStatus {
    switch (status) {
      case 'completed':
        return 'done';
      case 'failed':
      case 'timeout-heartbeat':
        return 'failed';
      case 'cancelled':
        return 'blocked';
      case 'running':
        return 'allowed';
      case 'queued':
      default:
        return 'require_user_confirmation';
    }
  }

  private buildProgressDetail(state: ExternalAgentInvocationState): string {
    if (state.status === 'completed') {
      return `Process exited normally with code ${state.exitCode ?? 0}.`;
    }
    if (state.status === 'timeout-heartbeat') {
      return state.terminationReason || 'Termination threshold reached: 3-signal silence.';
    }
    if (state.status === 'cancelled') {
      return state.terminationReason || 'Operation cancelled by operator.';
    }
    if (state.status === 'failed') {
      return state.terminationReason || `Process exited with error code ${state.exitCode}.`;
    }
    if (state.status === 'queued') {
      return 'Waiting in durable workflow queue for execution slot.';
    }

    // Running state details
    if (state.lastSignal === 'structured') {
      return 'Active output: structured stdout/stderr data streaming.';
    }
    if (state.lastSignal === 'file-diff') {
      return 'Active work: workspace file modifications detected.';
    }
    if (state.lastSignal === 'cpu') {
      return 'Active processing: process consuming CPU cycles in OS table.';
    }

    return 'Executing: awaiting initial liveness heartbeat.';
  }

  private buildSummaryText(state: ExternalAgentInvocationState): string {
    if (state.status === 'completed') {
      return `Execution completed successfully with exit code ${state.exitCode ?? 0}.`;
    }
    if (state.status === 'timeout-heartbeat') {
      return `Terminated on heartbeat timeout — all 3 liveness signals ceased: ${state.terminationReason || 'idle threshold exceeded.'}`;
    }
    if (state.status === 'cancelled') {
      return `Invocation cancelled by operator: ${state.terminationReason || 'no reason provided.'}`;
    }
    if (state.status === 'failed') {
      return `Execution failed (exit code ${state.exitCode ?? 'unknown'}): ${state.terminationReason || 'unspecified error.'}`;
    }
    if (state.status === 'queued') {
      return 'Invocation queued in durable workflow queue.';
    }

    const signalText = state.lastSignal
      ? `last pulse: ${state.lastSignal} signal`
      : 'awaiting first pulse';
    const missText = state.heartbeatMisses > 0 ? ` (${state.heartbeatMisses} missed pulses)` : '';
    return `Running agent ${state.profileId} — ${signalText}${missText}.`;
  }
}
