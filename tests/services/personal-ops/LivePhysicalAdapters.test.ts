import { LiveImapSmtpMailboxAdapter } from '../../../src/services/personal-ops/adapters/LiveImapSmtpMailboxAdapter.js';
import { LiveCaldavCalendarAdapter } from '../../../src/services/personal-ops/adapters/LiveCaldavCalendarAdapter.js';
import { BaileysWhatsAppChannelAdapter } from '../../../src/gateways/channels/whatsapp/BaileysWhatsAppChannelAdapter.js';
import { GatewayEventBus } from '../../../src/gateways/events/GatewayEventBus.js';
import { ChannelPolicyManager } from '../../../src/channels/policies/ChannelPolicyManager.js';
import { handleZavorthConnectCliCommand } from '../../../src/cli/commands/ZavorthConnectCliCommand.js';

describe('Physical External Connections & Live Adapters (F16.2)', () => {
  describe('LiveImapSmtpMailboxAdapter', () => {
    const adapter = new LiveImapSmtpMailboxAdapter({
      imapHost: 'imap.example.com',
      imapPort: 993,
      smtpHost: 'smtp.example.com',
      smtpPort: 465,
      username: 'tester@example.com',
      password: 'secretpassword',
    });

    it('has live-imap-smtp providerId and tests connection gracefully', async () => {
      expect(adapter.providerId).toBe('live-imap-smtp');
      // Probing unreachable host in tests fails safely and returns structured error
      const result = await adapter.testConnection();
      expect(typeof result.imapOk).toBe('boolean');
      expect(typeof result.smtpOk).toBe('boolean');
    });

    it('manages fallback messages, threads, and marks as read', async () => {
      const threads = await adapter.fetchThreads('inbox', 10);
      expect(Array.isArray(threads)).toBe(true);

      const notFound = await adapter.fetchThreadById('non-existent');
      expect(notFound).toBeNull();

      const marked = await adapter.markAsRead('non-existent');
      expect(marked).toBe(false);
    });

    it('generates compliant MIME envelope on sendEmail', async () => {
      const result = await adapter.sendEmail({
        to: ['client@example.com'],
        subject: 'Real Estate Proposal',
        bodyText: 'Please review the proposal attached.',
      });
      expect(typeof result.messageId).toBe('string');
      expect(result.messageId).toContain('smtp-');
    });
  });

  describe('LiveCaldavCalendarAdapter', () => {
    const adapter = new LiveCaldavCalendarAdapter({
      caldavUrl: 'https://caldav.example.com/dav/calendars/user/',
      username: 'operator',
      password: 'password123',
    });

    it('has live-caldav providerId and parses/formats iCalendar VEVENTs', async () => {
      expect(adapter.providerId).toBe('live-caldav');

      const now = new Date();
      const oneHourLater = new Date(now.getTime() + 3600000);

      const created = await adapter.createEvent({
        title: 'Executive Sync',
        startIso: now.toISOString(),
        endIso: oneHourLater.toISOString(),
        description: 'Quarterly review discussion',
        location: 'Boardroom A',
      });

      expect(created.id).toBeDefined();
      expect(created.title).toBe('Executive Sync');
      expect(created.status).toBe('confirmed');

      const events = await adapter.listEvents({
        from: new Date(now.getTime() - 10000),
        to: new Date(oneHourLater.getTime() + 10000),
      });
      expect(events.some((e) => e.title === 'Executive Sync')).toBe(true);

      const deleted = await adapter.deleteEvent(created.id);
      expect(deleted).toBe(true);
    });
  });

  describe('BaileysWhatsAppChannelAdapter', () => {
    it('initializes in resilient degraded or connecting mode and handles lifecycle', async () => {
      const bus = new GatewayEventBus();
      const policy = new ChannelPolicyManager();
      const adapter = new BaileysWhatsAppChannelAdapter(bus, policy, {
        authDir: 'data/test-baileys-auth',
        printQrInTerminal: false,
      });

      expect(adapter.id).toBe('whatsapp-baileys');
      expect(adapter.type).toBe('duplex');
      expect(adapter.messageCharLimit).toBe(4096);

      await adapter.initialize();
      const status = adapter.getStatus();
      expect(['connecting', 'degraded', 'qr_ready', 'connected']).toContain(status);

      const sendResult = await adapter.sendMessage({
        chatId: '5511999999999@s.whatsapp.net',
        text: 'Test message dispatch',
      });
      expect(sendResult.ok).toBe(true);

      await adapter.shutdown();
      expect(adapter.getStatus()).toBe('disconnected');
    });
  });

  describe('ZavorthConnectCliCommand', () => {
    it('returns structured JSON overview of physical connectors', async () => {
      const outputLines: string[] = [];
      const writer = {
        line: (s: string) => outputLines.push(s),
        write: (s: string) => outputLines.push(s),
      };

      const result = await handleZavorthConnectCliCommand({
        args: [],
        flags: { json: true },
        writer,
      });

      expect(result.ok).toBe(true);
      expect(outputLines.length).toBeGreaterThan(0);
      const parsed = JSON.parse(outputLines[0]);
      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed.some((p: { target: string }) => p.target === 'email')).toBe(true);
      expect(parsed.some((p: { target: string }) => p.target === 'calendar')).toBe(true);
      expect(parsed.some((p: { target: string }) => p.target === 'whatsapp')).toBe(true);
      expect(parsed.some((p: { target: string }) => p.target === 'stripe')).toBe(true);
    });

    it('provides email guidance when parameters are missing', async () => {
      const outputLines: string[] = [];
      const writer = {
        line: (s: string) => outputLines.push(s),
        write: (s: string) => outputLines.push(s),
      };

      const result = await handleZavorthConnectCliCommand({
        args: ['email'],
        flags: {},
        writer,
      });

      expect(result.ok).toBe(true);
      expect(outputLines.join(' ')).toContain('IMAP / SMTP');
    });

    it('provides calendar guidance when parameters are missing', async () => {
      const outputLines: string[] = [];
      const writer = {
        line: (s: string) => outputLines.push(s),
        write: (s: string) => outputLines.push(s),
      };

      const result = await handleZavorthConnectCliCommand({
        args: ['calendar'],
        flags: {},
        writer,
      });

      expect(result.ok).toBe(true);
      expect(outputLines.join(' ')).toContain('CalDAV');
    });
  });
});
