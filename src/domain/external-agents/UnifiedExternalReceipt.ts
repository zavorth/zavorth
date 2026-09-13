/**
 * Unified external invocation receipt fields.
 *
 * Normalizes what the runtime observed from an external agent into one shape,
 * regardless of transport: ACP sessions expose a session id and per-tool
 * decisions; CLI runs expose stdout/stderr with no session and no tool
 * visibility. Consumers read the same fields either way.
 */

import type { TransportKind } from './TransportKind.js';

export type UnifiedToolObservation = {
  toolName: string;
  decision: 'allow' | 'deny' | 'approval_required' | 'observed';
  summary: string;
  at: string;
};

export type UnifiedExternalInvocation = {
  transportUsed: TransportKind;
  outputText: string;
  sessionId: string | null;
  toolObservations: UnifiedToolObservation[];
  eventCount: number;
  exitCode: number | null;
  stderr: string | null;
  costUsd?: number | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
};

export type AcpSessionReceiptLike = {
  status: string;
  session: {
    id: string;
    serverId?: string;
    transport?: string;
    liveExecutionPerformed?: boolean;
  };
  events?: Array<{ kind: string; at: string; summary: string }>;
  toolDecisions?: Array<{
    requestId: string;
    toolName: string;
    decision: 'allow' | 'deny' | 'approval_required';
    reason: string;
    approvalRequired: boolean;
  }>;
  output: { text: string; eventCount?: number };
};

export type CliResultLike = {
  stdout: string;
  stderr: string | null;
  exitCode: number | null;
};

export function normalizeAcpSessionReceipt(receipt: AcpSessionReceiptLike): UnifiedExternalInvocation {
  // Protocol versions may omit events/toolDecisions entirely; absent means empty.
  const toolDecisions = Array.isArray(receipt.toolDecisions) ? receipt.toolDecisions : [];
  const events = Array.isArray(receipt.events) ? receipt.events : [];
  const toolObservations = toolDecisions.map((decision) => ({
    toolName: decision.toolName,
    decision: decision.decision,
    summary: decision.reason,
    at: '',
  }));
  return {
    transportUsed: 'acp',
    outputText: receipt.output?.text ?? '',
    sessionId: receipt.session?.id || null,
    toolObservations,
    eventCount: receipt.output?.eventCount ?? events.length,
    exitCode: null,
    stderr: null,
  };
}

export function normalizeCliResult(result: CliResultLike): UnifiedExternalInvocation {
  return {
    transportUsed: 'cli',
    outputText: result.stdout,
    sessionId: null,
    toolObservations: [],
    eventCount: 0,
    exitCode: result.exitCode,
    stderr: result.stderr,
  };
}
