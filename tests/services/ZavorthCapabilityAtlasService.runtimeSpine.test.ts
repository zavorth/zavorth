import { ZavorthCapabilityAtlasService } from '../../src/services/ZavorthCapabilityAtlasService.js';
import type { ChannelGatewayRegistry } from '../../src/gateways/ChannelGatewayRegistry.js';
import type { SurfacePlatformDescriptor } from '../../src/gateways/ChannelGatewayRegistry.js';
import path from 'node:path';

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
});
