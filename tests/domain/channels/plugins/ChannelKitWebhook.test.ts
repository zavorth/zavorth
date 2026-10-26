import { defineWebhookChannel } from '../../../../src/domain/channels/application/plugins/defineWebhookChannel.js';
import type { WebhookGatewayOptions } from '../../../../src/infrastructure/gateway/src/gateways/WebhookGateway';

/**
 * Channel-kit conformance (P8/S2.a): the webhook archetype generates the
 * ENTIRE plugin from one declarative object — the gateway class absorbs the
 * lifecycle boilerplate and the manifest is honest and validated.
 */

const kit = defineWebhookChannel({
  id: 'kit-proof',
  label: 'Kit Proof',
  envRef: 'KIT_PROOF_WEBHOOK_URL',
  isConfigured: () => Boolean(String(process.env.KIT_PROOF_WEBHOOK_URL || '').trim()),
  outboxDir: () => 'data/runtime/outbox/kit-proof',
  statusFile: () => 'data/runtime/status/kit-proof.json',
  setupHint: 'Set KIT_PROOF_WEBHOOK_URL to enable.',
  readyHint: 'Kit Proof webhook configured.',
  mapInbound: (payload) => {
    const rawText = String((payload as { text?: string }).text || '').trim();
    if (!rawText) return null;
    return {
      userId: String((payload as { user?: string }).user || 'kit-user'),
      chatId: String((payload as { chat?: string }).chat || 'kit-proof'),
      rawText,
    };
  },
});

describe('defineWebhookChannel — the webhook channel kit (P8/S2.a)', () => {
  it('generates a WebhookGateway subclass with the channel identity', () => {
    const gateway = new kit.gatewayClass({} as WebhookGatewayOptions);
    expect(gateway.id).toBe('kit-proof');
    expect(gateway.name).toBe('Kit Proof');
    expect(gateway.describe().webhookPath).toBe('/api/webhooks/kit-proof');
    expect(gateway.describe().doctorCommand).toBe('/channels doctor kit-proof');
  });

  it('honors the channel config predicate for enabled/configured/next-step', () => {
    const gateway = new kit.gatewayClass({} as WebhookGatewayOptions);
    const before = String(process.env.KIT_PROOF_WEBHOOK_URL || '');
    try {
      delete process.env.KIT_PROOF_WEBHOOK_URL;
      expect(gateway.resolveConfigured()).toBe(false);
      expect(gateway.resolveEnabled()).toBe(false);
      expect(gateway.describe().operatorNextStep).toBe('Set KIT_PROOF_WEBHOOK_URL to enable.');
      process.env.KIT_PROOF_WEBHOOK_URL = 'https://hooks.kit-proof.test';
      expect(gateway.resolveConfigured()).toBe(true);
      expect(gateway.describe().operatorNextStep).toBe('Kit Proof webhook configured.');
    } finally {
      if (before) process.env.KIT_PROOF_WEBHOOK_URL = before;
      else delete process.env.KIT_PROOF_WEBHOOK_URL;
    }
  });

  it('maps the platform payload through the channel UNIQUE delta (mapInbound)', () => {
    const gateway = new kit.gatewayClass({} as WebhookGatewayOptions) as unknown as {
      // the base class exercises the protected mapper through the public
      // ingest path; for the kit test we verify the declared delta directly.
      extractInboundPayload: (payload: Record<string, unknown>) => unknown;
    };
    expect(gateway.extractInboundPayload({ text: 'hello', user: 'u1', chat: 'c1' })).toMatchObject({
      userId: 'u1',
      chatId: 'c1',
      rawText: 'hello',
    });
    expect(gateway.extractInboundPayload({ text: '   ' })).toBeNull();
  });

  it('produces a validated ChannelPlugin with an honest manifest', () => {
    expect(kit.plugin.manifest.id).toBe('kit-proof');
    expect(kit.plugin.manifest.capabilities).toMatchObject({
      sendMessage: true,
      webhookIngress: true,
      editMessages: false,
      interactiveApprovals: false,
    });
    expect(kit.plugin.manifest.credentials).toEqual([
      { name: 'webhook', envRef: 'KIT_PROOF_WEBHOOK_URL', required: true },
    ]);
    expect(typeof kit.plugin.module.createGateway).toBe('function');
    expect(kit.plugin.module.isConfigured()).toBe(false);
  });

  it('rejects a definition without an id (fail-closed)', () => {
    expect(() =>
      defineWebhookChannel({
        id: '',
        label: 'X',
        isConfigured: () => true,
        outboxDir: () => 'x',
        statusFile: () => 'x',
        setupHint: '',
        readyHint: '',
        mapInbound: () => null,
      }),
    ).toThrow(/non-empty id/);
  });
});
