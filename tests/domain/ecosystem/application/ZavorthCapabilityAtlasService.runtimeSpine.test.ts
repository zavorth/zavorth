import { ZavorthCapabilityAtlasService } from '../../../../src/domain/ecosystem/application/ZavorthCapabilityAtlasService.js';
import type { ChannelGatewayRegistry } from '../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayRegistry';
import type { SurfacePlatformDescriptor } from '../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayRegistry';
import type { ZavorthProviderActivationRoute } from '../../../../src/domain/providers/application/services/ZavorthProviderActivationService.js';
import path from 'node:path';

function fakeProviderRoute(overrides: Partial<ZavorthProviderActivationRoute> = {}): ZavorthProviderActivationRoute {
  return {
    id: 'sample-provider-a',
    label: 'Sample Provider A',
    status: 'ready',
    liveReady: true,
    catalogReady: true,
    defaultRouteAllowed: true,
    adapterKind: 'native',
    executionReady: true,
    liveProofCommand: 'zavorth providers doctor sample-provider-a',
    setupAction: 'Configure credentials for Sample Provider A.',
    connectorAction: 'Install the Sample Provider A connector.',
    credentialRefs: ['SAMPLE_PROVIDER_TOKEN'],
    modalities: ['text'],
    modelCount: 3,
    ...overrides,
  };
}

function fakeRegistry(descriptors: SurfacePlatformDescriptor[]): Pick<ChannelGatewayRegistry, 'listPlatformDescriptors'> {
  return { listPlatformDescriptors: () => descriptors };
}

function fakeDescriptor(overrides: Partial<SurfacePlatformDescriptor> = {}): SurfacePlatformDescriptor {
  return {
    id: 'sample-channel',
    label: 'Sample Channel',
    category: 'channels',
    riskPosture: 'external-gated',
    isPublicSurface: true,
    maxMessageLength: 1000,
    supportsMedia: true,
    supportsInteractiveApprovals: false,
    probeReadiness: (env) => ({
      ready: Boolean(env && env.SAMPLE_TOKEN),
      status: env && env.SAMPLE_TOKEN ? 'pass' : 'warn',
      mode: env && env.SAMPLE_TOKEN ? 'live' : 'unavailable',
      reason: env && env.SAMPLE_TOKEN ? 'token detected' : 'sample token missing',
      fixCommand: 'zavorth channels sample-channel',
    }),
    ...overrides,
  };
}

describe('ZavorthCapabilityAtlasService runtime spine', () => {
  const now = () => new Date('2026-09-27T12:00:00.000Z');
  const projectRoot = path.resolve(__dirname, '../../');

  it('derives runtime capabilities from the descriptor registry with probed readiness', () => {
    const service = new ZavorthCapabilityAtlasService({
      projectRoot,
      now,
      env: { SAMPLE_TOKEN: 'configured' },
      channelDescriptorRegistry: fakeRegistry([fakeDescriptor()]),
    });

    const snapshot = service.buildSnapshot();

    expect(snapshot.contractVersion).toBe('2026-09-27.capability-atlas.v2');
    expect(snapshot.runtimeCapabilities).toEqual([
      expect.objectContaining({
        id: 'sample-channel',
        label: 'Sample Channel',
        category: 'channels',
        riskPosture: 'external-gated',
        isPublicSurface: true,
        readiness: expect.objectContaining({
          status: 'pass',
          mode: 'live',
          reason: 'token detected',
          fixCommand: 'zavorth channels sample-channel',
        }),
      }),
    ]);
  });

  it('probes the real environment when no env override is provided', () => {
    const service = new ZavorthCapabilityAtlasService({
      projectRoot,
      now,
      channelDescriptorRegistry: fakeRegistry([fakeDescriptor()]),
    });

    const [capability] = service.buildSnapshot().runtimeCapabilities;

    expect(capability.readiness.status).toBe('warn');
    expect(capability.readiness.mode).toBe('unavailable');
    expect(capability.readiness.fixCommand).toBe('zavorth channels sample-channel');
  });

  it('answers honestly when the readiness probe is async', () => {
    const asyncProbeDescriptor = fakeDescriptor({
      probeReadiness: async () => ({ ready: true, status: 'pass', mode: 'live' }),
    });
    const service = new ZavorthCapabilityAtlasService({
      projectRoot,
      now,
      channelDescriptorRegistry: fakeRegistry([asyncProbeDescriptor]),
    });

    const [capability] = service.buildSnapshot().runtimeCapabilities;

    expect(capability.readiness.status).toBe('warn');
    expect(capability.readiness.reason).toContain('async');
    expect(capability.readiness.fixCommand).toBe('zavorth channels atlas');
  });

  it('exposes the runtime spine and activation commands in the LLM context block', () => {
    const service = new ZavorthCapabilityAtlasService({
      projectRoot,
      now,
      env: {},
      channelDescriptorRegistry: fakeRegistry([fakeDescriptor()]),
    });

    const block = service.buildSnapshot().llmContextBlock;

    expect(block).toContain('Runtime capability spine');
    expect(block).toContain('sample-channel [channels; external-gated; public]: readiness=warn/unavailable');
    expect(block).toContain('activate: zavorth channels sample-channel');
    expect(block).toContain('Execution rule');
  });

  it('defaults the risk posture of unclassified descriptors to safe-read', () => {
    const unclassified = fakeDescriptor();
    (unclassified as { riskPosture?: string }).riskPosture = undefined;
    const service = new ZavorthCapabilityAtlasService({
      projectRoot,
      now,
      channelDescriptorRegistry: fakeRegistry([unclassified]),
    });

    expect(service.buildSnapshot().runtimeCapabilities[0].riskPosture).toBe('safe-read');
  });

  it('renders the runtime spine in the text view', () => {
    const service = new ZavorthCapabilityAtlasService({
      projectRoot,
      now,
      env: {},
      channelDescriptorRegistry: fakeRegistry([fakeDescriptor()]),
    });

    const text = service.renderText();

    expect(text).toContain('Runtime capability spine (live boot view):');
    expect(text).toContain('sample-channel: readiness=warn/unavailable; activate: zavorth channels sample-channel');
  });

  it('maps provider activation routes onto the runtime spine with honest readiness', () => {
    const service = new ZavorthCapabilityAtlasService({
      projectRoot,
      now,
      env: { SAMPLE_TOKEN: 'configured' },
      channelDescriptorRegistry: fakeRegistry([]),
      providerActivationRoutes: [
        fakeProviderRoute(),
        fakeProviderRoute({
          id: 'sample-provider-b',
          label: 'Sample Provider B',
          status: 'attention',
          liveReady: false,
          executionReady: false,
          setupAction: 'Set the base URL to complete the route.',
        }),
        fakeProviderRoute({
          id: 'sample-provider-c',
          label: 'Sample Provider C',
          status: 'blocked',
          liveReady: false,
          catalogReady: false,
          executionReady: false,
          adapterKind: 'aggregator',
          connectorAction: 'Install the Sample Provider C connector.',
        }),
      ],
    });

    const [a, b, c] = service.buildSnapshot().runtimeCapabilities;

    expect(a).toMatchObject({
      id: 'sample-provider-a',
      category: 'providers',
      riskPosture: 'external-gated',
      isPublicSurface: false,
      readiness: { status: 'pass', mode: 'live', fixCommand: 'zavorth providers doctor sample-provider-a' },
    });
    expect(b.readiness).toMatchObject({ status: 'warn', mode: 'degraded', reason: 'Set the base URL to complete the route.' });
    expect(c.readiness).toMatchObject({ status: 'fail', mode: 'unavailable', reason: 'Install the Sample Provider C connector.' });
  });

  it('summarizes ready providers and details only the actionable ones in the LLM context block', () => {
    const service = new ZavorthCapabilityAtlasService({
      projectRoot,
      now,
      env: {},
      channelDescriptorRegistry: fakeRegistry([]),
      providerActivationRoutes: [
        fakeProviderRoute(),
        fakeProviderRoute({
          id: 'sample-provider-b',
          label: 'Sample Provider B',
          status: 'attention',
          liveReady: false,
          executionReady: false,
          setupAction: 'Fill the API key.',
        }),
      ],
    });

    const block = service.buildSnapshot().llmContextBlock;

    expect(block).toContain('providers: 1 execution-ready (sample-provider-a).');
    expect(block).toContain('sample-provider-b [providers; external-gated]: readiness=warn (Fill the API key.); prove with: zavorth providers doctor sample-provider-a.');
    expect(block).not.toContain('sample-provider-a [providers; external-gated]');
  });

  it('omits the provider section when no activation routes were provided', () => {
    const service = new ZavorthCapabilityAtlasService({
      projectRoot,
      now,
      env: {},
      channelDescriptorRegistry: fakeRegistry([fakeDescriptor()]),
    });

    const block = service.buildSnapshot().llmContextBlock;

    expect(block).not.toContain('providers:');
  });

  it('annotates spine entries with the live runtime state when records were provided', () => {
    const service = new ZavorthCapabilityAtlasService({
      projectRoot,
      now,
      env: { SAMPLE_TOKEN: 'configured' },
      channelDescriptorRegistry: fakeRegistry([fakeDescriptor()]),
      capabilityStates: [
        { capabilityId: 'sample-channel', state: 'active', detail: 'gateway reported its own started state', recordedAt: '2026-09-28T12:00:00.000Z' },
      ],
    });

    const [capability] = service.buildSnapshot().runtimeCapabilities;

    expect(capability.runtimeState).toEqual({
      state: 'active',
      detail: 'gateway reported its own started state',
      recordedAt: '2026-09-28T12:00:00.000Z',
    });
    const block = service.buildSnapshot().llmContextBlock;
    expect(block).toContain('; runtime=active.');
  });
});
