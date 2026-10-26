import {
  buildChannelGatewayBootWiring,
  listBootableChannelDescriptors,
  startRegisteredChannelGateways,
  type ChannelGatewayBootContext,
  type ChannelGatewayWiring,
} from '../../../../../src/domain/channels/infrastructure/gateway/channelGatewayBoot.js';
import {
  BUILTIN_SURFACE_DESCRIPTORS,
  telegramDescriptor,
  discordDescriptor,
  whatsappDescriptor,
} from '../../../../../src/domain/channels/infrastructure/gateway/channelDescriptorCatalog.js';
import { EXTERNALLY_MANAGED_CHANNEL_KEYS } from '../../../../../src/domain/channels/infrastructure/gateway/managedShutdown.js';
import type { SurfacePlatformDescriptor, ChannelGatewayRegistry } from '../../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayRegistry';
import type { RuntimeCapabilityStatePublication } from '../../../../../src/contracts/runtime/RuntimeCapabilityDescriptor.js';

const WIRING_KEYS = ['telegram', 'discord', 'whatsapp', 'instagram', 'slack', 'signal', 'imessage', 'teams', 'email'];
const LOOP_BOOTABLE_KEYS = WIRING_KEYS;

function fakeRegistry(descriptors: SurfacePlatformDescriptor[]): Pick<ChannelGatewayRegistry, 'listPlatformDescriptors'> {
  return { listPlatformDescriptors: () => descriptors };
}

function fakeContext(overrides: Partial<ChannelGatewayBootContext> = {}): ChannelGatewayBootContext & {
  started: string[];
  marked: Array<{ channelId: string; state: string; message: string }>;
  progress: string[];
  logs: Array<{ level: string; source: string; message: string }>;
  publications: RuntimeCapabilityStatePublication[];
} {
  const started: string[] = [];
  const marked: Array<{ channelId: string; state: string; message: string }> = [];
  const progress: string[] = [];
  const logs: Array<{ level: string; source: string; message: string }> = [];
  const publications: RuntimeCapabilityStatePublication[] = [];
  return {
    profile: 'test-profile',
    started,
    marked,
    progress,
    logs,
    publications,
    updateProgress: (stage) => progress.push(stage),
    log: (level, source, message) => logs.push({ level, source, message }),
    shouldBootChannel: () => true,
    markChannelState: (channelId, state, message) => marked.push({ channelId, state, message }),
    publishCapabilityState: (publication) => publications.push(publication),
    ...overrides,
  };
}

function gatewaySpy(
  behavior: 'ok' | 'throw' = 'ok',
  probeRuntime?: () => { running: boolean; detail?: string },
): { start: jest.Mock; stop: jest.Mock; probeRuntime?: () => { running: boolean; detail?: string } } {
  const start = behavior === 'throw' ? jest.fn(async () => { throw new Error('boom'); }) : jest.fn();
  return probeRuntime ? { start, stop: jest.fn(), probeRuntime } : { start, stop: jest.fn() };
}

const stagedDescriptor: SurfacePlatformDescriptor = {
  ...telegramDescriptor,
  boot: { progressStage: 'telegram-gateway' },
};

describe('channelGatewayBoot', () => {
  it('lists every public descriptor as loop-bootable, matching the wiring keys', () => {
    const bootable = listBootableChannelDescriptors();
    expect(bootable.map((descriptor) => descriptor.id).sort()).toEqual([...LOOP_BOOTABLE_KEYS].sort());
  });

  it('skips externally managed descriptors entirely: no start, no state marks, no publications', async () => {
    const externallyManagedDescriptor: SurfacePlatformDescriptor = {
      ...telegramDescriptor,
      id: 'sidecar-channel',
      boot: { externallyManaged: true },
    };
    const gateway = gatewaySpy();
    const context = fakeContext();

    await startRegisteredChannelGateways({ 'sidecar-channel': gateway }, context, fakeRegistry([externallyManagedDescriptor]));

    expect(gateway.start).not.toHaveBeenCalled();
    expect(context.marked).toEqual([]);
    expect(context.publications).toEqual([]);
  });

  it('starts every wired bootable descriptor and publishes its active state', async () => {
    const discord = gatewaySpy();
    const email = gatewaySpy();
    const wiring: ChannelGatewayWiring = { discord, email };
    const context = fakeContext();

    await startRegisteredChannelGateways(wiring, context, fakeRegistry(BUILTIN_SURFACE_DESCRIPTORS));

    expect(discord.start).toHaveBeenCalledTimes(1);
    expect(email.start).toHaveBeenCalledTimes(1);
    const activeIds = context.marked.filter((entry) => entry.state === 'active').map((entry) => entry.channelId);
    expect(activeIds.sort()).toEqual(['discord', 'email']);
    expect(context.marked.length).toBe(2);
    const activePublications = context.publications.filter((entry) => entry.state === 'active');
    expect(activePublications.map((entry) => entry.capabilityId).sort()).toEqual(['discord', 'email']);
    for (const publication of activePublications) {
      expect(publication.category).toBe('channels');
      expect(publication.label).toBeTruthy();
    }
  });

  it('marks a channel dormant and publishes the dormant state when the profile gate says no', async () => {
    const discord = gatewaySpy();
    const wiring: ChannelGatewayWiring = { discord };
    const context = fakeContext({ shouldBootChannel: (channelId) => channelId !== 'discord' });

    await startRegisteredChannelGateways(wiring, context, fakeRegistry(BUILTIN_SURFACE_DESCRIPTORS));

    expect(discord.start).not.toHaveBeenCalled();
    const discordState = context.marked.find((entry) => entry.channelId === 'discord');
    expect(discordState?.state).toBe('dormant');
    expect(discordState?.message).toContain('does not prewarm Discord');
    expect(context.publications).toEqual([
      expect.objectContaining({ capabilityId: 'discord', state: 'dormant', category: 'channels' }),
    ]);
  });

  it('reports the descriptor progress stage before starting', async () => {
    const staged = gatewaySpy();
    const context = fakeContext();

    await startRegisteredChannelGateways({ sample: staged } as unknown as ChannelGatewayWiring, context, fakeRegistry([
      { ...stagedDescriptor, id: 'sample' },
    ]));

    expect(context.progress).toEqual(['telegram-gateway']);
  });

  it('marks a failed start as degraded instead of active and publishes the degradation', async () => {
    const staged = gatewaySpy('throw');
    const context = fakeContext();

    await startRegisteredChannelGateways({ sample: staged } as unknown as ChannelGatewayWiring, context, fakeRegistry([
      { ...stagedDescriptor, id: 'sample', label: 'Sample' },
    ]));

    expect(context.logs).toEqual([
      expect.objectContaining({ level: 'warn', source: 'sampleGateway' }),
    ]);
    expect(context.marked[0]).toMatchObject({ channelId: 'sample', state: 'degraded' });
    expect(context.marked[0].message).toContain('boom');
    expect(context.publications).toEqual([
      expect.objectContaining({ capabilityId: 'sample', state: 'degraded' }),
    ]);
  });

  it('propagates the start error and publishes fail-closed when the descriptor policy verdict is fail-closed', async () => {
    const telegram = gatewaySpy('throw');
    const context = fakeContext();

    const failClosedDescriptor: SurfacePlatformDescriptor = {
      ...stagedDescriptor,
      id: 'sample',
      boot: { onStartError: () => 'fail-closed' },
    };

    let caught: unknown = null;
    try {
      await startRegisteredChannelGateways(
        { sample: telegram, discord: gatewaySpy() } as unknown as ChannelGatewayWiring,
        context,
        fakeRegistry([failClosedDescriptor, discordDescriptor]),
      );
    } catch (error) {
      caught = error;
    }
    expect((caught as Error).message).toBe('boom');
    expect(context.publications).toEqual([
      expect.objectContaining({ capabilityId: 'sample', state: 'fail-closed' }),
    ]);
  });

  it('keeps booting when the descriptor policy verdict is warn, marking the channel degraded', async () => {
    const telegram = gatewaySpy('throw');
    const context = fakeContext();

    const warnDescriptor: SurfacePlatformDescriptor = {
      ...stagedDescriptor,
      id: 'sample',
      boot: { onStartError: () => 'warn' },
    };

    await startRegisteredChannelGateways(
      { sample: telegram, discord: gatewaySpy() } as unknown as ChannelGatewayWiring,
      context,
      fakeRegistry([warnDescriptor, discordDescriptor]),
    );

    expect(context.logs[0]).toMatchObject({ level: 'warn', source: 'sampleGateway' });
    expect(context.marked[0]).toMatchObject({ channelId: 'sample', state: 'degraded' });
    expect(context.marked[1]).toMatchObject({ channelId: 'discord', state: 'active' });
  });

  it('passes the boot context to descriptor error policies', async () => {
    const telegram = gatewaySpy('throw');
    const onStartError = jest.fn(() => 'warn' as const);
    const warnDescriptor: SurfacePlatformDescriptor = {
      ...stagedDescriptor,
      id: 'sample',
      boot: { onStartError },
    };
    const context = fakeContext();

    await startRegisteredChannelGateways({ sample: telegram } as unknown as ChannelGatewayWiring, context, fakeRegistry([warnDescriptor]));

    expect(onStartError).toHaveBeenCalledTimes(1);
    expect(onStartError.mock.calls[0][1].profile).toBe('test-profile');
  });

  it('honors an optimistic runtime probe that confirms the gateway is running', async () => {
    const staged = gatewaySpy('ok', () => ({ running: true, detail: 'polling active' }));
    const context = fakeContext();

    await startRegisteredChannelGateways({ sample: staged } as unknown as ChannelGatewayWiring, context, fakeRegistry([
      { ...stagedDescriptor, id: 'sample' },
    ]));

    expect(context.marked[0]).toMatchObject({ channelId: 'sample', state: 'active' });
    expect(context.publications[0]).toMatchObject({ state: 'active', detail: 'polling active' });
  });

  it('marks the channel degraded when the runtime probe reports it is not running', async () => {
    const staged = gatewaySpy('ok', () => ({ running: false, detail: 'no client connection' }));
    const context = fakeContext();

    await startRegisteredChannelGateways({ sample: staged } as unknown as ChannelGatewayWiring, context, fakeRegistry([
      { ...stagedDescriptor, id: 'sample' },
    ]));

    expect(context.marked[0]).toMatchObject({ channelId: 'sample', state: 'degraded' });
    expect(context.marked[0].message).toContain('no client connection');
    expect(context.publications[0]).toMatchObject({ state: 'degraded' });
  });

  it('treats a throwing runtime probe as degraded instead of trusting the start call', async () => {
    const staged = gatewaySpy('ok', () => {
      throw new Error('probe exploded');
    });
    const context = fakeContext();

    await startRegisteredChannelGateways({ sample: staged } as unknown as ChannelGatewayWiring, context, fakeRegistry([
      { ...stagedDescriptor, id: 'sample' },
    ]));

    expect(context.marked[0]).toMatchObject({ channelId: 'sample', state: 'degraded' });
    expect(context.marked[0].message).toContain('probe exploded');
  });

  it('derives the externally managed set from descriptor declarations', () => {
    const declaredExternallyManaged = BUILTIN_SURFACE_DESCRIPTORS
      .filter((descriptor) => descriptor.boot?.externallyManaged)
      .map((descriptor) => descriptor.id);
    expect(Array.from(EXTERNALLY_MANAGED_CHANNEL_KEYS).sort()).toEqual(declaredExternallyManaged.sort());
    for (const key of EXTERNALLY_MANAGED_CHANNEL_KEYS) {
      expect(WIRING_KEYS).toContain(key);
    }
  });

  it('builds boot wiring that probes each gateway through its own started state', async () => {
    const startedGateway = { start: jest.fn(), stop: jest.fn(), isStarted: () => true };
    const neverStartedGateway = { start: jest.fn(), stop: jest.fn(), isStarted: () => false };
    const probelessGateway = { start: jest.fn(), stop: jest.fn() };

    const wiring = buildChannelGatewayBootWiring({
      'started-one': startedGateway,
      'never-started': neverStartedGateway,
      'probeless': probelessGateway,
      'absent': undefined,
    });

    expect(Object.keys(wiring).sort()).toEqual(['never-started', 'probeless', 'started-one']);
    expect(wiring['started-one']?.probeRuntime?.()).toEqual({
      running: true,
      detail: 'gateway reported its own started state',
    });
    expect(wiring['never-started']?.probeRuntime?.()).toMatchObject({ running: false });
    expect(wiring.probeless?.probeRuntime?.()).toMatchObject({ running: true });
  });

  it('marks a gateway degraded when its own started state contradicts a resolved start', async () => {
    const neverStarted = {
      start: jest.fn(),
      stop: jest.fn(),
      isStarted: () => false,
    };
    const context = fakeContext();

    await startRegisteredChannelGateways(
      buildChannelGatewayBootWiring({ sample: neverStarted }),
      context,
      fakeRegistry([{ ...stagedDescriptor, id: 'sample', label: 'Sample' }]),
    );

    expect(context.marked[0]).toMatchObject({ channelId: 'sample', state: 'degraded' });
    expect(context.marked[0].message).toContain('runtime probe reported not running');
    expect(context.marked[0].message).toContain('gateway reported its own started state');
    expect(context.publications[0]).toMatchObject({ state: 'degraded' });
  });

  it('runs descriptor-declared sidecars through the generic loop, before the gateway start, with the boot context', async () => {
    const order: string[] = [];
    const sidecarStart = jest.fn(async (context) => {
      order.push('sidecar');
      expect(context.profile).toBe('test-profile');
    });
    const gateway = gatewaySpy();
    gateway.start.mockImplementation(() => {
      order.push('gateway');
    });
    const context = fakeContext();
    const withSidecar: SurfacePlatformDescriptor = {
      ...stagedDescriptor,
      id: 'sample',
      label: 'Sample',
      boot: {
        progressStage: 'telegram-gateway',
        sidecars: [{ id: 'sample-sidecar', label: 'Sample sidecar', start: sidecarStart }],
      },
    };

    await startRegisteredChannelGateways({ sample: gateway } as unknown as ChannelGatewayWiring, context, fakeRegistry([withSidecar]));

    expect(sidecarStart).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['sidecar', 'gateway']);
    expect(context.marked[0]).toMatchObject({ channelId: 'sample', state: 'active' });
  });

  it('skips sidecars entirely when the profile gate keeps the channel dormant', async () => {
    const sidecarStart = jest.fn();
    const gateway = gatewaySpy();
    const context = fakeContext({ shouldBootChannel: () => false });
    const withSidecar: SurfacePlatformDescriptor = {
      ...stagedDescriptor,
      id: 'sample',
      label: 'Sample',
      boot: {
        sidecars: [{ id: 'sample-sidecar', label: 'Sample sidecar', start: sidecarStart }],
      },
    };

    await startRegisteredChannelGateways({ sample: gateway } as unknown as ChannelGatewayWiring, context, fakeRegistry([withSidecar]));

    expect(sidecarStart).not.toHaveBeenCalled();
    expect(gateway.start).not.toHaveBeenCalled();
    expect(context.marked[0]).toMatchObject({ channelId: 'sample', state: 'dormant' });
  });

  it('keeps booting when a declared sidecar throws, warning with the sidecar source', async () => {
    const gateway = gatewaySpy();
    const context = fakeContext();
    const failingSidecar: SurfacePlatformDescriptor = {
      ...stagedDescriptor,
      id: 'sample',
      label: 'Sample',
      boot: {
        sidecars: [{
          id: 'broken-sidecar',
          label: 'Broken sidecar',
          start: () => {
            throw new Error('sidecar exploded');
          },
        }],
      },
    };

    await startRegisteredChannelGateways({ sample: gateway } as unknown as ChannelGatewayWiring, context, fakeRegistry([failingSidecar]));

    expect(context.logs).toEqual([
      expect.objectContaining({
        level: 'warn',
        source: 'sampleSidecar',
        message: expect.stringContaining('sidecar exploded'),
      }),
    ]);
    expect(gateway.start).toHaveBeenCalledTimes(1);
    expect(context.marked[0]).toMatchObject({ channelId: 'sample', state: 'active' });
  });

  it('declares the Baileys bridge supervisor as a sidecar of the whatsapp descriptor (no bootstrap special-case)', () => {
    expect(whatsappDescriptor.boot?.sidecars).toEqual([
      expect.objectContaining({ id: 'whatsapp-bridge-supervisor' }),
    ]);
    for (const descriptor of BUILTIN_SURFACE_DESCRIPTORS) {
      const sidecarIds = (descriptor.boot?.sidecars ?? []).map((sidecar) => sidecar.id);
      expect(new Set(sidecarIds).size).toBe(sidecarIds.length);
    }
  });
});
