import type {
  CommandExecutionParams,
} from '../descriptor/CommandDescriptorContract.js';
import type { CliExecutionResult } from '../ZavorthCliContract.js';
import { defaultChannelDeliveryLedgerService } from '../../channels/ledger/ChannelDeliveryLedgerService.js';
import type { ChannelDeliveryLedgerEntry } from '../../channels/contracts/ChannelMessageContract.js';
import { TerminalPanel } from '../presentation/TerminalPanel.js';
import { TerminalTheme } from '../presentation/TerminalTheme.js';
import { handleZavorthChatChannelCommand } from './ZavorthChatChannelCommand.js';

export async function handleZavorthAttachCommand(
  params: CommandExecutionParams,
): Promise<CliExecutionResult> {
  const { args, flags, writer } = params;
  const sessionKey = String(args[0] || flags.sessionId || 'default').trim();
  const isJson = Boolean(flags.json);

  const allLedger: readonly ChannelDeliveryLedgerEntry[] = defaultChannelDeliveryLedgerService.getRecentDeliveries(100);
  const sessionEntries = allLedger.filter((entry: ChannelDeliveryLedgerEntry) =>
    entry.target === sessionKey || entry.channel === sessionKey || entry.messageId?.includes(sessionKey),
  );

  if (isJson) {
    const output = JSON.stringify({
      sessionKey,
      attached: true,
      ledgerEntries: sessionEntries,
      totalEntries: sessionEntries.length,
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
    `Attaching to session [${sessionKey}]\nFound ${sessionEntries.length} previous delivery ledger entries.\nSyncing state across channels...`,
    { title: 'Omnichannel Attach', type: 'info' },
  ));

  if (sessionEntries.length > 0) {
    const replayLines = sessionEntries.slice(-5).map((e: ChannelDeliveryLedgerEntry) =>
      `  • [${e.timestamp}] [${e.channel}] status: ${e.status} (msg: ${e.messageId})`,
    ).join('\n');
    writer.line(TerminalTheme.colors.dim(`Recent session ledger history:\n${replayLines}\n`));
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
