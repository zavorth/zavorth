import {
  listBootableChannelDescriptors,
  startRegisteredChannelGateways,
  type ChannelGatewayBootContext,
  type ChannelGatewayWiring,
} from '../../../src/gateways/channels/channelGatewayBoot.js';
import {
  BUILTIN_SURFACE_DESCRIPTORS,
  telegramDescriptor,
  discordDescriptor,
} from '../../../src/gateways/channels/registerBuiltinChannels.js';
import { EXTERNALLY_MANAGED_CHANNEL_KEYS } from '../../../src/gateways/channels/managedShutdown.js';
import type { SurfacePlatformDescriptor, ChannelGatewayRegistry } from '../../../src/gateways/ChannelGatewayRegistry.js';
import type { RuntimeCapabilityStatePublication } from '../../../src/contracts/runtime/RuntimeCapabilityDescriptor.js';

const WIRING_KEYS = ['telegram', 'discord', 'whatsapp', 'instagram', 'slack', 'signal', 'imessage', 'teams', 'email'];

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
  const start = behavior === 'throw' ? jest.fn(() => { throw new Error('boom'); }) : jest.fn();
  return probeRuntime ? { start, stop: jest.fn(), probeRuntime } : { start, stop: jest.fn() };
}

describe('channelGatewayBoot', () => {
  it('lists exactly the public builtin descriptors, matching the bootstrap wiring keys', () => {
    const bootable = listBootableChannelDescriptors();
    expect(bootable.map((descriptor) => descriptor.id).sort()).toEqual([...WIRING_KEYS].sort());
  });

  it('starts every wired public descriptor and publishes its active state', async () => {
    const telegram = gatewaySpy();
    const discord = gatewaySpy();
    const wiring: ChannelGatewayWiring = { telegram, discord };
    const context = fakeContext();

    await startRegisteredChannelGateways(wiring, context, fakeRegistry(BUILTIN_SURFACE_DESCRIPTORS));

    expect(telegram.start).toHaveBeenCalledTimes(1);
    expect(discord.start).toHaveBeenCalledTimes(1);
    const activeIds = context.marked.filter((entry) => entry.state === 'active').map((entry) => entry.channelId);
    expect(activeIds.sort()).toEqual(['discord', 'telegram']);
    expect(context.marked.length).toBe(2);
    const activePublications = context.publications.filter((entry) => entry.state === 'active');
    expect(activePublications.map((entry) => entry.capabilityId).sort()).toEqual(['discord', 'telegram']);
    for (const publication of activePublications) {
      expect(publication.category).toBe('channels');
      expect(publication.label).toBeTruthy();
    }
  });

  it('marks a channel dormant and publishes the dormant state when the profile gate says no', async () => {
    const telegram = gatewaySpy();
    const wiring: ChannelGatewayWiring = { telegram };
    const context = fakeContext({ shouldBootChannel: (channelId) => channelId !== 'telegram' });

    await startRegisteredChannelGateways(wiring, context, fakeRegistry(BUILTIN_SURFACE_DESCRIPTORS));

    expect(telegram.start).not.toHaveBeenCalled();
    const telegramState = context.marked.find((entry) => entry.channelId === 'telegram');
    expect(telegramState?.state).toBe('dormant');
    expect(telegramState?.message).toContain('does not prewarm Telegram');
    expect(context.publications).toEqual([
      expect.objectContaining({ capabilityId: 'telegram', state: 'dormant', category: 'channels' }),
    ]);
  });

  it('reports the descriptor progress stage before starting', async () => {
    const telegram = gatewaySpy();
    const context = fakeContext();

    await startRegisteredChannelGateways({ telegram }, context, fakeRegistry([telegramDescriptor]));

    expect(context.progress).toEqual(['telegram-gateway']);
  });

  it('marks a failed start as degraded instead of active and publishes the degradation', async () => {
    const telegram = gatewaySpy('throw');
    const context = fakeContext();

    await startRegisteredChannelGateways({ telegram }, context, fakeRegistry([telegramDescriptor]));

    expect(context.logs).toEqual([
      expect.objectContaining({ level: 'warn', source: 'telegramGateway' }),
    ]);
    expect(context.marked[0]).toMatchObject({ channelId: 'telegram', state: 'degraded' });
    expect(context.marked[0].message).toContain('boom');
    expect(context.publications).toEqual([
      expect.objectContaining({ capabilityId: 'telegram', state: 'degraded' }),
    ]);
  });

  it('propagates the start error and publishes fail-closed when the descriptor policy verdict is fail-closed', async () => {
    const telegram = gatewaySpy('throw');
    const discord = gatewaySpy();
    const wiring: ChannelGatewayWiring = { telegram, discord };
    const context = fakeContext();

    const failClosedDescriptor: SurfacePlatformDescriptor = {
      ...telegramDescriptor,
      id: 'telegram',
      boot: { onStartError: () => 'fail-closed' },
    };

    await expect(
      startRegisteredChannelGateways(wiring, context, fakeRegistry([failClosedDescriptor, discordDescriptor])),
    ).rejects.toThrow('boom');
    expect(discord.start).not.toHaveBeenCalled();
    expect(context.publications).toEqual([
      expect.objectContaining({ capabilityId: 'telegram', state: 'fail-closed' }),
    ]);
  });

  it('keeps booting when the descriptor policy verdict is warn, marking the channel degraded', async () => {
    const telegram = gatewaySpy('throw');
    const discord = gatewaySpy();
    const wiring: ChannelGatewayWiring = { telegram, discord };
    const context = fakeContext();

    const warnDescriptor: SurfacePlatformDescriptor = {
      ...telegramDescriptor,
      boot: { onStartError: () => 'warn' },
    };

    await startRegisteredChannelGateways(wiring, context, fakeRegistry([warnDescriptor, discordDescriptor]));

    expect(discord.start).toHaveBeenCalledTimes(1);
    expect(context.logs[0]).toMatchObject({ level: 'warn', source: 'telegramGateway' });
    expect(context.marked[0]).toMatchObject({ channelId: 'telegram', state: 'degraded' });
    expect(context.marked[1]).toMatchObject({ channelId: 'discord', state: 'active' });
  });

  it('passes the boot context to descriptor error policies', async () => {
    const telegram = gatewaySpy('throw');
    const onStartError = jest.fn(() => 'warn' as const);
    const warnDescriptor: SurfacePlatformDescriptor = {
      ...telegramDescriptor,
      boot: { onStartError },
    };
    const context = fakeContext();

    await startRegisteredChannelGateways({ telegram }, context, fakeRegistry([warnDescriptor]));

    expect(onStartError).toHaveBeenCalledTimes(1);
    expect(onStartError.mock.calls[0][1].profile).toBe('test-profile');
  });

  it('honors an optimistic runtime probe that confirms the gateway is running', async () => {
    const telegram = gatewaySpy('ok', () => ({ running: true, detail: 'polling active' }));
    const context = fakeContext();

    await startRegisteredChannelGateways({ telegram }, context, fakeRegistry([telegramDescriptor]));

    expect(context.marked[0]).toMatchObject({ channelId: 'telegram', state: 'active' });
    expect(context.publications[0]).toMatchObject({ state: 'active', detail: 'polling active' });
  });

  it('marks the channel degraded when the runtime probe reports it is not running', async () => {
    const telegram = gatewaySpy('ok', () => ({ running: false, detail: 'no client connection' }));
    const context = fakeContext();

    await startRegisteredChannelGateways({ telegram }, context, fakeRegistry([telegramDescriptor]));

    expect(context.marked[0]).toMatchObject({ channelId: 'telegram', state: 'degraded' });
    expect(context.marked[0].message).toContain('no client connection');
    expect(context.publications[0]).toMatchObject({ state: 'degraded' });
  });

  it('treats a throwing runtime probe as degraded instead of trusting the start call', async () => {
    const telegram = gatewaySpy('ok', () => {
      throw new Error('probe exploded');
    });
    const context = fakeContext();

    await startRegisteredChannelGateways({ telegram }, context, fakeRegistry([telegramDescriptor]));

    expect(context.marked[0]).toMatchObject({ channelId: 'telegram', state: 'degraded' });
    expect(context.marked[0].message).toContain('probe exploded');
  });

  it('covers every externally managed channel key with a public descriptor', () => {
    const bootableIds = new Set(listBootableChannelDescriptors().map((descriptor) => descriptor.id));
    for (const key of EXTERNALLY_MANAGED_CHANNEL_KEYS) {
      expect(bootableIds.has(key)).toBe(true);
    }
  });
});
