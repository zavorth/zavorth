import { describe, it, expect, beforeEach } from '@jest/globals';
import { defaultChannelDeliveryLedgerService } from '../../../src/domain/channels/application/ledger/ChannelDeliveryLedgerService.js';
import { handleZavorthAttachCommand } from '../../../src/presentation/cli/chat/ZavorthAttachCommand.js';
import { handleZavorthChatChannelCommand } from '../../../src/presentation/cli/chat/ZavorthChatChannelCommand.js';
import type { CliWriter } from '../../../src/presentation/cli/ZavorthCliContract.js';

describe('Omnichannel Continuity (zavorth attach <session>)', () => {
  const testSessionId = 'omnichannel_test_session_100';

  beforeEach(() => {
    // Record prior activity from a remote channel (e.g. telegram)
    defaultChannelDeliveryLedgerService.record({
      messageId: `msg_remote_${Date.now()}`,
      channel: 'telegram',
      target: testSessionId,
      status: 'sent',
      transport: 'native-api',
      confirmedDelivery: true,
      timestamp: new Date().toISOString(),
    });
  });

  it('attaches to an existing remote channel session and reads its delivery ledger', async () => {
    let capturedText = '';
    const mockWriter: CliWriter = {
      line: (text: string) => {
        capturedText += text;
      },
      error: () => {},
    };

    const result = await handleZavorthAttachCommand({
      rawInput: `attach ${testSessionId} --json`,
      commandName: 'attach',
      args: [testSessionId],
      flags: {
        command: 'attach',
        repl: false,
        json: true,
        live: false,
        userId: 'local-operator',
        platform: 'telegram',
        chatId: testSessionId,
        sessionId: testSessionId,
        workspaceHint: null,
        commandText: null,
        headless: false,
        approvalMode: null,
      },
      writer: mockWriter,
      resolveRuntime: async () => ({} as never),
    });

    expect(result.ok).toBe(true);
    expect(result.handled).toBe(true);

    const parsed = JSON.parse(capturedText);
    expect(parsed.sessionKey).toBe(testSessionId);
    expect(parsed.attached).toBe(true);
    expect(parsed.totalEntries).toBeGreaterThanOrEqual(1);
    expect(parsed.ledgerEntries[0].channel).toBe('telegram');
  });

  it('continues the session through terminal and records receipt to shared ledger', async () => {
    let capturedText = '';
    const mockWriter: CliWriter = {
      line: (text: string) => {
        capturedText += text;
      },
      error: () => {},
    };

    const chatResult = await handleZavorthChatChannelCommand({
      rawInput: `chat "reply from attached terminal" --json`,
      commandName: 'chat',
      args: ['reply', 'from', 'attached', 'terminal'],
      flags: {
        command: 'chat',
        repl: false,
        json: true,
        live: false,
        userId: 'local-operator',
        platform: 'telegram',
        chatId: testSessionId,
        sessionId: testSessionId,
        workspaceHint: null,
        commandText: null,
        headless: false,
        approvalMode: null,
      },
      writer: mockWriter,
      resolveRuntime: async () => ({} as never),
    });

    expect(chatResult.ok).toBe(true);

    // Verify terminal turn recorded receipt in shared channel delivery ledger
    const recent = defaultChannelDeliveryLedgerService.getRecentDeliveries(10);
    const cliEntries = recent.filter((e) => e.channel === 'cli');
    expect(cliEntries.length).toBeGreaterThanOrEqual(1);
  });
});
