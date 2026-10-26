import fs from 'node:fs';
import path from 'node:path';
import {
  BaileysWhatsAppChannelAdapter,
} from '../../../../../../src/domain/channels/infrastructure/plugins/whatsapp/BaileysWhatsAppChannelAdapter.js';
import { GatewayEventBus } from '../../../../../../src/infrastructure/gateway/src/gateways/events/GatewayEventBus';
import { ChannelPolicyManager } from '../../../../../../src/domain/channels/application/policies/ChannelPolicyManager.js';
import { SecurityAuditLogger } from '../../../../../../src/domain/security/application/services/SecurityAuditLogger.js';
import { LogRepository } from '../../../../../../src/shared/infrastructure/storage/LogRepository.js';

describe('BaileysWhatsAppChannelAdapter (Production Grade F16.2)', () => {
  const testAuthDir = path.resolve('data/test-baileys-lifecycle-auth');

  beforeEach(() => {
    if (fs.existsSync(testAuthDir)) {
      const files = fs.readdirSync(testAuthDir);
      for (const file of files) {
        fs.unlinkSync(path.join(testAuthDir, file));
      }
    }
  });

  afterAll(() => {
    if (fs.existsSync(testAuthDir)) {
      const files = fs.readdirSync(testAuthDir);
      for (const file of files) {
        fs.unlinkSync(path.join(testAuthDir, file));
      }
      fs.rmdirSync(testAuthDir);
    }
  });

  it('manages saved session status and detects existing credentials', () => {
    const bus = new GatewayEventBus();
    const policy = new ChannelPolicyManager();
    const adapter = new BaileysWhatsAppChannelAdapter(bus, policy, {
      authDir: testAuthDir,
      printQrInTerminal: false,
    });

    expect(adapter.hasSavedSession()).toBe(false);

    fs.mkdirSync(testAuthDir, { recursive: true });
    fs.writeFileSync(
      path.join(testAuthDir, 'creds.json'),
      JSON.stringify({ noiseKey: 'test', registrationId: 12345 }),
    );

    expect(adapter.hasSavedSession()).toBe(true);
  });

  it('atomically purges credentials on loggedOut or explicit purge', () => {
    const bus = new GatewayEventBus();
    const policy = new ChannelPolicyManager();
    const adapter = new BaileysWhatsAppChannelAdapter(bus, policy, {
      authDir: testAuthDir,
      printQrInTerminal: false,
    });

    fs.mkdirSync(testAuthDir, { recursive: true });
    fs.writeFileSync(path.join(testAuthDir, 'creds.json'), '{"test":"credentials"}');
    fs.writeFileSync(path.join(testAuthDir, 'session-key.json'), '{"key":"secret"}');

    expect(fs.existsSync(path.join(testAuthDir, 'creds.json'))).toBe(true);

    adapter.purgeAuthCredentials();

    expect(fs.existsSync(path.join(testAuthDir, 'creds.json'))).toBe(false);
    expect(fs.existsSync(path.join(testAuthDir, 'session-key.json'))).toBe(false);
    expect(adapter.hasSavedSession()).toBe(false);
  });

  it('extracts text from various WhatsApp message wrappers', () => {
    const bus = new GatewayEventBus();
    const policy = new ChannelPolicyManager();
    const adapter = new BaileysWhatsAppChannelAdapter(bus, policy, {
      authDir: testAuthDir,
      printQrInTerminal: false,
    });

    expect(adapter.extractMessageText({ conversation: 'Hello world' })).toBe('Hello world');
    expect(
      adapter.extractMessageText({
        extendedTextMessage: { text: 'Extended text with preview' },
      }),
    ).toBe('Extended text with preview');
    expect(
      adapter.extractMessageText({
        imageMessage: { caption: 'Image caption' },
      }),
    ).toBe('Image caption');
    expect(
      adapter.extractMessageText({
        documentMessage: { caption: 'PDF attachment note' },
      }),
    ).toBe('PDF attachment note');
    expect(
      adapter.extractMessageText({
        ephemeralMessage: {
          message: {
            conversation: 'Disappearing text message',
          },
        },
      }),
    ).toBe('Disappearing text message');
    expect(
      adapter.extractMessageText({
        viewOnceMessage: {
          message: {
            imageMessage: { caption: 'Secret photo caption' },
          },
        },
      }),
    ).toBe('Secret photo caption');
    expect(adapter.extractMessageText(undefined)).toBe('');
  });

  it('initializes, tracks lifecycle metrics, and handles graceful shutdown', async () => {
    const bus = new GatewayEventBus();
    const policy = new ChannelPolicyManager();
    const auditLogger = new SecurityAuditLogger(new LogRepository());
    const adapter = new BaileysWhatsAppChannelAdapter(
      bus,
      policy,
      {
        authDir: testAuthDir,
        printQrInTerminal: false,
      },
      auditLogger,
    );

    expect(adapter.getStatus()).toBe('uninitialized');

    await adapter.initialize();
    expect(['connecting', 'degraded', 'qr_ready', 'connected']).toContain(adapter.getStatus());

    const sendRes = await adapter.sendMessage({
      chatId: '5511988887777@s.whatsapp.net',
      text: 'Production automated test verification',
    });
    // The unconnected client refuses honestly instead of inventing a queued delivery.
    expect(sendRes.ok).toBe(false);
    expect(String(sendRes.error)).toMatch(/not connected/i);
    expect(String(sendRes.error)).toMatch(/zavorth connect whatsapp/u);

    const metrics = adapter.getMetrics();
    expect(metrics.messagesSentCount).toBe(0);

    await adapter.shutdown();
    expect(adapter.getStatus()).toBe('disconnected');
  });
});
