import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const mockSendMail = jest.fn();
const mockTransporterClose = jest.fn();
const mockCreateTransport = jest.fn(() => ({
  sendMail: mockSendMail,
  close: mockTransporterClose,
}));

jest.mock('nodemailer', () => ({
  createTransport: mockCreateTransport,
}));

const mockImapConnect = jest.fn();
const mockImapLogout = jest.fn();
const mockImapClose = jest.fn();
const mockGetMailboxLock = jest.fn();
const mockSearch = jest.fn();
const mockDownload = jest.fn();
const mockMessageFlagsAdd = jest.fn();

const mockSimpleParser = jest.fn();

jest.mock('imapflow', () => ({
  ImapFlow: jest.fn().mockImplementation(() => ({
    connect: mockImapConnect,
    logout: mockImapLogout,
    close: mockImapClose,
    getMailboxLock: mockGetMailboxLock,
    search: mockSearch,
    download: mockDownload,
    messageFlagsAdd: mockMessageFlagsAdd,
  })),
}));

jest.mock('mailparser', () => ({
  simpleParser: mockSimpleParser,
}));

describe('Email Platform Plugin (Nodemailer & Imapflow)', () => {
  let originalEnv: NodeJS.ProcessEnv;
  let tmpDir: string;

  beforeEach(() => {
    originalEnv = { ...process.env };
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-email-test-'));

    process.env.EMAIL_SMTP_HOST = 'smtp.test.com';
    process.env.EMAIL_SMTP_USER = 'agent@test.com';
    process.env.EMAIL_SMTP_PASS = 'secret123';
    process.env.EMAIL_IMAP_HOST = 'imap.test.com';

    mockSendMail.mockReset();
    mockTransporterClose.mockReset();
    mockCreateTransport.mockClear();
    mockImapConnect.mockReset();
    mockImapLogout.mockReset();
    mockImapClose.mockReset();
    mockGetMailboxLock.mockReset();
    mockSearch.mockReset();
    mockDownload.mockReset();
    mockMessageFlagsAdd.mockReset();
    mockSimpleParser.mockReset();
  });

  afterEach(() => {
    process.env = originalEnv;
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (_) {}
  });

  function createMockContext() {
    const capabilities = new Map<string, Function>();
    const inbound: unknown[] = [];

    const ctx = {
      getLogger: () => ({
        info: jest.fn(),
        warn: jest.fn(),
        debug: jest.fn(),
        error: jest.fn(),
      }),
      bindCapability: (id: string, handler: Function) => {
        capabilities.set(id, handler);
      },
      bindChannel: jest.fn(),
      registerPlatform: jest.fn(),
      requestPermission: jest.fn(async () => true),
      dispatchInbound: (ev: unknown) => {
        inbound.push(ev);
      },
      capabilities,
      inbound,
    };

    return ctx;
  }

  it('reports configured status when credentials are present', async () => {
    const { register } = require('../../../../plugins/platform-email/index.js');
    const ctx = createMockContext();

    register(ctx);
    const statusHandler = ctx.capabilities.get('platform.email.status');
    const res = await statusHandler!();

    expect(res.output.platform).toBe('email');
    expect(res.output.configured).toBe(true);
    expect(res.output.smtpConfigured).toBe(true);
    expect(res.output.imapConfigured).toBe(true);
  });

  it('sends email with text, html and attachments via nodemailer', async () => {
    const { register } = require('../../../../plugins/platform-email/index.js');
    const ctx = createMockContext();

    register(ctx);
    const sendHandler = ctx.capabilities.get('platform.email.send');

    mockSendMail.mockResolvedValue({
      messageId: '<test-msg-id-123@smtp.test.com>',
    });

    const testAttachment = path.join(tmpDir, 'planilha.csv');
    fs.writeFileSync(testAttachment, 'col1,col2\nval1,val2');

    const result = await sendHandler!({
      input: {
        to: 'client@example.com',
        subject: 'Relatório Mensal',
        text: 'Segue o relatório em anexo.',
        html: '<p>Segue o <b>relatório</b> em anexo.</p>',
        attachments: [testAttachment],
      },
    });

    expect(result.output.ok).toBe(true);
    expect(result.output.delivered).toBe(true);
    expect(result.output.messageId).toBe('<test-msg-id-123@smtp.test.com>');

    expect(mockSendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'agent@test.com',
        to: 'client@example.com',
        subject: 'Relatório Mensal',
        text: 'Segue o relatório em anexo.',
        html: '<p>Segue o <b>relatório</b> em anexo.</p>',
        attachments: [
          expect.objectContaining({
            filename: 'planilha.csv',
            path: testAttachment,
          }),
        ],
      })
    );
  });

  it('fetches unread emails, parses attachments, and marks as seen via imapflow', async () => {
    const { register } = require('../../../../plugins/platform-email/index.js');
    const ctx = createMockContext();

    const mockLockRelease = jest.fn();
    mockGetMailboxLock.mockResolvedValue({
      release: mockLockRelease,
    });

    mockSearch.mockResolvedValue([101]);
    mockDownload.mockResolvedValue({
      content: Buffer.from('RAW_EMAIL_CONTENT'),
    });

    mockSimpleParser.mockResolvedValue({
      from: { value: [{ address: 'sender@client.com', name: 'Client Alice' }] },
      subject: 'Dúvida sobre proposta',
      text: 'Olá, envio o documento com dúvidas.',
      date: new Date('2026-03-10T12:00:00Z'),
      messageId: '<rfc822-msg-id@client.com>',
      attachments: [
        {
          filename: 'duvidas.pdf',
          contentType: 'application/pdf',
          size: 1024,
          content: Buffer.from('FAKE_PDF_BYTES'),
        },
      ],
    });

    register(ctx);
    const platformSpec = (ctx.registerPlatform as jest.Mock).mock.calls[0][0];

    // Trigger start (runs initial check)
    platformSpec.start();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(mockImapConnect).toHaveBeenCalled();
    expect(mockSearch).toHaveBeenCalledWith({ seen: false });
    expect(mockSimpleParser).toHaveBeenCalled();
    expect(mockMessageFlagsAdd).toHaveBeenCalledWith({ uid: 101 }, ['\\Seen']);

    expect(ctx.inbound.length).toBe(1);
    const event = ctx.inbound[0] as any;
    expect(event.channelId).toBe('email');
    expect(event.chatId).toBe('sender@client.com');
    expect(event.sender.displayName).toBe('Client Alice');
    expect(event.message.text).toBe('Olá, envio o documento com dúvidas.');
    expect(event.message.attachments.length).toBe(1);
    expect(event.message.attachments[0].filename).toBe('duvidas.pdf');
    expect(fs.existsSync(event.message.attachments[0].path)).toBe(true);

    platformSpec.stop();
  });
});
