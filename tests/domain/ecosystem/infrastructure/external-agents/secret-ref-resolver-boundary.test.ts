/**
 * External-agent secret-ref resolver boundary: safety contract.
 *
 * The boundary only *plans* secret injection; it never injects. These tests
 * pin that contract: every failure path fails closed without invoking the
 * resolver, and a resolved secret value never reaches the envelope JSON.
 */

import { describe, expect, it } from '@jest/globals';
import {
  EXTERNAL_AGENT_SECRET_REF_DEFAULT_INJECTION_POLICY,
  createExternalAgentExternalExecutorGatewaySecretRef,
  createFixtureExternalAgentSecretResolver,
  resolveExternalAgentSecretRef,
  type ExternalAgentSecretRefResolverBoundaryOptions,
} from '../../../../../src/domain/ecosystem/infrastructure/external-agents/ExternalAgentSecretRefResolverBoundary.js';

const SYNTHETIC_SECRET = 'synthetic-raw-credential-sentinel-that-must-not-appear';

function baseOptions(
  overrides: Partial<ExternalAgentSecretRefResolverBoundaryOptions> = {},
): ExternalAgentSecretRefResolverBoundaryOptions {
  return {
    secretRef: createExternalAgentExternalExecutorGatewaySecretRef(),
    requestedChannel: 'env-var',
    policy: { ...EXTERNAL_AGENT_SECRET_REF_DEFAULT_INJECTION_POLICY, processStartAllowed: true },
    generatedAt: '2026-12-10T00:00:00.000Z',
    idPrefix: 'test-boundary',
    resolver: createFixtureExternalAgentSecretResolver(),
    ...overrides,
  };
}

describe('ExternalAgentSecretRefResolverBoundary', () => {
  it('blocks process start by default policy without invoking the resolver', () => {
    const fixtureResolver = createFixtureExternalAgentSecretResolver();
    let resolverCalls = 0;
    const resolver: ExternalAgentSecretRefResolverBoundaryOptions['resolver'] = (secretRef) => {
      resolverCalls += 1;
      return fixtureResolver(secretRef);
    };

    const envelope = resolveExternalAgentSecretRef(
      baseOptions({
        policy: EXTERNAL_AGENT_SECRET_REF_DEFAULT_INJECTION_POLICY,
        resolver,
      }),
    );

    expect(envelope.status).toBe('policy-blocked');
    expect(envelope.failureState).toBe('policy-blocked');
    expect(envelope.injectionPlan).toBeNull();
    expect(resolverCalls).toBe(0);
  });

  it('blocks channels outside the policy allowlist', () => {
    const envelope = resolveExternalAgentSecretRef(baseOptions({ requestedChannel: 'command-arg' }));

    expect(envelope.status).toBe('injection-channel-blocked');
    expect(envelope.injectionPlan).toBeNull();
  });

  it('fails closed when no resolver is configured', () => {
    const envelope = resolveExternalAgentSecretRef(baseOptions({ resolver: undefined }));

    expect(envelope.status).toBe('secret-unavailable');
    expect(envelope.injectionPlan).toBeNull();
  });

  it('fails closed when the resolver cannot produce a value', () => {
    const envelope = resolveExternalAgentSecretRef(
      baseOptions({
        resolver: () => ({ status: 'unavailable', source: 'zavorth-secret-store', realSecretRead: false }),
      }),
    );

    expect(envelope.status).toBe('secret-unavailable');
    expect(envelope.injectionPlan).toBeNull();
  });

  it('plans injection without ever serializing the resolved secret', () => {
    const envelope = resolveExternalAgentSecretRef(baseOptions());

    expect(envelope.status).toBe('resolved');
    expect(envelope.injectionPlan?.status).toBe('planned');
    expect(envelope.injectionPlan?.rawValueIncluded).toBe(false);
    expect(envelope.injectionPlan?.placeholder).toBe('<SecretRef:external-executor-gateway-token>');
    expect(envelope.redaction.placeholder).toBe('<SecretRef:external-executor-gateway-token>');
    expect(envelope.redaction.rawSecretValuePresentInEnvelope).toBe(false);
    expect(envelope.executionGate.processStarted).toBe(false);

    const serialized = JSON.stringify(envelope);
    expect(serialized).not.toContain(SYNTHETIC_SECRET);
    expect(serialized).not.toContain('token=synthetic');
  });

  it('scrubs resolver diagnostics that embed the raw secret', () => {
    const envelope = resolveExternalAgentSecretRef(
      baseOptions({
        resolver: () => ({
          status: 'resolved',
          value: SYNTHETIC_SECRET,
          source: 'fixture',
          realSecretRead: false,
          diagnostics: [`echo token=${SYNTHETIC_SECRET} done`],
        }),
      }),
    );

    expect(envelope.status).toBe('resolved');
    expect(JSON.stringify(envelope)).not.toContain(SYNTHETIC_SECRET);
    expect(envelope.diagnostics.join(' ')).toContain('[redacted-secret]');
  });

  it('records accidental raw input as discarded, never echoed', () => {
    const envelope = resolveExternalAgentSecretRef(baseOptions({ accidentalRawInput: SYNTHETIC_SECRET }));

    expect(envelope.redaction.accidentalRawInputDiscarded).toBe(true);
    expect(JSON.stringify(envelope)).not.toContain(SYNTHETIC_SECRET);
  });
});
