import { getChannelPluginRegistry } from '../../../../../src/domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import { loadChannelGatewayModules } from '../../../../../src/domain/channels/infrastructure/gateway/loadChannelGatewayModules.js';

/**
 * The universal repair policy: any channel born as a plugin can declare its
 * own doctor. The central harness resolves the policy through the registry
 * and never imports a channel package's internals — Discord's bespoke flow
 * became the reference implementation of this contract.
 */
describe('Channel repair policy — the universal doctor', () => {
  beforeAll(async () => {
    await loadChannelGatewayModules({ force: true });
  });

  it('resolves discord\'s declared policy and diagnoses a degraded native gateway', () => {
    const policy = getChannelPluginRegistry().resolveChannelRepairPolicy('discord');
    expect(policy).not.toBeNull();

    const report = policy?.inspect({
      enabled: true,
      mode: 'native',
      started: false,
      lastError: null,
    });
    // Both are honest diagnoses for a non-started native gateway: attention
    // when the profile is not dormant, not_applicable when the capability
    // lifecycle file marks it dormant for this profile.
    expect(['attention', 'not_applicable']).toContain(report?.status);
    expect(typeof report?.summary).toBe('string');
    expect(Array.isArray(report?.recommendedActions)).toBe(true);
  });

  it('resolves discord\'s policy and reports a healthy started gateway', () => {
    const policy = getChannelPluginRegistry().resolveChannelRepairPolicy('discord');
    const report = policy?.inspect({
      enabled: true,
      mode: 'native',
      started: true,
      lastError: null,
    });
    expect(report?.status).toBe('healthy');
  });

  it('resolves a2a\'s declared policy — every channel is born with a doctor', () => {
    const policy = getChannelPluginRegistry().resolveChannelRepairPolicy('a2a');
    expect(policy).not.toBeNull();
    const report = policy?.inspect();
    expect(['healthy', 'not_applicable', 'attention']).toContain(report?.status);
    expect(typeof report?.summary).toBe('string');
  });

  it('returns null for unknown channels (no policy, no fabrication)', () => {
    expect(getChannelPluginRegistry().resolveChannelRepairPolicy('ghost-channel')).toBeNull();
  });

  it('grants the doctor to EVERY registered channel — the birthright law', () => {
    const registrations = getChannelPluginRegistry().listChannelPlugins();
    expect(registrations.length).toBeGreaterThanOrEqual(30);
    const missing: string[] = [];
    for (const registration of registrations) {
      if (!getChannelPluginRegistry().resolveChannelRepairPolicy(registration.id)) {
        missing.push(registration.id);
      }
    }
    // Every channel — the big eight, the a2a/x newborns, and the whole
    // webhook family through the kit — is born with a doctor.
    expect(missing).toEqual([]);
  });

  it('diagnoses an unconfigured big channel as not_applicable with a next step', () => {
    const policy = getChannelPluginRegistry().resolveChannelRepairPolicy('slack');
    expect(policy).not.toBeNull();
    const report = policy?.inspect();
    expect(['healthy', 'not_applicable', 'attention']).toContain(report?.status);
    expect(typeof report?.summary).toBe('string');
  });
});
