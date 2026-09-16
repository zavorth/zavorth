import type {
  CommandExecutionParams,
} from '../descriptor/CommandDescriptorContract.js';
import type { CliExecutionResult } from '../ZavorthCliContract.js';
import { defaultChannelDeliveryLedgerService } from '../../channels/ledger/ChannelDeliveryLedgerService.js';
import type { ChannelDeliveryLedgerEntry } from '../../channels/contracts/ChannelMessageContract.js';
import { TerminalPanel } from '../presentation/TerminalPanel.js';
import { TerminalTheme } from '../presentation/TerminalTheme.js';
import { handleZavorthChatChannelCommand, getOrCreateCentralRuntime } from './ZavorthChatChannelCommand.js';

export async function handleZavorthAttachCommand(
  params: CommandExecutionParams,
): Promise<CliExecutionResult> {
  const { args, flags, writer } = params;
  const sessionKey = String(args[0] || flags.sessionId || 'default').trim();
  const isJson = Boolean(flags.json);
  const approveId = args.find((arg) => arg.toLowerCase().startsWith('--approve='))?.split('=')[1] || null;
  const rejectId = args.find((arg) => arg.toLowerCase().startsWith('--reject='))?.split('=')[1] || null;

  const runtime = getOrCreateCentralRuntime();

  // F10.6: cross-surface approval continuity — resolve a pending approval from
  // another channel directly in the terminal without re-asking.
  if (approveId || rejectId) {
    const intentId = String(approveId || rejectId);
    const resolution = await runtime.resolvePendingApproval(intentId, {
      approved: Boolean(approveId),
      resolvedBy: 'cli-operator',
      reason: approveId ? 'Approved via zavorth attach (cross-surface continuity)' : 'Rejected via zavorth attach (cross-surface continuity)',
    });

    if (!resolution) {
      const outputText = `No pending approval found with id "${intentId}". Use: zavorth attach ${sessionKey} --pending`;
      writer.line(outputText);
      return { ok: false, handled: true, output: [outputText], error: outputText };
    }

    const outputText = `Approval "${intentId}": ${resolution.approved ? 'APPROVED' : 'REJECTED'} — ${resolution.reason || 'resolved'}`;
    writer.line(outputText);
    return { ok: true, handled: true, output: [outputText], error: null };
  }

  const allLedger: readonly ChannelDeliveryLedgerEntry[] = defaultChannelDeliveryLedgerService.getRecentDeliveries(100);
  const sessionEntries = allLedger.filter((entry: ChannelDeliveryLedgerEntry) =>
    entry.target === sessionKey || entry.channel === sessionKey || entry.messageId?.includes(sessionKey),
  );

  const pendingApprovals = runtime.getPendingApprovals();
  const sessionPendingApprovals = pendingApprovals.filter((intent) =>
    intent.requestedBy?.surface === sessionKey ||
    intent.requestedBy?.actorId === sessionKey ||
    intent.requestedBy?.channelUserId === sessionKey,
  );

  if (isJson) {
    const output = JSON.stringify({
      sessionKey,
      attached: true,
      ledgerEntries: sessionEntries,
      totalEntries: sessionEntries.length,
      pendingApprovals: sessionPendingApprovals,
      pendingApprovalsCount: sessionPendingApprovals.length,
    }, null, 2);
    writer.line(output);
    return {
      ok: true,
      handled: true,
      output: [output],
      error: null,
    };
  }

  writer.line(TerminalPanel.render(
    `Attaching to session [${sessionKey}]\nFound ${sessionEntries.length} previous delivery ledger entries.\nPending cross-surface approvals: ${sessionPendingApprovals.length}`,
    { title: 'Omnichannel Attach', type: 'info' },
  ));

  if (sessionEntries.length > 0) {
    const replayLines = sessionEntries.slice(-5).map((e: ChannelDeliveryLedgerEntry) =>
      `  • [${e.timestamp}] [${e.channel}] status: ${e.status} (msg: ${e.messageId})`,
    ).join('\n');
    writer.line(TerminalTheme.colors.dim(`Recent session ledger history:\n${replayLines}\n`));
  }

  if (sessionPendingApprovals.length > 0) {
    const approvalLines = sessionPendingApprovals.map((intent) => {
      const label = intent.summary || intent.actionName || intent.intentId;
      const risk = intent.riskLevel ? ` [${intent.riskLevel}]` : '';
      return `  • ${intent.intentId}${risk} — ${label}`;
    }).join('\n');
    writer.line(TerminalTheme.colors.warning(
      `Pending approvals from other surfaces:\n${approvalLines}\n\nResolve with: zavorth attach ${sessionKey} --approve=<intentId> or --reject=<intentId>`,
    ));
  }

  // Seamlessly transition to live interactive chat on this attached session
  return handleZavorthChatChannelCommand({
    ...params,
    args: args.slice(1),
    flags: {
      ...params.flags,
      sessionId: sessionKey,
    },
  });
}
