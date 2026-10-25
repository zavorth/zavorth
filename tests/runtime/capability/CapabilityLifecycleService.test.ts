import { CapabilityLifecycleService } from '../../../src/shared/runtime/capability/CapabilityLifecycleService.js';

describe('CapabilityLifecycleService (F26.6)', () => {
  const fixedNow = () => new Date('2026-09-21T12:00:00Z');

  it('pins a version and rolls back pending updates on demand', () => {
    const lifecycle = new CapabilityLifecycleService({ now: fixedNow });
    lifecycle.pin('google-mail', '1.0.0');
    lifecycle.updateProviderVersion('google-mail', '1.1.0', 'better logging');

    const rolledBack = lifecycle.rollbackProviderVersion('google-mail');
    expect(rolledBack?.currentVersion).toBe('1.0.0');
    expect(rolledBack?.pendingUpdate).toBeUndefined();
  });

  it('quarantines a provider after threshold failures and lifts it cleanly', () => {
    const lifecycle = new CapabilityLifecycleService({ now: fixedNow, failureThreshold: 2 });
    lifecycle.recordFailure('evil-mcp', ['evil.delete'], 'connection timeout');

    const quarantine = lifecycle.recordFailure('evil-mcp', ['evil.delete'], 'connection timeout');
    expect(quarantine).toBeDefined();
    expect(lifecycle.isQuarantined('evil-mcp')).toBe(true);

    lifecycle.liftQuarantine('evil-mcp');
    expect(lifecycle.isQuarantined('evil-mcp')).toBe(false);
  });

  it('updates register a pendingUpdate field for preview before commit', () => {
    const lifecycle = new CapabilityLifecycleService({ now: fixedNow });
    lifecycle.pin('github', '2.0.0');
    const { record } = lifecycle.updateProviderVersion('github', '2.1.0', 'new tools');
    expect(record.pendingUpdate?.version).toBe('2.1.0');
  });
});
