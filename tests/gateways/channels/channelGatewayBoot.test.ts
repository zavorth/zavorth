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
import type { SurfacePlatformDescriptor } from '../../../src/gateways/ChannelGatewayRegistry.js';
import type { ChannelGatewayRegistry } from '../../../src/gateways/ChannelGatewayRegistry.js';

const WIRING_KEYS = ['telegram', 'discord', 'whatsapp', 'instagram', 'slack', 'signal', 'imessage', 'teams', 'email'];

function fakeRegistry(descriptors: SurfacePlatformDescriptor[]): Pick<ChannelGatewayRegistry, 'listPlatformDescriptors'> {
  return { listPlatformDescriptors: () => descriptors };
}

function fakeContext(overrides: Partial<ChannelGatewayBootContext> = {}): ChannelGatewayBootContext & {
  started: string[];
  marked: Array<{ channelId: string; state: string; message: string }>;
  progress: string[];
  logs: Array<{ level: string; source: string; message: string }>;
} {
  const started: string[] = [];
  const marked: Array<{ channelId: string; state: string; message: string }> = [];
  const progress: string[] = [];
  const logs: Array<{ level: string; source: string; message: string }> = [];
  return {
    profile: 'test-profile',
    started,
    marked,
    progress,
    logs,
    updateProgress: (stage) => progress.push(stage),
    log: (level, source, message) => logs.push({ level, source, message }),
    shouldBootChannel: () => true,
    markChannelState: (channelId, state, message) => marked.push({ channelId, state, message }),
    ...overrides,
  };
}

function gatewaySpy(behavior: 'ok' | 'throw' = 'ok'): { start: jest.Mock; stop: jest.Mock } {
  const start = behavior === 'throw' ? jest.fn(() => { throw new Error('boom'); }) : jest.fn();
  return { start, stop: jest.fn() };
}

describe('channelGatewayBoot', () => {
  it('lists exactly the public builtin descriptors, matching the bootstrap wiring keys', () => {
    const bootable = listBootableChannelDescriptors();
    expect(bootable.map((descriptor) => descriptor.id).sort()).toEqual([...WIRING_KEYS].sort());
  });

  it('starts every wired public descriptor in registry order and skips unwired or non-public ones', async () => {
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
  });

  it('marks a channel dormant and never starts it when the profile gate says no', async () => {
    const telegram = gatewaySpy();
    const wiring: ChannelGatewayWiring = { telegram };
    const context = fakeContext({ shouldBootChannel: (channelId) => channelId !== 'telegram' });

    await startRegisteredChannelGateways(wiring, context, fakeRegistry(BUILTIN_SURFACE_DESCRIPTORS));

    expect(telegram.start).not.toHaveBeenCalled();
    const telegramState = context.marked.find((entry) => entry.channelId === 'telegram');
    expect(telegramState?.state).toBe('dormant');
    expect(telegramState?.message).toContain('does not prewarm Telegram');
  });

  it('reports the descriptor progress stage before starting', async () => {
    const telegram = gatewaySpy();
    const context = fakeContext();

    await startRegisteredChannelGateways({ telegram }, context, fakeRegistry([telegramDescriptor]));

    expect(context.progress).toEqual(['telegram-gateway']);
  });

  it('warns and keeps booting when a gateway start fails without a policy', async () => {
    const telegram = gatewaySpy('throw');
    const context = fakeContext();

    await startRegisteredChannelGateways({ telegram }, context, fakeRegistry([telegramDescriptor]));

    expect(context.logs).toEqual([
      expect.objectContaining({ level: 'warn', source: 'telegramGateway' }),
    ]);
    expect(context.marked[0]).toMatchObject({ channelId: 'telegram', state: 'active' });
  });

  it('propagates the start error when the descriptor policy verdict is fail-closed', async () => {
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
  });

  it('keeps booting when the descriptor policy verdict is warn', async () => {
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

  it('covers every externally managed channel key with a public descriptor', () => {
    const bootableIds = new Set(listBootableChannelDescriptors().map((descriptor) => descriptor.id));
    for (const key of EXTERNALLY_MANAGED_CHANNEL_KEYS) {
      expect(bootableIds.has(key)).toBe(true);
    }
  });
});
