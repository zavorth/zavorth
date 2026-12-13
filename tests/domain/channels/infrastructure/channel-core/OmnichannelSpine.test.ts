import {
  ChannelGatewayRegistry,
  defaultChannelGatewayRegistry,
} from '../../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayRegistry';
import { CentralChannelRuntimeService } from '../../../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import type { IChannelGatewayAdapter } from '../../../../../src/domain/channels/infrastructure/channel-core/ChannelGatewayAdapterContract.js';

describe('Phase 4: Omnichannel Spine & Surface Platform Descriptors', () => {
  it('registers surface platform descriptors with capability attributes', () => {
    const registry = new ChannelGatewayRegistry();
    const descriptors = registry.listPlatformDescriptors();
    const ids = descriptors.map((d) => d.id);

    expect(ids).toContain('telegram');
    expect(ids).toContain('discord');
    expect(ids).toContain('whatsapp');
    expect(ids).toContain('slack');
    expect(ids).toContain('signal');
    expect(ids).toContain('imessage');
    expect(ids).toContain('teams');
    expect(ids).toContain('email');
    expect(ids).toContain('instagram');
    expect(ids).toContain('cli');
    expect(ids).toContain('web');
  });

  it('correctly discriminates public surfaces from local surfaces', () => {
    const registry = defaultChannelGatewayRegistry;

    // Public multi-tenant surfaces
    expect(registry.isPublicSurface('telegram')).toBe(true);
    expect(registry.isPublicSurface('discord')).toBe(true);
    expect(registry.isPublicSurface('whatsapp')).toBe(true);
    expect(registry.isPublicSurface('slack')).toBe(true);
    expect(registry.isPublicSurface('signal')).toBe(true);

    // Local / private surfaces
    expect(registry.isPublicSurface('cli')).toBe(false);
    expect(registry.isPublicSurface('web')).toBe(false);
  });

  it('probes channel readiness dynamically using adapter probeReadiness', async () => {
    const registry = defaultChannelGatewayRegistry;
    const telegram = registry.resolvePlatformDescriptor('telegram');
    expect(telegram).toBeDefined();

    // With empty env
    const unconfigured = await telegram!.probeReadiness({});
    expect(unconfigured.ready).toBe(false);
    expect(unconfigured.status).toBe('warn');
    expect(unconfigured.reason).toContain('not configured');

    // With token and allowlist
    const configured = await telegram!.probeReadiness({
      TELEGRAM_BOT_TOKEN: 'mock-token',
      TELEGRAM_ALLOWED_USER_IDS: '12345',
    });
    expect(configured.ready).toBe(true);
    expect(configured.status).toBe('pass');
  });

  it('delivers outbound messages through CentralChannelRuntimeService to registered adapters', async () => {
    const runtime = new CentralChannelRuntimeService();
    const deliveredMessages: Array<{ chatId?: string; text?: string }> = [];

    const mockAdapter: IChannelGatewayAdapter = {
      platform: 'discord',
      async sendMessage(payload: unknown) {
        deliveredMessages.push(payload as { chatId?: string; text?: string });
      },
    } as unknown as IChannelGatewayAdapter;

    runtime.registerChannelAdapter(mockAdapter);

    const receipt = await runtime.deliverOutbound({
      channelId: 'discord',
      target: 'channel-999',
      message: 'Hello omnichannel world',
    });

    expect(receipt.ok).toBe(true);
    expect(receipt.status).toBe('delivered');
    expect(receipt.channelId).toBe('discord');
    expect(deliveredMessages).toHaveLength(1);
    expect(deliveredMessages[0].text).toBe('Hello omnichannel world');
  });

  it('honestly reports failure when channel is unconfigured without pretending success', async () => {
    const runtime = new CentralChannelRuntimeService();

    // Signal without credentials
    const receipt = await runtime.deliverOutbound({
      channelId: 'signal',
      target: '+1234567890',
      message: 'Will fail honestly',
    });

    expect(receipt.ok).toBe(false);
    expect(['failed', 'pending']).toContain(receipt.status);
    expect(receipt.error).toBeDefined();
  });
});
