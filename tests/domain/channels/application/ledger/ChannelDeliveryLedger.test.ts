import { ChannelDeliveryLedgerService } from '../../../../../src/domain/channels/application/ledger/ChannelDeliveryLedgerService.js';
import { CentralChannelRuntimeService } from '../../../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import type { IChannelGatewayAdapter } from '../../../../../src/domain/channels/infrastructure/channel-core/ChannelGatewayAdapterContract.js';
import { handleZavorthChannelsCliCommand, type ChannelStatusRow } from '../../../../../src/presentation/cli/commands/ZavorthChannelsCliCommand.js';

describe('Phase 5: Transport Honesty & Canonical Delivery Ledger', () => {
  describe('ChannelDeliveryLedgerService', () => {
    it('records entries and updates status correctly without data loss', () => {
      const ledger = new ChannelDeliveryLedgerService({ autoPersist: false });

      const entry1 = ledger.record({
        channel: 'telegram',
        target: '123456',
        status: 'sent',
        transport: 'native-api',
        confirmedDelivery: true,
      });

      expect(entry1.id).toBeDefined();
      expect(entry1.status).toBe('sent');
      expect(entry1.confirmedDelivery).toBe(true);
      expect(entry1.channel).toBe('telegram');

      const entry2 = ledger.record({
        channel: 'whatsapp',
        target: '+5511999999999',
        status: 'pending',
        reason: 'bridge-missing',
        transport: 'local-outbox',
        confirmedDelivery: false,
      });

      expect(entry2.status).toBe('pending');
      expect(entry2.reason).toBe('bridge-missing');
      expect(entry2.confirmedDelivery).toBe(false);

      // Query recent
      const recent = ledger.getRecentDeliveries(10);
      expect(recent).toHaveLength(2);
      expect(recent[0].channel).toBe('whatsapp');
      expect(recent[1].channel).toBe('telegram');

      // Update entry2 status
      const updated = ledger.updateStatus(entry2.id, 'sent', {
        confirmedDelivery: true,
        reason: 'bridge-reconnected',
      });

      expect(updated).not.toBeNull();
      expect(updated?.status).toBe('sent');
      expect(updated?.confirmedDelivery).toBe(true);
      expect(updated?.reason).toBe('bridge-reconnected');
    });

    it('tracks last confirmed delivery accurately per channel', () => {
      const ledger = new ChannelDeliveryLedgerService({ autoPersist: false });

      // Unconfirmed attempt
      ledger.record({
        channel: 'discord',
        status: 'pending',
        reason: 'bridge-missing',
        transport: 'local-outbox',
        confirmedDelivery: false,
      });

      expect(ledger.getLastConfirmedDelivery('discord')).toBeNull();

      // Confirmed attempt
      ledger.record({
        channel: 'discord',
        status: 'sent',
        transport: 'webhook',
        confirmedDelivery: true,
      });

      const lastConfirmed = ledger.getLastConfirmedDelivery('discord');
      expect(lastConfirmed).not.toBeNull();
      expect(lastConfirmed?.channel).toBe('discord');
      expect(lastConfirmed?.status).toBe('sent');
      expect(lastConfirmed?.confirmedDelivery).toBe(true);
    });

    it('computes aggregated summaries per channel', () => {
      const ledger = new ChannelDeliveryLedgerService({ autoPersist: false });

      ledger.record({ channel: 'slack', status: 'sent', transport: 'native-api', confirmedDelivery: true });
      ledger.record({ channel: 'slack', status: 'failed', reason: 'rate_limited', transport: 'native-api', confirmedDelivery: false });
      ledger.record({ channel: 'slack', status: 'pending', reason: 'bridge-missing', transport: 'local-outbox', confirmedDelivery: false });

      const summary = ledger.getChannelSummary('slack');
      expect(summary).not.toBeNull();
      expect(summary?.total).toBe(3);
      expect(summary?.sent).toBe(1);
      expect(summary?.failed).toBe(1);
      expect(summary?.pending).toBe(1);
    });
  });

  describe('CentralChannelRuntimeService Transport Honesty', () => {
    it('honestly reports failed delivery for unconfigured channels without bridge credentials', async () => {
      const runtime = new CentralChannelRuntimeService();

      // Delivery to WhatsApp when bridge/credentials are absent
      const receipt = await runtime.deliverOutbound({
        channelId: 'whatsapp',
        target: '+5511999999999',
        message: 'Honest outbox message',
      });

      expect(receipt.ok).toBe(false);
      expect(receipt.status).toBe('failed');
      expect(receipt.reason).toContain('not configured');
      expect(receipt.confirmedDelivery).toBe(false);
      expect(receipt.error).toContain('WhatsApp is not configured');
    });

    it('honestly reports delivery to live adapters with confirmed status', async () => {
      const runtime = new CentralChannelRuntimeService();
      const messagesSent: string[] = [];

      const liveMockAdapter: IChannelGatewayAdapter = {
        platform: 'discord',
        async sendMessage(payload: unknown) {
          messagesSent.push((payload as { text: string }).text);
        },
      } as unknown as IChannelGatewayAdapter;

      runtime.registerChannelAdapter(liveMockAdapter);

      const receipt = await runtime.deliverOutbound({
        channelId: 'discord',
        target: 'discord-channel-1',
        message: 'Live message via attached adapter',
      });

      expect(receipt.ok).toBe(true);
      expect(receipt.status).toBe('delivered');
      expect(receipt.confirmedDelivery).toBe(true);
      expect(messagesSent).toHaveLength(1);
      expect(messagesSent[0]).toBe('Live message via attached adapter');
    });

    it('honestly reports degraded status when adapter declares isLocalOutboxOnly', async () => {
      const runtime = new CentralChannelRuntimeService();

      const outboxOnlyAdapter: IChannelGatewayAdapter = {
        platform: 'imessage',
        isLocalOutboxOnly: true,
        async sendMessage() {
          // writes to outbox file
        },
      } as unknown as IChannelGatewayAdapter;

      runtime.registerChannelAdapter(outboxOnlyAdapter);

      const receipt = await runtime.deliverOutbound({
        channelId: 'imessage',
        target: '+1234567890',
        message: 'Pending outbox delivery',
      });

      expect(receipt.ok).toBe(false);
      expect(receipt.status).toBe('pending');
      expect(receipt.reason).toBe('bridge-missing');
      expect(receipt.confirmedDelivery).toBe(false);
      expect(receipt.transport).toBe('local-outbox');
    });
  });

  describe('Zavorth Channels CLI Command', () => {
    it('outputs channel status table or JSON accurately', async () => {
      const lines: string[] = [];
      const writer = {
        line: (text: string) => lines.push(text),
        error: (text: string) => lines.push(`ERROR: ${text}`),
      };

      const result = await handleZavorthChannelsCliCommand({
        args: ['status'],
        flags: { json: true } as never,
        writer,
      });

      expect(result.ok).toBe(true);
      expect(lines).toHaveLength(1);

      const parsed = JSON.parse(lines[0]) as ChannelStatusRow[];
      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed.length).toBeGreaterThanOrEqual(10);

      const channelIds = parsed.map((c) => c.id);
      expect(channelIds).toContain('telegram');
      expect(channelIds).toContain('discord');
      expect(channelIds).toContain('whatsapp');
      expect(channelIds).toContain('slack');
      expect(channelIds).toContain('signal');
      expect(channelIds).toContain('imessage');
      expect(channelIds).toContain('teams');
      expect(channelIds).toContain('email');
      expect(channelIds).toContain('cli');
      expect(channelIds).toContain('web');

      // CLI and Web are always live
      const cliRow = parsed.find((c) => c.id === 'cli');
      expect(cliRow?.status).toBe('Live');
      expect(cliRow?.configured).toBe(true);
    });

    it('outputs ledger entries in JSON format', async () => {
      const lines: string[] = [];
      const writer = {
        line: (text: string) => lines.push(text),
        error: (text: string) => lines.push(`ERROR: ${text}`),
      };

      const result = await handleZavorthChannelsCliCommand({
        args: ['ledger', '5'],
        flags: { json: true } as never,
        writer,
      });

      expect(result.ok).toBe(true);
      const parsed = JSON.parse(lines[0]);
      expect(Array.isArray(parsed)).toBe(true);
    });
  });
});
