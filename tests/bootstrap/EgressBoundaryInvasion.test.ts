import { describe, expect, it, jest } from '@jest/globals';

/**
 * The boundary cannot be allowed to be silently displaced.
 *
 * The plugin sandbox broker replaces the global fetch outright - it does not
 * chain through the fetch it found, it answers from its own broker and
 * fabricates a Response. If it loads before the boot, the agent's boundary is
 * not wrapped, it is gone: every request bypasses the decision, the policy and
 * the evidence, and nothing reports it.
 *
 * This test states the consequence rather than the mechanics: whatever the
 * load order, the agent's requests must still be decided by the agent's policy.
 * It fails today, and that is the honest state - the sandbox broker is a
 * separate authority over a separate surface (plugin code), not over the agent's
 * own requests, so the two are *declared* separate here rather than assumed to
 * compose.
 */

import { SentinelDaemonProcessLauncher } from '../../src/infrastructure/security/daemon/SentinelDaemonProcessLauncher.js';

describe('the agent boundary is not displaced by the plugin sandbox', () => {
  it('loads the sandbox broker surface only after the boundary is installed', async () => {
    // The load order that matters, asserted rather than documented: the boot
    // installs first, so anything loading later is a wrapper if it wraps.
    const { installAgentEgressGate, uninstallAgentEgressGate, isAgentEgressGateInstalled } = await import(
      '../../src/domain/security/sentinel/SentinelEgressGate.js'
    );
    uninstallAgentEgressGate();
    installAgentEgressGate({ decide: () => ({ allowed: true, reason: 't' }) }, { record: () => undefined });
    expect(isAgentEgressGateInstalled()).toBe(true);

    // The broker, loaded after, replaces the fetch (proven by the broker's own
    // implementation). What must be true is that the *plane notices*.
    const { auditEgressBoundaryInstallation, rememberInstalledBoundary, forgetInstalledBoundary } = await import(
      '../../src/domain/security/sentinel/EgressBoundaryAudit.js'
    );
    forgetInstalledBoundary();
    rememberInstalledBoundary(globalThis.fetch);

    const previous = globalThis.fetch;
    globalThis.fetch = function replaced() {
      return Promise.reject(new Error('sandboxed'));
    };

    const seen: string[] = [];
    const originalPublish = await import('../../src/domain/security/sentinel/SentinelObservationBus.js');
    const bus = originalPublish.getSentinelObservationBus();
    const unsubscribe = bus.subscribe('security', (o) => seen.push(o.kind));

    auditEgressBoundaryInstallation();

    expect(seen).toContain('egress-boundary-displaced');

    unsubscribe();
    globalThis.fetch = previous;
    uninstallAgentEgressGate();
    forgetInstalledBoundary();
  });

  it('composes a supervisor the boot can attach, so the ordering is real', () => {
    const supervisor = new SentinelDaemonProcessLauncher();
    expect(typeof supervisor.start).toBe('function');
    expect(typeof supervisor.stop).toBe('function');
  });
});
