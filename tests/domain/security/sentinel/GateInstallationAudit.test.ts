import { describe, expect, it, jest } from '@jest/globals';

/**
 * The plugin sandbox already decides whether a plugin may reach a host. What it
 * did not do was tell anyone: a plugin request through the sandbox was invisible
 * to the observation stream, so correlation could not see a plugin that was
 * probing its boundaries and nothing else could see it either.
 *
 * Its authority stays its own - a plugin is not a persona and does not inherit
 * the agent's domain list. What is shared is the evidence.
 */

jest.mock('../../../../src/domain/security/sentinel/SentinelObservationBus.js', () => ({
  publishObservation: jest.fn(),
}));

import { publishObservation } from '../../../../src/domain/security/sentinel/SentinelObservationBus.js';
import { isAgentEgressGateInstalled } from '../../../../src/domain/security/sentinel/SentinelEgressGate.js';

describe('the plane audits its own installation', () => {
  it('reports not-installed when nothing installed the boundary', () => {
    expect(isAgentEgressGateInstalled()).toBe(false);
  });

  it('reports installed once the boundary is on, and not after it comes off', async () => {
    const { installAgentEgressGate, uninstallAgentEgressGate } = await import(
      '../../../../src/domain/security/sentinel/SentinelEgressGate.js'
    );
    uninstallAgentEgressGate();

    installAgentEgressGate({ decide: () => ({ allowed: true, reason: 'test' }) }, { record: () => undefined });
    expect(isAgentEgressGateInstalled()).toBe(true);

    uninstallAgentEgressGate();
    expect(isAgentEgressGateInstalled()).toBe(false);
  });

  it('reports displaced when another module took the global fetch over', async () => {
    const { installAgentEgressGate, uninstallAgentEgressGate } = await import(
      '../../../../src/domain/security/sentinel/SentinelEgressGate.js'
    );
    uninstallAgentEgressGate();
    installAgentEgressGate({ decide: () => ({ allowed: true, reason: 'test' }) }, { record: () => undefined });

    // What the plugin sandbox broker does: it replaces the fetch outright.
    const previous = globalThis.fetch;
    globalThis.fetch = function replaced() {
      return Promise.reject(new Error('sandboxed'));
    };

    expect(isAgentEgressGateInstalled()).toBe(false);

    globalThis.fetch = previous;
    uninstallAgentEgressGate();
  });
});
