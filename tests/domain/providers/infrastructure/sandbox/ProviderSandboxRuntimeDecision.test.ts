/**
 * The runtime decision of a provider plugin.
 *
 * The decision is the platform's own: a narrow profile resolves to `allow`
 * and nobody is asked; a profile outside the ordinary asks once; a standing
 * grant answers for good; a capability the platform never gives blocks the
 * plugin.
 */

import { describe, expect, it } from '@jest/globals';

import {
  ProviderSandboxRuntimeDecisionService,
  type ProviderSandboxApprovalPort,
  type ProviderSandboxLeasePort,
  type ProviderSandboxLifecyclePort,
} from '../../../../../src/domain/providers/infrastructure/sandbox/ProviderSandboxRuntimeDecision.js';
import type { ZavorthPackagePermission } from '../../../../../src/domain/ecosystem/application/contracts/ZavorthPackageManifest.js';

const NETWORK_ONLY: ZavorthPackagePermission[] = [
  { kind: 'network.http', scope: 'external', reason: 'reaches the model endpoint', required: true },
  { kind: 'secret.read', scope: 'external', reason: 'reads its own credential', required: true },
];

const OUTSIDE_THE_ORDINARY: ZavorthPackagePermission[] = [
  ...NETWORK_ONLY,
  { kind: 'shell.exec', scope: 'local', reason: 'runs a helper command', required: true },
];

const FORBIDDEN: ZavorthPackagePermission[] = [
  ...NETWORK_ONLY,
  { kind: 'memory.read', scope: 'local', reason: 'reads the agent memory', required: true },
];

function makeService(overrides: {
  approved?: boolean;
  lease?: boolean;
  pending?: boolean;
} = {}): { service: ProviderSandboxRuntimeDecisionService; approvals: string[] } {
  const approvals: string[] = [];
  const lifecycle: ProviderSandboxLifecyclePort = {
    plan: () => ({
      selectedRuntime: 'docker',
      status: 'ready' as const,
      approvalRequired: false,
      approvalReason: null,
      notices: ['The provider runs in the sandbox runtime.', 'The sandbox is released after the call.'],
      canRunNow: true,
      reason: 'The lifecycle plan selected the docker runtime.',
    }),
  };
  const approval: ProviderSandboxApprovalPort = {
    requestApproval: () => {
      const approvalId = `approval-${approvals.length + 1}`;
      approvals.push(approvalId);
      return approvalId;
    },
    isApproved: () => overrides.approved === true,
    isPending: (approvalId) => (overrides.pending === undefined
      ? approvals.includes(approvalId)
      : overrides.pending),
  };
  const lease: ProviderSandboxLeasePort = {
    activeLease: () => (overrides.lease
      ? {
          leaseId: 'lease-1',
          subjectId: 'my-api',
          workspaceId: '/plugins/my-api',
          toolQualifiedName: 'provider.sandbox.run',
          durationMs: 60_000,
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        }
      : null),
  };
  return {
    service: new ProviderSandboxRuntimeDecisionService({ lifecycle, approval, lease }),
    approvals,
  };
}

describe('provider sandbox runtime decision', () => {
  it('resolves a narrow profile to allow without asking the operator', () => {
    const { service, approvals } = makeService();

    const decision = service.decide({
      providerId: 'my-api',
      sandboxProfile: 'networked',
      permissions: NETWORK_ONLY,
      isolation: 'container',
      baseUrl: 'https://api.example.com',
      workspaceId: '/plugins/my-api',
    });

    expect(decision.posture).toBe('allow');
    expect(decision.approvalRequired).toBe(false);
    expect(decision.approvalId).toBeNull();
    expect(approvals).toHaveLength(0);
    expect(decision.risk).toBe('attention');
    expect(decision.plannedRuntime).toBe('docker');
    expect(decision.notices).toHaveLength(2);
  });

  it('asks the operator once for a profile outside the ordinary', () => {
    const { service, approvals } = makeService();

    const decision = service.decide({
      providerId: 'my-api',
      sandboxProfile: 'restricted',
      permissions: OUTSIDE_THE_ORDINARY,
      isolation: 'container',
      baseUrl: 'https://api.example.com',
      workspaceId: '/plugins/my-api',
    });

    expect(decision.posture).toBe('requires_approval');
    expect(decision.approvalRequired).toBe(true);
    expect(decision.approvalId).toBe('approval-1');
    expect(approvals).toEqual(['approval-1']);
    expect(decision.risk).toBe('danger');
  });

  it('removes the prompt when the operator granted the provider', () => {
    const { service, approvals } = makeService({ lease: true });

    const decision = service.decide({
      providerId: 'my-api',
      sandboxProfile: 'restricted',
      permissions: OUTSIDE_THE_ORDINARY,
      isolation: 'container',
      baseUrl: 'https://api.example.com',
      workspaceId: '/plugins/my-api',
    });

    expect(decision.posture).toBe('allow');
    expect(decision.approvalRequired).toBe(false);
    expect(approvals).toHaveLength(0);
  });

  it('accepts the decision of an approval the operator already granted', () => {
    const { service, approvals } = makeService({ approved: true });

    const decision = service.decide({
      providerId: 'my-api',
      sandboxProfile: 'restricted',
      permissions: OUTSIDE_THE_ORDINARY,
      isolation: 'container',
      baseUrl: 'https://api.example.com',
      workspaceId: '/plugins/my-api',
      approvalId: 'approval-existing',
    });

    expect(decision.posture).toBe('requires_approval');
    expect(decision.approvalRequired).toBe(false);
    expect(decision.approvalId).toBe('approval-existing');
    expect(approvals).toHaveLength(0);
  });

  it('opens a new window when the previous one is no longer waiting', () => {
    const { service, approvals } = makeService({ pending: false });

    const first = service.decide({
      providerId: 'my-api',
      sandboxProfile: 'restricted',
      permissions: OUTSIDE_THE_ORDINARY,
      isolation: 'container',
      baseUrl: 'https://api.example.com',
      workspaceId: '/plugins/my-api',
    });
    expect(first.approvalId).toBe('approval-1');

    // The window expired before the operator answered: a new one is opened.
    const second = service.decide({
      providerId: 'my-api',
      sandboxProfile: 'restricted',
      permissions: OUTSIDE_THE_ORDINARY,
      isolation: 'container',
      baseUrl: 'https://api.example.com',
      workspaceId: '/plugins/my-api',
      approvalId: first.approvalId,
    });
    expect(second.approvalId).toBe('approval-2');
    expect(second.approvalRequired).toBe(true);
    expect(approvals).toEqual(['approval-1', 'approval-2']);
  });

  it('blocks a plugin that declares a capability the platform never gives', () => {
    const { service, approvals } = makeService();

    const decision = service.decide({
      providerId: 'my-api',
      sandboxProfile: 'restricted',
      permissions: FORBIDDEN,
      isolation: 'container',
      baseUrl: 'https://api.example.com',
      workspaceId: '/plugins/my-api',
    });

    expect(decision.posture).toBe('blocked');
    expect(decision.approvalRequired).toBe(false);
    expect(approvals).toHaveLength(0);
  });

  it('keeps the credential out of the effect: it is a delivery, not an effect', () => {
    const { service } = makeService();

    const decision = service.decide({
      providerId: 'my-api',
      sandboxProfile: 'networked',
      permissions: NETWORK_ONLY,
      isolation: 'container',
      baseUrl: 'https://api.example.com',
      workspaceId: '/plugins/my-api',
      credentialEnvNames: ['MY_API_KEY'],
    });

    expect(decision.effect.secretAccess).toHaveLength(0);
    expect(decision.effect.networkEgress).toHaveLength(1);
    expect(decision.effect.networkEgress[0]?.uri).toBe('https://api.example.com');
    expect(decision.effect.metadata?.['credentialDeliveredByPlatform']).toBe(true);
  });
});
