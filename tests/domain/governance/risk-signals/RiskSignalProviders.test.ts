import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { AmortizedTrustLedger, MAX_TRUST_CREDIT, trustDomainFor } from '../../../../src/domain/governance/infrastructure/risk-signals/AmortizedTrustLedger.js';
import { DeclaredCapabilitySignalProvider } from '../../../../src/domain/governance/infrastructure/risk-signals/DeclaredCapabilitySignalProvider.js';
import { DelegationAttenuationSignalProvider } from '../../../../src/domain/governance/infrastructure/risk-signals/DelegationAttenuationSignalProvider.js';
import type { RiskSignalInput } from '../../../../src/domain/governance/infrastructure/risk-signals/RiskSignalProvider.js';
import { RuntimeReversibilitySignalProvider } from '../../../../src/domain/governance/infrastructure/risk-signals/RuntimeReversibilitySignalProvider.js';
import { GitReversibilityProvider, ReversibilityProviderRegistry } from '../../../../src/domain/governance/infrastructure/reversibility/ReversibilityProvider.js';
import type { ApprovalPostureAgentLineage } from '../../../../src/domain/governance/posture/ApprovalPostureContract.js';

function baseInput(overrides: Partial<RiskSignalInput> = {}): RiskSignalInput {
  return {
    toolName: 'read_file',
    capabilityTags: ['filesystem'],
    workspaceRoot: 'C:/ws/proj',
    targetPaths: [],
    sessionId: null,
    lineage: null,
    mandateTags: null,
    hasExplicitApproval: false,
    ...overrides,
  };
}

describe('DeclaredCapabilitySignalProvider', () => {
  const provider = new DeclaredCapabilitySignalProvider();

  it('denies capabilities outside the active mandate tags', () => {
    const vote = provider.vote(baseInput({
      capabilityTags: ['media.audio'],
      mandateTags: ['filesystem'],
    }));
    expect(vote.stance).toBe('deny');
    expect(vote.reason).toContain('outside the active mandate tags');
  });

  it('abstains when every tag is inside the mandate tags', () => {
    const vote = provider.vote(baseInput({
      capabilityTags: ['filesystem'],
      mandateTags: ['filesystem', 'local-observation'],
    }));
    expect(vote.stance).toBe('abstain');
  });

  it('denies inviolable tags without explicit approval even with no mandate', () => {
    for (const tag of ['shell.unrestricted', 'network.external', 'credentials', 'delete.permanent']) {
      const vote = provider.vote(baseInput({ capabilityTags: [tag] }));
      expect(vote.stance).toBe('deny');
    }
  });

  it('defers inviolable tags to explicit approval instead of denying', () => {
    const vote = provider.vote(baseInput({
      capabilityTags: ['shell.unrestricted'],
      hasExplicitApproval: true,
    }));
    expect(vote.stance).toBe('abstain');
  });
});

describe('DelegationAttenuationSignalProvider', () => {
  const provider = new DelegationAttenuationSignalProvider();

  it('abstains without lineage and lets the legacy posture govern', () => {
    expect(provider.vote(baseInput()).stance).toBe('abstain');
  });

  it('denies an amplified chain', () => {
    const lineage: ApprovalPostureAgentLineage = [
      { agentId: 'root', attenuatedCapabilities: ['workspace.read'] },
      { agentId: 'child', attenuatedCapabilities: ['*'] },
    ];
    const vote = provider.vote(baseInput({ lineage, capabilityTags: ['workspace.read'] }));
    expect(vote.stance).toBe('deny');
  });

  it('denies capabilities outside the leaf attenuated subset', () => {
    const lineage: ApprovalPostureAgentLineage = [
      { agentId: 'root', attenuatedCapabilities: ['workspace.*'] },
      { agentId: 'child', attenuatedCapabilities: ['workspace.read'] },
    ];
    const vote = provider.vote(baseInput({ lineage, capabilityTags: ['workspace.write'] }));
    expect(vote.stance).toBe('deny');
  });

  it('abstains on a holding chain inside the leaf subset', () => {
    const lineage: ApprovalPostureAgentLineage = [
      { agentId: 'root', attenuatedCapabilities: ['workspace.*'] },
      { agentId: 'child', attenuatedCapabilities: ['workspace.read'] },
    ];
    const vote = provider.vote(baseInput({ lineage, capabilityTags: ['workspace.read'] }));
    expect(vote.stance).toBe('abstain');
  });
});

describe('RuntimeReversibilitySignalProvider', () => {
  it('resolves coverage once per unchanged target (no git spawn per call)', () => {
    let resolves = 0;
    const registry = {
      coversWriteTo: () => {
        resolves += 1;
        return { covered: true, providerId: 'mock', reason: 'mocked' };
      },
    } as unknown as ReversibilityProviderRegistry;
    const provider = new RuntimeReversibilitySignalProvider(registry, () => 1_000);
    const input = baseInput({ workspaceRoot: 'C:/ws', targetPaths: ['C:/ws/a.txt'] });
    expect(provider.vote(input).stance).toBe('abstain');
    expect(provider.vote(input).stance).toBe('abstain');
    expect(resolves).toBe(1);
  });

  it('denies uncovered writes carrying inviolable tags without approval', () => {
    const registry = {
      coversWriteTo: () => ({ covered: false, providerId: 'mock', reason: 'mocked' }),
    } as unknown as ReversibilityProviderRegistry;
    const provider = new RuntimeReversibilitySignalProvider(registry, () => 1_000);
    const vote = provider.vote(baseInput({
      workspaceRoot: 'C:/ws',
      targetPaths: ['C:/ws/a.txt'],
      capabilityTags: ['delete.permanent'],
    }));
    expect(vote.stance).toBe('deny');
  });

  it('reads real git coverage for a fresh file inside a work tree', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-rev-'));
    const provider = new RuntimeReversibilitySignalProvider(
      new ReversibilityProviderRegistry([new GitReversibilityProvider()]),
      () => 1_000,
    );
    const vote = provider.vote(baseInput({
      workspaceRoot: root,
      targetPaths: [path.join(root, 'fresh.txt')],
    }));
    expect(vote.stance).toBe('abstain');
    fs.rmSync(root, { recursive: true, force: true });
  });
});

describe('AmortizedTrustLedger', () => {
  it('saturates credit at the hard ceiling and stays deterministic', () => {
    const ledger = new AmortizedTrustLedger(() => 7_000);
    const domain = trustDomainFor('C:/WS/Proj', 'Workspace.Read');
    for (let index = 0; index < MAX_TRUST_CREDIT + 10; index += 1) {
      ledger.recordCleanExecution(domain);
    }
    expect(ledger.creditFor(domain)).toBe(MAX_TRUST_CREDIT);
    expect(ledger.creditFor(trustDomainFor('c:/ws/proj', 'workspace.read'))).toBe(MAX_TRUST_CREDIT);
    expect(ledger.creditFor('elsewhere::other')).toBe(0);
  });
});
