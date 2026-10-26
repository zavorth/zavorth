/**
 * Unified receipt mapper for external agent invocations.
 *
 * Produces the transport-agnostic observation fields consumed by renderers
 * and downstream governance: the same `sessionId`, `toolObservations`, and
 * `outputText` fields exist whether the agent answered over ACP (rich) or
 * CLI (stdout-only). Pure functions — no I/O.
 */

import {
  normalizeAcpSessionReceipt,
  normalizeCliResult,
  type AcpSessionReceiptLike,
  type CliResultLike,
  type UnifiedExternalInvocation,
  type UnifiedToolObservation,
} from '../../../domain/ecosystem/domain/external-agents/UnifiedExternalReceipt.js';
import type { TransportKind } from '../../../domain/ecosystem/domain/external-agents/TransportKind.js';

export type GenericAcpEvent = {
  kind: string;
  at: string;
  summary: string;
};

const TOOL_EVENT_KIND_PATTERN = /tool/iu;

export class UnifiedReceiptMapper {
  /**
   * Normalizes an ACP session receipt. Tool decisions arrive through
   * `toolDecisions`; events whose kind references tools are appended as
   * observed (non-decisioned) activity so the receipt still shows what the
   * agent attempted.
   */
  public fromAcp(receipt: AcpSessionReceiptLike): UnifiedExternalInvocation {
    const normalized = normalizeAcpSessionReceipt(receipt);

    const observedEvents: UnifiedToolObservation[] = (receipt.events ?? [])
      .filter((event: GenericAcpEvent) => TOOL_EVENT_KIND_PATTERN.test(event.kind))
      .map((event: GenericAcpEvent) => ({
        toolName: event.kind,
        decision: 'observed' as const,
        summary: event.summary,
        at: event.at,
      }));

    return {
      ...normalized,
      toolObservations: [...normalized.toolObservations, ...observedEvents],
    };
  }

  /** Normalizes a CLI run: no session, no tool visibility, stdout is the text. */
  public fromCli(result: CliResultLike): UnifiedExternalInvocation {
    return normalizeCliResult(result);
  }

  /** Derives a human-readable summary line for any unified invocation. */
  public summarize(invocation: UnifiedExternalInvocation): string {
    const transport: TransportKind = invocation.transportUsed;
    const tools = invocation.toolObservations.length;
    const session = invocation.sessionId ? `session ${invocation.sessionId.slice(0, 12)}` : 'no session';
    const costSuffix = typeof invocation.costUsd === 'number'
      ? `, cost $${invocation.costUsd.toFixed(4)} (${invocation.inputTokens ?? 0} in / ${invocation.outputTokens ?? 0} out)`
      : '';
    if (transport === 'acp') {
      return `Transport acp: ${tools} tool observation(s), ${session}, ${invocation.eventCount} event(s)${costSuffix}.`;
    }
    return `Transport ${transport}: no tool visibility, no session, exit ${invocation.exitCode ?? 'n/a'}${costSuffix}.`;
  }
}
