import {
  BUILTIN_SURFACE_DESCRIPTORS,
  telegramDescriptor,
  discordDescriptor,
  cliDescriptor,
} from '../../../../../src/domain/channels/infrastructure/gateway/channelDescriptorCatalog.js';
import type { RuntimeCapabilityDescriptor } from '../../../../../src/contracts/runtime/RuntimeCapabilityDescriptor.js';

const WIRING_KEYS = ['telegram', 'discord', 'whatsapp', 'instagram', 'slack', 'signal', 'imessage', 'teams', 'email'];

describe('registerBuiltinChannels', () => {
  it('exposes descriptors that satisfy the runtime capability contract', () => {
    for (const descriptor of BUILTIN_SURFACE_DESCRIPTORS) {
      const capability: RuntimeCapabilityDescriptor = descriptor;
      expect(capability.id).toBeTruthy();
      expect(capability.label).toBeTruthy();
      expect(capability.category).toBe('channels');
      expect(typeof descriptor.probeReadiness).toBe('function');
    }
  });

  it('declares unique descriptor ids', () => {
    const ids = BUILTIN_SURFACE_DESCRIPTORS.map((descriptor) => descriptor.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps the public descriptor set aligned with the bootstrap wiring keys', () => {
    const publicIds = BUILTIN_SURFACE_DESCRIPTORS
      .filter((descriptor) => descriptor.isPublicSurface)
      .map((descriptor) => descriptor.id)
      .sort();
    expect(publicIds).toEqual([...WIRING_KEYS].sort());
  });

  it('marks local surfaces as safe-read and external channels as external-gated', () => {
    expect(cliDescriptor.riskPosture).toBe('safe-read');
    expect(telegramDescriptor.riskPosture).toBe('external-gated');
  });

  it('keeps deterministic readiness probes for an empty environment', () => {
    const emptyEnv = {};
    expect(telegramDescriptor.probeReadiness(emptyEnv)).toMatchObject({
      ready: false,
      status: 'warn',
      mode: 'unavailable',
    });
    expect(cliDescriptor.probeReadiness(emptyEnv)).toMatchObject({
      ready: true,
      status: 'pass',
      mode: 'live',
    });
  });

  it('declares the telegram boot progress stage as descriptor data', () => {
    expect(telegramDescriptor.boot?.progressStage).toBe('telegram-gateway');
  });

  it('declares a discord start-error policy that returns a valid verdict', () => {
    const onStartError = discordDescriptor.boot?.onStartError;
    expect(typeof onStartError).toBe('function');
    const logs: Array<{ level: string; source: string; message: string }> = [];
    const verdict = onStartError?.(new Error('gateway exploded'), {
      profile: 'test-profile',
      updateProgress: () => undefined,
      log: (level, source, message) => logs.push({ level, source, message }),
    });
    expect(['warn', 'fail-closed']).toContain(verdict);
    expect(logs.length).toBe(1);
    expect(logs[0].source).toBe('DiscordGateway');
  });
});
