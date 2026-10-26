import { ChannelMeshConsistencyService } from '../../../../src/domain/channels/application/mesh/ChannelMeshConsistencyService.js';
import { ProviderMeshReadinessService } from '../../../../src/domain/providers/application/services/ProviderMeshReadinessService.js';
import { RuntimeAdapterClosureService } from '../../../../src/domain/infrastructure/application/RuntimeAdapterClosureService.js';

describe('RuntimeAdapterClosureService Intent model1', () => {
  it('closes provider and channel template runtimes without live IO', () => {
    const snapshot = new RuntimeAdapterClosureService({
      now: () => new Date('2026-05-04T21:00:00.000Z'),
    }).buildSnapshot();

    expect(snapshot.contractVersion).toBe('2026-05-04.gate-11');
    expect(snapshot.status).toBe('closed');
    expect(snapshot.summary).toEqual(
      expect.objectContaining({
        providerTemplatesClosed: 0,
        channelTemplatesClosed: 3,
        remainingProviderTemplates: 0,
        remainingProviderUnsupported: 0,
        remainingChannelTemplates: 0,
        remainingChannelUnsupported: 0,
        certificationP1Gaps: 0,
        certificationStatus: 'certified',
        releaseReady: true,
        liveExternalCallRequired: false,
        liveChannelSendRequired: false,
        secretValuesSerialized: false,
      }),
    );
    expect(snapshot.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          surface: 'channel.message',
          id: 'tlon',
          previousTier: 'p1-channel-bridge-template',
          closureStrategy: 'local-bridge-channel-runtime',
          status: 'adapter-backed',
          remainingTier: 'none',
        }),
        expect.objectContaining({
          surface: 'channel.message',
          id: 'webhooks',
          previousTier: 'p1-channel-webhook-template',
          closureStrategy: 'webhook-channel-runtime',
          status: 'adapter-backed',
          remainingTier: 'none',
        }),
        expect.objectContaining({
          surface: 'channel.message',
          id: 'zalouser',
          previousTier: 'p1-channel-bot-template',
          closureStrategy: 'bot-api-channel-runtime',
          status: 'adapter-backed',
          remainingTier: 'none',
        }),
      ]),
    );
    expect(snapshot.entries).toHaveLength(3);
    expect(snapshot.policy).toEqual(
      expect.objectContaining({
        closureIsRuntimeClassificationOnly: true,
        noProviderCalls: true,
        noLiveChannelSends: true,
        noSecretsSerialized: true,
        unsupportedChannelsStayVisible: true,
      }),
    );
  });

  it('makes Provider Mesh report zero provider templates', () => {
    const providerSnapshot = new ProviderMeshReadinessService({
      now: () => new Date('2026-05-04T21:10:00.000Z'),
    }).buildSnapshot();

    expect(providerSnapshot.summary).toEqual(
      expect.objectContaining({
        sourceProviders: 47,
        genericCompatible: 41,
        templateReady: 0,
        unsupported: 0,
        unmapped: 0,
        generatedProviderManifests: 0,
        secretValuesSerialized: false,
      }),
    );
  });

  it('makes Channel Mesh report zero unsupported routes after TLON bridge closure', () => {
    const channelSnapshot = new ChannelMeshConsistencyService({
      now: () => new Date('2026-05-04T21:20:00.000Z'),
    }).buildSnapshot();

    expect(channelSnapshot.summary).toEqual(
      expect.objectContaining({
        sourceChannels: 30,
        webhookTemplates: 0,
        bridgeTemplates: 0,
        templateReady: 0,
        unsupported: 0,
        unmapped: 0,
        secretValuesSerialized: false,
      }),
    );
    expect(channelSnapshot.summary.adapterBacked).toBeGreaterThanOrEqual(21);
    expect(channelSnapshot.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          normalizedSourceName: 'tlon',
          status: 'adapter-backed',
        }),
      ]),
    );
  });
});
