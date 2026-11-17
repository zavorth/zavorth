import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ChannelGatewayFactory } from '../../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayFactory';
import { loadChannelGatewayModules } from '../../../../../src/domain/channels/infrastructure/gateway/loadChannelGatewayModules.js';
import { PLATFORM_KEYS } from '../../../../../src/contracts/core/PlatformContract.js';
import { GatewayRuntime } from '../../../../../src/infrastructure/gateway/src/gateways/core/GatewayRuntime';
import { ZavorthPresentationAdapterService } from '../../../../../src/domain/surface/application/ZavorthPresentationAdapterService.js';
import { getChannelCapabilitiesService } from '../../../../../src/domain/channels/application/capabilities/ZavorthChannelCapabilitiesService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ChannelGatewayFactory', () => {
  beforeAll(async () => {
    await loadChannelGatewayModules({ force: true });
  });

  it('mirrors PLATFORM_KEYS exactly — single source of truth', () => {
    expect(ChannelGatewayFactory.listSupportedChannelIds().sort()).toEqual([...PLATFORM_KEYS].sort());
  });

  // The catalog's full id vocabulary — also the it.each table below, because
  // the registry only populates in beforeAll and a describe-time table must
  // not depend on runtime state.
  const expectedIds = [
    'matrix', 'line', 'google-chat', 'feishu', 'irc', 'qq', 'zalo', 'wecom', 'weixin', 'yuanbao',
    'sms', 'home-assistant', 'voice-call', 'google-meet', 'twitch', 'nextcloud-talk', 'mattermost',
    'synology-chat', 'clickclack', 'nostr', 'telegram', 'discord', 'slack', 'whatsapp', 'signal',
    'imessage', 'teams', 'email', 'instagram', 'a2a', 'ntfy', 'x', 'twilio', 'zulip',
  ];

  it('registers every declared webhook channel with its canonical identifier', () => {
    const registry = ChannelGatewayFactory.createAll();

    expect(ChannelGatewayFactory.listSupportedChannelIds().sort()).toEqual([...expectedIds].sort());
    expect(registry.listGateways().map((gateway) => gateway.id).sort()).toEqual([...expectedIds].sort());
  });

  it.each(expectedIds)('%s persists an unconfigured send as a local outbox receipt', async (channelId) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), `zavorth-${channelId}-`));
    const gateway = ChannelGatewayFactory.createGateway(channelId, {
      eventBus: asPartial({ emit: jest.fn() }),
      policyManager: asPartial({ verifyAccess: jest.fn(async () => true) }),
      outboxDir: path.join(root, 'outbox'),
      statusFile: path.join(root, 'status.json'),
    });

    try {
      expect(gateway).not.toBeNull();
      const delivery = await gateway!.sendMessage({ text: 'coverage message', recipients: ['test-recipient'] });
      expect(delivery).toEqual(expect.objectContaining({ ok: true, status: 'queued', transport: 'local-outbox' }));
      expect(fs.readdirSync(path.join(root, 'outbox'))).toHaveLength(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  describe('GatewayRuntime Dynamic Channel Capabilities', () => {
    it('dynamically registers adapter capabilities and applies them in presentation', async () => {
      const runtime = new GatewayRuntime();
      const mockCustomAdapter = {
        id: 'custom-mesh-adapter',
        name: 'Custom Mesh Channel',
        type: 'duplex' as const,
        messageCharLimit: 2000,
        capabilities: {
          supportsButtons: true,
          supportsMarkdown: true,
          maxButtonsPerMessage: 4,
          supportsAudio: true,
        },
        initialize: jest.fn(async () => {}),
        shutdown: jest.fn(async () => {}),
      };

      await runtime.registerChannel(mockCustomAdapter);

      const capsService = getChannelCapabilitiesService();
      expect(capsService.has('custom-mesh-adapter')).toBe(true);
      expect(capsService.supports('custom-mesh-adapter', 'supportsButtons')).toBe(true);
      expect(capsService.supports('custom-mesh-adapter', 'supportsAudio')).toBe(true);
      expect(capsService.getMaxMessageLength('custom-mesh-adapter')).toBe(2000);

      const presentation = new ZavorthPresentationAdapterService();
      const formatted = presentation.format({
        type: 'choice',
        text: 'Select an option:',
        options: ['Option A', 'Option B'],
      }, 'custom-mesh-adapter');

      expect(formatted.buttons).toBeDefined();
      expect(formatted.buttons).toHaveLength(2);
      expect(formatted.appliedCapabilities).toContain('inline-buttons');
    });
  });
});
