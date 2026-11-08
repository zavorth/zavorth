import { describe, expect, it, jest } from '@jest/globals';

/**
 * The plane must know when it is not the outermost boundary. It does not fight
 * to get back the position - it reports it, because an operator who is told the
 * boundary was displaced can decide, and one who is not told decides nothing.
 *
 * A displaced gate still governs the requests that reach it. That is the
 * important distinction: this is not "the gate died", it is "the gate is no
 * longer first", and what it can still see depends on who is outside it.
 */

jest.mock('../../../../src/domain/security/sentinel/SentinelObservationBus.js', () => ({
  publishObservation: jest.fn(),
}));

import { publishObservation } from '../../../../src/domain/security/sentinel/SentinelObservationBus.js';
import {
  auditEgressBoundaryInstallation,
  forgetInstalledBoundary,
} from '../../../../src/domain/security/sentinel/EgressBoundaryAudit.js';

const publishMock = publishObservation as unknown as {
  mockClear(): void;
  mock: { calls: { 0: unknown }[][] };
};

function withFetch(value: typeof globalThis.fetch, fn: () => void): void {
  const previous = globalThis.fetch;
  globalThis.fetch = value;
  try {
    fn();
  } finally {
    globalThis.fetch = previous;
  }
}

describe('egress boundary audit', () => {
  beforeEach(() => {
    forgetInstalledBoundary();
    publishMock.mockClear();
  });
  it('reports nothing when the boundary is not installed', () => {
    publishMock.mockClear();

    auditEgressBoundaryInstallation();

    expect(publishMock.mock.calls.length).toBe(0);
  });

  it('reports a displacement when something else owns the global fetch', async () => {
    const { installAgentEgressGate, uninstallAgentEgressGate } = await import(
      '../../../../src/domain/security/sentinel/SentinelEgressGate.js'
    );
    const { rememberInstalledBoundary } = await import(
      '../../../../src/domain/security/sentinel/EgressBoundaryAudit.js'
    );
    uninstallAgentEgressGate();
    const gate = installAgentEgressGate(
      { decide: () => ({ allowed: true, reason: 't' }) },
      { record: () => undefined },
    );
    rememberInstalledBoundary(gate);
    publishMock.mockClear();

    withFetch(function replaced() { return Promise.reject(new Error('sandboxed')); }, () => {
      auditEgressBoundaryInstallation();
    });

    expect(publishMock.mock.calls.length).toBe(1);
    const published = publishMock.mock.calls[0]?.[0] as { kind?: string; summary?: string } | undefined;
    expect(published?.kind).toBe('egress-boundary-displaced');
    expect(published?.summary).toContain('displaced');

    uninstallAgentEgressGate();
  });

  it('reports nothing when the boundary is still the outermost fetch', async () => {
    const { installAgentEgressGate, uninstallAgentEgressGate } = await import(
      '../../../../src/domain/security/sentinel/SentinelEgressGate.js'
    );
    uninstallAgentEgressGate();
    installAgentEgressGate({ decide: () => ({ allowed: true, reason: 't' }) }, { record: () => undefined });
    publishMock.mockClear();

    auditEgressBoundaryInstallation();

    expect(publishMock.mock.calls.length).toBe(0);
    uninstallAgentEgressGate();
  });
});
