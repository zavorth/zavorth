import { describe, it, expect } from '@jest/globals';
import { CentralChannelRuntimeService } from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import { defaultChannelDeliveryLedgerService } from '../../../src/domain/channels/application/ledger/ChannelDeliveryLedgerService.js';
import type { CanonicalChannelEvent } from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';

describe('CentralChannelRuntimeService - Session Affinity & Sync Recovery (F17.4)', () => {
  it('honors session affinity header/metadata and binds to pinned session key', async () => {
    let capturedSessionId = '';
    const capturedAffinity: string | null | undefined = undefined;

    const mockOrchestrator = {
      processMessage: async (ctx: { sessionId: string }) => {
        capturedSessionId = ctx.sessionId;
        return { text: 'Orchestrator response' };
      },
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: mockOrchestrator,
    });

    const event: CanonicalChannelEvent = {
      eventId: 'evt-100',
      channelId: 'telegram',
      surface: 'telegram',
      chatId: 'chat-999',
      threadId: 'thread-888',
      sessionAffinity: 'pinned-tenant-session-42',
      actor: {
        actorId: 'actor-1',
        channelUserId: 'user-1',
        surface: 'telegram',
        roles: ['user'],
      },
      message: {
        text: 'Hello Zavorth with pinned session',
      },
      timestamp: new Date().toISOString(),
      metadata: {
        isGroup: false,
      },
    };

    const result = await runtime.receiveCanonicalEvent(event);
    expect(result.handled).toBe(true);
    expect(capturedSessionId).toBe('pinned-tenant-session-42');
  });

  it('recovers sync on boot using delivery ledger as arbitrator to avoid duplicate sends', async () => {
    const runtime = new CentralChannelRuntimeService();

    const sharedMessageId = `msg-sync-test-${Date.now()}`;

    // Record an already sent delivery in the ledger
    defaultChannelDeliveryLedgerService.record({
      messageId: sharedMessageId,
      channel: 'telegram',
      status: 'sent',
      confirmedDelivery: true,
      timestamp: new Date().toISOString(),
    });

    // Record an interrupted/pending delivery in the ledger with the same messageId
    const pendingEntry = defaultChannelDeliveryLedgerService.record({
      messageId: sharedMessageId,
      channel: 'telegram',
      status: 'pending',
      reason: 'in_flight_when_process_terminated',
      timestamp: new Date().toISOString(),
    });

    // Perform boot recovery
    const recoveryResult = await runtime.recoverSyncOnBoot();

    expect(recoveryResult.deduplicatedCount).toBeGreaterThanOrEqual(1);

    // Verify the pending entry was deduplicated by ledger arbitration rather than resent
    const updatedEntry = defaultChannelDeliveryLedgerService
      .getEntries()
      .find((e) => e.id === pendingEntry.id);

    expect(updatedEntry?.reason).toBe('deduplicated_by_ledger_arbitration');
  });
});
