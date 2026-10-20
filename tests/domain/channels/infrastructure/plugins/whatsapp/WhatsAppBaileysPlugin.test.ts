import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const mockSend = jest.fn();
const mockEvOn = jest.fn();
const mockEnd = jest.fn();
const mockUpdateMediaMessage = jest.fn();
const mockWASocket = jest.fn(() => ({
  ev: { on: mockEvOn },
  sendMessage: mockSend,
  end: mockEnd,
  updateMediaMessage: mockUpdateMediaMessage,
  user: { id: '5511999999999@s.whatsapp.net' },
}));

const mockDownloadMedia = jest.fn();

jest.mock('@whiskeysockets/baileys', () => ({
  __esModule: true,
  default: mockWASocket,
  useMultiFileAuthState: jest.fn(async () => ({
    state: { creds: {}, keys: {} },
    saveCreds: jest.fn(),
  })),
  DisconnectReason: {
    loggedOut: 401,
    connectionClosed: 428,
  },
  downloadMediaMessage: mockDownloadMedia,
}));

jest.mock('qrcode-terminal', () => ({
  generate: jest.fn(),
}));

jest.mock('qrcode', () => ({
  toDataURL: jest.fn(async () => 'data:image/png;base64,mockqr'),
}));

describe('WhatsApp Platform Plugin (Baileys Dual-Mode)', () => {
  let tmpDir: string;
  let originalEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    originalEnv = { ...process.env };
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-wa-test-'));
    process.env.WHATSAPP_SESSION_PATH = path.join(tmpDir, 'session');
    delete process.env.WHATSAPP_MODE;
    delete process.env.WHATSAPP_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    mockSend.mockReset();
    mockEvOn.mockReset();
    mockEnd.mockReset();
    mockWASocket.mockClear();
    mockDownloadMedia.mockReset();
  });

  afterEach(() => {
    process.env = originalEnv;
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (_) {}
  });

  function createMockContext() {
    const capabilities = new Map<string, Function>();
    const events: Array<{ name: string; payload: unknown }> = [];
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
      emit: (name: string, payload: unknown) => {
        events.push({ name, payload });
      },
      dispatchInbound: (ev: unknown) => {
        inbound.push(ev);
      },
      capabilities,
      events,
      inbound,
    };

    return ctx;
  }

  it('registers in Baileys mode by default and reports Baileys status', async () => {
    const { register } = require('../../../../../../plugins/platform-whatsapp/index.js');
    const ctx = createMockContext();

    register(ctx);
    expect(ctx.registerPlatform).toHaveBeenCalled();

    const statusHandler = ctx.capabilities.get('platform.whatsapp.status');
    expect(statusHandler).toBeDefined();

    const res = await statusHandler!();
    expect(res.output.channel).toBe('whatsapp');
    expect(res.output.mode).toBe('baileys');
    expect(res.output.connected).toBe(false);
  });

  it('switches to Cloud API mode when WHATSAPP_MODE=cloud_api', async () => {
    process.env.WHATSAPP_MODE = 'cloud_api';
    process.env.WHATSAPP_TOKEN = 'mock-cloud-token';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '123456789';

    const { register } = require('../../../../../../plugins/platform-whatsapp/index.js');
    const ctx = createMockContext();

    register(ctx);
    const statusHandler = ctx.capabilities.get('platform.whatsapp.status');
    const res = await statusHandler!();

    expect(res.output.channel).toBe('whatsapp');
    expect(res.output.mode).toBe('cloud_api');
    expect(res.output.tokenPresent).toBe(true);
    expect(res.output.phoneNumberIdPresent).toBe(true);
    expect(res.output.ready).toBe(true);
  });

  it('handles Baileys QR generation and emits whatsapp:qr event', async () => {
    const { register } = require('../../../../../../plugins/platform-whatsapp/index.js');
    const ctx = createMockContext();

    let connectionUpdateHandler: Function | undefined;
    mockEvOn.mockImplementation((event: string, handler: Function) => {
      if (event === 'connection.update') {
        connectionUpdateHandler = handler;
      }
    });

    register(ctx);

    const platformSpec = (ctx.registerPlatform as jest.Mock).mock.calls[0][0];
    platformSpec.start();

    // Yield macro-task for startBaileys async setup
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(mockWASocket).toHaveBeenCalled();
    expect(connectionUpdateHandler).toBeDefined();

    // Trigger QR update
    await connectionUpdateHandler!({ qr: 'mock-qr-code-payload' });

    const qrEvent = ctx.events.find((e) => e.name === 'whatsapp:qr');
    expect(qrEvent).toBeDefined();
    expect((qrEvent?.payload as { qr: string }).qr).toBe('mock-qr-code-payload');
    platformSpec.stop();
  });

  it('handles Baileys message upsert and media download, dispatching canonical event', async () => {
    const { register } = require('../../../../../../plugins/platform-whatsapp/index.js');
    const ctx = createMockContext();

    let messageUpsertHandler: Function | undefined;
    mockEvOn.mockImplementation((event: string, handler: Function) => {
      if (event === 'messages.upsert') {
        messageUpsertHandler = handler;
      }
    });

    register(ctx);
    const platformSpec = (ctx.registerPlatform as jest.Mock).mock.calls[0][0];
    platformSpec.start();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(messageUpsertHandler).toBeDefined();

    mockDownloadMedia.mockResolvedValue(Buffer.from('mock-document-bytes'));

    const inboundMsg = {
      type: 'notify',
      messages: [
        {
          key: {
            remoteJid: '5511888888888@s.whatsapp.net',
            fromMe: false,
            id: 'msg-12345',
          },
          messageTimestamp: 1710000000,
          pushName: 'Alice',
          message: {
            documentMessage: {
              fileName: 'relatorio.pdf',
              mimetype: 'application/pdf',
            },
          },
        },
      ],
    };

    await messageUpsertHandler!(inboundMsg);

    expect(ctx.inbound.length).toBe(1);
    const event = ctx.inbound[0] as any;
    expect(event.channelId).toBe('whatsapp');
    expect(event.chatId).toBe('5511888888888@s.whatsapp.net');
    expect(event.sender.displayName).toBe('Alice');
    expect(event.message.attachments.length).toBe(1);
    expect(event.message.attachments[0].filename).toMatch(/\.pdf$/);

    platformSpec.stop();
  });
});
