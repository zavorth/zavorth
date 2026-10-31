import { describe, expect, it, beforeEach } from '@jest/globals';
import { ChannelTransportSubsystem } from '../../../../src/domain/channels/application/transport/ChannelTransportSubsystem.js';
import { UniversalChannelTransportService } from '../../../../src/domain/channels/application/transport/UniversalChannelTransportService.js';
import { SubsystemRegistry } from '../../../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry.js';
import { SystemConfigTool } from '../../../../src/domain/ecosystem/tools/SystemConfigTool.js';

describe('ChannelTransportSubsystem with SystemConfigTool integration', () => {
  let transportService: UniversalChannelTransportService;
  let subsystem: ChannelTransportSubsystem;
  let registry: SubsystemRegistry;
  let configTool: SystemConfigTool;

  beforeEach(() => {
    transportService = new UniversalChannelTransportService();
    subsystem = new ChannelTransportSubsystem(transportService);
    registry = new SubsystemRegistry();
    registry.register(subsystem);
    configTool = new SystemConfigTool({ registry });
  });

  it('exposes channel-transport subsystem in system_config list', async () => {
    const raw = await configTool.execute({ action: 'list' });
    const listResult = JSON.parse(raw);
    expect(listResult.status).toBe('success');
    const subsystems = listResult.subsystems;
    expect(subsystems.some((s: any) => s.id === 'channel-transport')).toBe(true);
  });

  it('allows reading current channel transport configuration via get', async () => {
    const raw = await configTool.execute({
      action: 'get',
      subsystemId: 'channel-transport',
    });
    const getResult = JSON.parse(raw);
    expect(getResult.status).toBe('success');
    const state = getResult.state;
    expect(state.channels).toBeDefined();
    expect(state.channels.telegram).toBeDefined();
    expect(state.channels.telegram.maxChunkLength).toBe(4096);
  });

  it('allows configuring channel presets (safe, fast, balanced) through system_config', async () => {
    const raw = await configTool.execute({
      action: 'configure',
      subsystemId: 'channel-transport',
      change: {
        channel: 'telegram',
        preset: 'safe',
      },
    });

    const configResult = JSON.parse(raw);
    expect(configResult.status).toBe('applied');
    const updated = transportService.getChannelLimits('telegram');
    expect(updated.minLiveEditIntervalMs).toBe(1500);
  });

  it('allows direct fine-tuning of transport parameters via change object', async () => {
    const raw = await configTool.execute({
      action: 'configure',
      subsystemId: 'channel-transport',
      change: {
        channel: 'discord',
        minLiveEditIntervalMs: 1400,
        maxChunkLength: 1800,
      },
    });

    const configResult = JSON.parse(raw);
    expect(configResult.status).toBe('applied');
    const updated = transportService.getChannelLimits('discord');
    expect(updated.minLiveEditIntervalMs).toBe(1400);
    expect(updated.maxChunkLength).toBe(1800);
  });

  it('validates invalid channel parameters and rejects them cleanly', async () => {
    const raw = await configTool.execute({
      action: 'configure',
      subsystemId: 'channel-transport',
      change: {
        channel: 'telegram',
        maxChunkLength: -50,
      },
    });

    const invalidResult = JSON.parse(raw);
    expect(invalidResult.status).toBe('invalid');
    expect(invalidResult.errors).toContain('maxChunkLength must be a positive integer.');
  });

  it('supports atomic snapshot and rollback via subsystem contracts', async () => {
    const initialSnapshot = subsystem.snapshot();

    await subsystem.apply({
      channel: 'telegram',
      maxChunkLength: 2500,
    });
    expect(transportService.getChannelLimits('telegram').maxChunkLength).toBe(2500);

    // Rollback
    await subsystem.restore(initialSnapshot);
    expect(transportService.getChannelLimits('telegram').maxChunkLength).toBe(4096);
  });
});
