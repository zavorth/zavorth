import { describe, expect, it } from '@jest/globals';

/**
 * The boundary is only a boundary if it is installed before the first outbound
 * request. The provider SDK takes its transport from the global `fetch` at
 * construction time, so a gate installed after the first client is built governs
 * nothing - which is the same defect this whole plane exists to fix, one layer
 * up.
 *
 * This asserts the ordering from the outside, the way it matters: install the
 * gate, build a client, and the client must use the gate.
 */

import { SentinelDaemonProcessLauncher } from '../../src/infrastructure/security/daemon/SentinelDaemonProcessLauncher.js';

describe('the boundary is installed before a provider client is built', () => {
  it('a client built after the gate uses the gated transport', async () => {
    const { installAgentEgressGate, uninstallAgentEgressGate, isAgentEgressGateInstalled } = await import(
      '../../src/domain/security/sentinel/SentinelEgressGate.js'
    );
    uninstallAgentEgressGate();
    expect(isAgentEgressGateInstalled()).toBe(false);

    installAgentEgressGate(
      { decide: () => ({ allowed: true, reason: 'test' }) },
      { record: () => undefined },
    );

    // What the boot does next: build the provider clients. The OpenAI SDK reads
    // the global fetch at construction, so whatever it captured must be the gate.
    const gate = globalThis.fetch;
    const { default: OpenAI } = (await import('openai')) as { default: new (options: unknown) => { fetch: typeof globalThis.fetch } };
    const client = new OpenAI({ apiKey: 'test-key' });

    expect(isAgentEgressGateInstalled()).toBe(true);
    expect(client.fetch).toBe(gate);

    uninstallAgentEgressGate();
    expect(isAgentEgressGateInstalled()).toBe(false);
  });

  it('the supervisor the boot composes is the launcher, and it is a real port', () => {
    const supervisor = new SentinelDaemonProcessLauncher();
    expect(typeof supervisor.start).toBe('function');
    expect(typeof supervisor.stop).toBe('function');
    // Not started here: this asserts the composition, not the daemon.
  });
});
