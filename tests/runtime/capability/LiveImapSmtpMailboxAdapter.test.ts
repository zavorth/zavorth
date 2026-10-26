import net from 'node:net';
import {
  LiveImapSmtpMailboxAdapter,
} from '../../../src/shared/runtime/capability/packs/office/adapters/LiveImapSmtpMailboxAdapter.js';
import { MimeCodec } from '../../../src/shared/runtime/capability/packs/office/adapters/MimeCodec';;

describe('LiveImapSmtpMailboxAdapter & MimeCodec (Production Grade F16.2)', () => {
  describe('MimeCodec Unit Tests', () => {
    it('decodes RFC 2047 encoded words in headers', () => {
      const b64 = '=?UTF-8?B?V2VsY29tZSB0byBaYXZvcnRo?=\r\n';
      expect(MimeCodec.decodeHeaderValue(b64.trim())).toBe('Welcome to Zavorth');

      const qp = '=?UTF-8?Q?Hello_World!?=';
      expect(MimeCodec.decodeHeaderValue(qp)).toBe('Hello World!');
    });

    it('decodes Quoted-Printable transfer encoding', () => {
      const qpInput = 'This is a multi-line=\r\n text with =3D special =C3=A9 char';
      const buf = MimeCodec.decodeQuotedPrintableToBuffer(qpInput);
      const str = buf.toString('utf8');
      expect(str).toBe('This is a multi-line text with = special é char');
    });

    it('parses address lists with names, angles, and bare addresses', () => {
      const raw = '"John Doe" <john@example.com>, support@zavorth.internal, Jane Smith <jane@example.com>';
      const parsed = MimeCodec.parseAddressList(raw);
      expect(parsed.length).toBe(3);
      expect(parsed[0]).toEqual({ name: 'John Doe', address: 'john@example.com' });
      expect(parsed[1]).toEqual({ name: 'support@zavorth.internal', address: 'support@zavorth.internal' });
      expect(parsed[2]).toEqual({ name: 'Jane Smith', address: 'jane@example.com' });
    });

    it('parses multipart message with boundary and attachment', () => {
      const rawMultipart = [
        'From: "Alert System" <alerts@example.com>',
        'To: operator@zavorth.internal',
        'Subject: Monthly Report',
        'Date: Thu, 17 Sep 2026 00:00:00 +0000',
        'Message-ID: <msg-multi-01@example.com>',
        'Content-Type: multipart/mixed; boundary="frontier"',
        '',
        '--frontier',
        'Content-Type: text/plain; charset=utf-8',
        'Content-Transfer-Encoding: 7bit',
        '',
        'Please find the attached document.',
        '',
        '--frontier',
        'Content-Type: application/pdf; name="report.pdf"',
        'Content-Disposition: attachment; filename="report.pdf"',
        'Content-Transfer-Encoding: base64',
        '',
        Buffer.from('PDF-MOCK-CONTENT-BYTES').toString('base64'),
        '',
        '--frontier--',
      ].join('\r\n');

      const parsed = MimeCodec.parseRawMessage(rawMultipart);
      expect(parsed.subject).toBe('Monthly Report');
      expect(parsed.from.address).toBe('alerts@example.com');
      expect(parsed.bodyText).toContain('Please find the attached document.');
      expect(parsed.attachments.length).toBe(1);
      expect(parsed.attachments[0].filename).toBe('report.pdf');
      expect(parsed.attachments[0].mimeType).toBe('application/pdf');
      expect(parsed.attachments[0].sizeBytes).toBe(Buffer.from('PDF-MOCK-CONTENT-BYTES').length);
      expect(parsed.attachments[0].isSandboxed).toBe(true);
    });

    it('applies RFC 5321 dot-stuffing and builds MIME envelope', () => {
      const text = '.Leading dot line\nNormal line\n.Another dot line';
      const stuffed = MimeCodec.dotStuff(text);
      expect(stuffed).toContain('..Leading dot line');
      expect(stuffed).toContain('..Another dot line');

      const envelope = MimeCodec.buildMimeEnvelope({
        from: 'sender@example.com',
        to: ['rcpt1@example.com', 'rcpt2@example.com'],
        subject: 'Dot Stuffed Test',
        bodyText: '.Line starting with dot',
        bodyHtml: '<p>.Line in HTML with dot</p>',
        messageId: 'msg-dot-123',
        host: 'smtp.example.com',
      });

      expect(envelope).toContain('From: <sender@example.com>');
      expect(envelope).toContain('To: <rcpt1@example.com>, <rcpt2@example.com>');
      expect(envelope).toContain('multipart/alternative');
      expect(envelope).toContain('..Line starting with dot');
    });
  });

  describe('Loopback Scripted Network Tests (IMAP & SMTP)', () => {
    let imapServer: net.Server;
    let smtpServer: net.Server;
    let imapPort: number;
    let smtpPort: number;
    const activeSockets = new Set<net.Socket>();

    beforeAll(async () => {
      // 1. In-memory Mock IMAP Server
      await new Promise<void>((resolve) => {
        imapServer = net.createServer((socket) => {
          activeSockets.add(socket);
          socket.on('error', () => {});
          socket.on('close', () => activeSockets.delete(socket));

          socket.write('* OK IMAP4rev1 Service Ready\r\n');

          socket.on('data', (data) => {
            const cmd = data.toString('utf8').trim();

            if (cmd.includes('LOGIN')) {
              socket.write('A001 OK LOGIN completed\r\n');
            } else if (cmd.includes('SELECT')) {
              if (cmd.includes('SENT') || cmd.includes('sent')) {
                socket.write('* 0 EXISTS\r\nA002 OK [READ-WRITE] SELECT completed\r\n');
              } else {
                socket.write('* 1 EXISTS\r\n* 1 RECENT\r\n* OK [UIDVALIDITY 12345] UID\r\nA002 OK [READ-WRITE] SELECT completed\r\n');
              }
            } else if (cmd.includes('FETCH')) {
              const mimeBody = [
                'From: sender@mock.com',
                'To: operator@mock.com',
                'Subject: Mock Inbound Email',
                'Date: Thu, 17 Sep 2026 01:00:00 +0000',
                'Message-ID: <mock-msg-999@mock.com>',
                '',
                'Hello from the mock IMAP socket!',
              ].join('\r\n');

              const response = `* 1 FETCH (FLAGS (\\Seen) RFC822.SIZE ${mimeBody.length} BODY[] {${mimeBody.length}}\r\n${mimeBody}\r\n)\r\nA003 OK FETCH completed\r\n`;
              socket.write(response);
            } else if (cmd.includes('LOGOUT')) {
              socket.write('* BYE IMAP4rev1 Server logging out\r\nA004 OK LOGOUT completed\r\n');
              socket.end();
            }
          });
        });

        imapServer.listen(0, '127.0.0.1', () => {
          const addr = imapServer.address() as net.AddressInfo;
          imapPort = addr.port;
          resolve();
        });
      });

      // 2. In-memory Mock SMTP Server
      await new Promise<void>((resolve) => {
        smtpServer = net.createServer((socket) => {
          activeSockets.add(socket);
          socket.on('error', () => {});
          socket.on('close', () => activeSockets.delete(socket));

          socket.write('220 smtp.mock.com ESMTP ZavorthMock\r\n');
          let authStep = 0;

          socket.on('data', (data) => {
            const line = data.toString('utf8').trim();

            if (line.startsWith('EHLO')) {
              socket.write('250-smtp.mock.com\r\n250-8BITMIME\r\n250 AUTH LOGIN PLAIN\r\n');
            } else if (line === 'AUTH LOGIN') {
              authStep = 1;
              socket.write('334 VXNlcm5hbWU6\r\n'); // Username:
            } else if (authStep === 1) {
              authStep = 2;
              socket.write('334 UGFzc3dvcmQ6\r\n'); // Password:
            } else if (authStep === 2) {
              authStep = 0;
              socket.write('235 2.7.0 Authentication successful\r\n');
            } else if (line.startsWith('AUTH PLAIN')) {
              socket.write('235 2.7.0 Authentication successful\r\n');
            } else if (line.startsWith('MAIL FROM:')) {
              socket.write('250 2.1.0 Ok\r\n');
            } else if (line.startsWith('RCPT TO:')) {
              socket.write('250 2.1.5 Ok\r\n');
            } else if (line === 'DATA') {
              socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
            } else if (data.toString('utf8').includes('\r\n.\r\n') || line === '.') {
              socket.write('250 2.0.0 Ok: queued as 4N5jK7087z\r\n');
            } else if (line === 'QUIT') {
              socket.write('221 2.0.0 Bye\r\n');
              socket.end();
            }
          });
        });

        smtpServer.listen(0, '127.0.0.1', () => {
          const addr = smtpServer.address() as net.AddressInfo;
          smtpPort = addr.port;
          resolve();
        });
      });
    });

    afterAll(async () => {
      for (const socket of activeSockets) {
        if (!socket.destroyed) {
          socket.destroy();
        }
      }
      activeSockets.clear();
      await new Promise<void>((r) => imapServer.close(() => r()));
      await new Promise<void>((r) => smtpServer.close(() => r()));
    });

    it('performs live testConnection() against loopback IMAP and SMTP servers', async () => {
      const adapter = new LiveImapSmtpMailboxAdapter({
        imapHost: '127.0.0.1',
        imapPort,
        smtpHost: '127.0.0.1',
        smtpPort,
        username: 'operator@mock.com',
        password: 'password123',
        secure: false,
        rejectUnauthorized: false,
      });

      const result = await adapter.testConnection();
      expect(result.imapOk).toBe(true);
      expect(result.smtpOk).toBe(true);
      expect(result.latencyMs).toBeGreaterThan(0);
      expect(result.error).toBeUndefined();

      const metrics = adapter.getMetrics();
      expect(metrics.errorCount).toBe(0);
      expect(metrics.connectionLatencyMs).toBeGreaterThan(0);
    });

    it('fetches physical threads from loopback IMAP server', async () => {
      const adapter = new LiveImapSmtpMailboxAdapter({
        imapHost: '127.0.0.1',
        imapPort,
        smtpHost: '127.0.0.1',
        smtpPort,
        username: 'operator@mock.com',
        password: 'password123',
        secure: false,
        rejectUnauthorized: false,
      });

      const threads = await adapter.fetchThreads('inbox', 5);
      expect(threads.length).toBeGreaterThan(0);
      expect(threads[0].subject).toBe('Mock Inbound Email');
      expect(threads[0].messages[0].from.address).toBe('sender@mock.com');
      expect(threads[0].messages[0].bodyText).toContain('Hello from the mock IMAP socket!');

      const metrics = adapter.getMetrics();
      expect(metrics.messagesProcessedCount).toBeGreaterThan(0);
      expect(metrics.lastSyncAt).not.toBeNull();
    });

    it('dispatches physical email via loopback SMTP server and records queued ID', async () => {
      const adapter = new LiveImapSmtpMailboxAdapter({
        imapHost: '127.0.0.1',
        imapPort,
        smtpHost: '127.0.0.1',
        smtpPort,
        username: 'operator@mock.com',
        password: 'password123',
        secure: false,
        rejectUnauthorized: false,
      });

      const sendResult = await adapter.sendEmail({
        to: ['client@domain.com'],
        cc: ['manager@domain.com'],
        subject: 'Proposal Review',
        bodyText: 'Please review the agreement.\n.This line begins with dot.',
        bodyHtml: '<p>Please review the agreement.</p>',
      });

      expect(sendResult.messageId).toBeDefined();
      expect(sendResult.threadId).toBeDefined();

      const sentThreads = await adapter.fetchThreads('sent', 5);
      expect(sentThreads.some((t) => t.subject === 'Proposal Review')).toBe(true);
    });
  });
});
