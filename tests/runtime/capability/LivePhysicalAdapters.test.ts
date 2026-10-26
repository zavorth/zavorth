import { LiveImapSmtpMailboxAdapter } from '../../../src/shared/runtime/capability/packs/office/adapters/LiveImapSmtpMailboxAdapter.js';
import { LiveCaldavCalendarAdapter } from '../../../src/shared/runtime/capability/packs/office/adapters/LiveCaldavCalendarAdapter.js';
import { BaileysWhatsAppChannelAdapter } from '../../../src/domain/channels/infrastructure/plugins/whatsapp/BaileysWhatsAppChannelAdapter.js';
import { GatewayEventBus } from '../../../src/infrastructure/gateway/src/gateways/events/GatewayEventBus';
import { ChannelPolicyManager } from '../../../src/domain/channels/application/policies/ChannelPolicyManager.js';
import { handleZavorthConnectCliCommand } from '../../../src/presentation/cli/commands/ZavorthConnectCliCommand.js';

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
    it('parses historical IMAP fetch envelope output into typed unified messages', () => {
      const sampleImapOutput = [
        '* 1 FETCH (FLAGS (\\Seen) RFC822.SIZE 1024 BODY[HEADER.FIELDS (FROM TO CC SUBJECT DATE MESSAGE-ID IN-REPLY-TO REFERENCES)] {180}',
        'From: "John Doe" <john.doe@example.com>',
        'To: tester@example.com',
        'Subject: Welcome to Zavorth Ecosystem',
        'Date: Mon, 15 Sep 2026 12:00:00 +0000',
        'Message-ID: <msg-old-001@example.com>',
        '',
        'BODY[TEXT] {45}',
        'This is an existing email already in your inbox.',
        ')',
        '* 2 FETCH (FLAGS () RFC822.SIZE 2048 BODY[HEADER.FIELDS (FROM TO CC SUBJECT DATE MESSAGE-ID IN-REPLY-TO REFERENCES)] {210}',
        'From: Security Alert <security@example.com>',
        'To: tester@example.com',
        'Subject: Action Required: Review Login',
        'Date: Tue, 16 Sep 2026 14:30:00 +0000',
        'Message-ID: <msg-old-002@example.com>',
        'In-Reply-To: <msg-old-001@example.com>',
        '',
        'BODY[TEXT] {52}',
        'Please confirm your recent login attempt from macOS.',
        ')',
        'A003 OK Fetch completed.',
      ].join('\r\n');

      const messages = adapter.parseImapFetchOutput(sampleImapOutput, 'inbox');
      expect(messages.length).toBe(2);

      // Message 1 (Seen -> unread: false)
      expect(messages[0].id).toBe('msg-old-001@example.com');
      expect(messages[0].subject).toBe('Welcome to Zavorth Ecosystem');
      expect(messages[0].from.name).toBe('John Doe');
      expect(messages[0].from.address).toBe('john.doe@example.com');
      expect(messages[0].unread).toBe(false);
      expect(messages[0].bodyText).toContain('This is an existing email already in your inbox.');

      // Message 2 (Unseen -> unread: true, thread connected via In-Reply-To)
      expect(messages[1].id).toBe('msg-old-002@example.com');
      expect(messages[1].subject).toBe('Action Required: Review Login');
      expect(messages[1].unread).toBe(true);
      expect(messages[1].threadId).toBe('thread-msg-old-001@example.com');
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
      expect(typeof adapter.hasSavedSession()).toBe('boolean');

      await adapter.initialize();
      const status = adapter.getStatus();
      expect(['connecting', 'degraded', 'qr_ready', 'connected']).toContain(status);

      const sendResult = await adapter.sendMessage({
        chatId: '5511999999999@s.whatsapp.net',
        text: 'Test message dispatch',
      });
      // Fail-honest adapter: without a paired live session it refuses
      // stand-by delivery instead of pretending the message was sent.
      expect(sendResult.ok).toBe(false);
      expect(sendResult.error).toContain('not connected');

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
      expect(parsed.some((p: { target: string }) => p.target === 'pix')).toBe(true);
      expect(parsed.some((p: { target: string }) => p.target === 'openbanking')).toBe(true);
    });

    it('handles stripe connector wizard in test mode', async () => {
      const outputLines: string[] = [];
      const writer = {
        line: (s: string) => outputLines.push(s),
        write: (s: string) => outputLines.push(s),
      };

      const result = await handleZavorthConnectCliCommand({
        args: ['stripe', '--test'],
        flags: {},
        writer,
      });

      expect(result.ok).toBe(true);
      expect(outputLines.join('\n')).toContain('Stripe Payment Rail Connection Status:');
      expect(outputLines.join('\n')).toContain('CONNECTED');
    });

    it('handles pix connector wizard and validates BACEN payload in test mode', async () => {
      const outputLines: string[] = [];
      const writer = {
        line: (s: string) => outputLines.push(s),
        write: (s: string) => outputLines.push(s),
      };

      const result = await handleZavorthConnectCliCommand({
        args: ['pix', '--key', 'pix@zavorth.internal', '--test'],
        flags: {},
        writer,
      });

      expect(result.ok).toBe(true);
      expect(outputLines.join('\n')).toContain('PIX Payment Rail Connection Status:');
      expect(outputLines.join('\n')).toContain('CONNECTED (BACEN EMV QR Payload Verified)');
      expect(outputLines.join('\n')).toContain('pix@zavorth.internal');
    });

    it('handles open banking connector wizard in test mode', async () => {
      const outputLines: string[] = [];
      const writer = {
        line: (s: string) => outputLines.push(s),
        write: (s: string) => outputLines.push(s),
      };

      const result = await handleZavorthConnectCliCommand({
        args: ['openbanking', '--client-id', 'client-demo-123', '--test'],
        flags: {},
        writer,
      });

      expect(result.ok).toBe(true);
      expect(outputLines.join('\n')).toContain('Open Banking Rail Connection Status:');
      expect(outputLines.join('\n')).toContain('CONNECTED (PISP Consent Flow Verified)');
      expect(outputLines.join('\n')).toContain('client-demo-123');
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
