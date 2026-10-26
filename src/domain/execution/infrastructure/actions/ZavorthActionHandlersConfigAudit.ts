import { ConfigAuditLedger } from '../../../../shared/config/configAuditLedger.js';
import { ConfigWatchService } from '../../../../shared/config/configWatch.js';
import { type ZavorthActionHandlerInput, type ZavorthActionResult } from './ZavorthActionContracts.js';

function result(input: Omit<ZavorthActionResult, 'actionId' | 'operation'> & { actionId: string; operation: ZavorthActionResult['operation'] }): ZavorthActionResult {
  return input;
}

export async function configAuditHandler(input: ZavorthActionHandlerInput): Promise<ZavorthActionResult> {
  const ledger = new ConfigAuditLedger({ projectRoot: input.root });
  const drift = new ConfigWatchService({ projectRoot: input.root }).detectAndRecordExternalChange({
    ledger,
    actorId: input.actorId || null,
    sourceSurface: input.sourceSurface || null,
  });
  const verification = ledger.verify();
  const limitRaw = Number(input.args?.limit || input.args?.count || 25);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(200, Math.floor(limitRaw)) : 25;
  const entries = ledger.tail(limit);

  return result({
    ok: verification.valid,
    actionId: input.actionId,
    operation: input.operation,
    status: verification.valid ? 'ok' : 'blocked',
    summary: verification.valid
      ? `Config audit ledger is intact (${verification.entryCount} entr${verification.entryCount === 1 ? 'y' : 'ies'}).`
      : `TAMPER DETECTED: ${verification.reason}`,
    lines: [
      verification.valid
        ? `Hash chain intact across ${verification.entryCount} entr${verification.entryCount === 1 ? 'y' : 'ies'} (first: ${verification.firstSequence ?? '-'}, last: ${verification.lastSequence ?? '-'}).`
        : `Verification FAILED at sequence ${verification.brokenAtSequence}: ${verification.reason}`,
      ...(drift.detected ? [`External change detected and recorded: ${drift.reason}`] : []),
      '',
      ...entries.slice().reverse().map((entry) =>
        `#${entry.sequence} ${entry.timestamp} ${entry.eventType} ${entry.field}${entry.newValue ? ` -> ${entry.newValue}` : ''} [${entry.channel}/${entry.origin}]${entry.approvalTicketId ? ` ticket:${entry.approvalTicketId}` : ''}`),
    ],
    data: {
      valid: verification.valid,
      entryCount: verification.entryCount,
      brokenAtSequence: verification.brokenAtSequence,
      reason: verification.reason,
      externalChangeDetected: drift.detected,
      ledgerPath: ledger.getLedgerPath(),
    },
  });
}
