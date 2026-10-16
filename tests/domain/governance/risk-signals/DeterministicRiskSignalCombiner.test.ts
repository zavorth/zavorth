import { AmortizedTrustLedger, MAX_TRUST_CREDIT } from '../../../../src/domain/governance/infrastructure/risk-signals/AmortizedTrustLedger.js';
import { AmortizedTrustSignalProvider } from '../../../../src/domain/governance/infrastructure/risk-signals/AmortizedTrustSignalProvider.js';
import { DeclaredCapabilitySignalProvider } from '../../../../src/domain/governance/infrastructure/risk-signals/DeclaredCapabilitySignalProvider.js';
import { DelegationAttenuationSignalProvider } from '../../../../src/domain/governance/infrastructure/risk-signals/DelegationAttenuationSignalProvider.js';
import { DynamicProvenanceSignalProvider } from '../../../../src/domain/governance/infrastructure/risk-signals/DynamicProvenanceSignalProvider.js';
import {
  DeterministicRiskSignalCombiner,
  defaultRiskSignalProviders,
} from '../../../../src/domain/governance/infrastructure/risk-signals/DeterministicRiskSignalCombiner.js';
import {
  type IRiskSignalProvider,
  type RiskSignalInput,
  type RiskSignalVote,
} from '../../../../src/domain/governance/infrastructure/risk-signals/RiskSignalProvider.js';
import { RuntimeReversibilitySignalProvider } from '../../../../src/domain/governance/infrastructure/risk-signals/RuntimeReversibilitySignalProvider.js';
import { ReversibilityProviderRegistry } from '../../../../src/domain/governance/infrastructure/reversibility/ReversibilityProvider.js';
import type { ApprovalPostureAgentLineage } from '../../../../src/domain/governance/posture/ApprovalPostureContract.js';

function baseInput(overrides: Partial<RiskSignalInput> = {}): RiskSignalInput {
  return {
    toolName: 'read_file',
    capabilityTags: ['filesystem'],
    workspaceRoot: 'C:/ws/proj',
    targetPaths: ['C:/ws/proj/notes.md'],
    sessionId: 'session-1',
    lineage: null,
    mandateTags: null,
    hasExplicitApproval: false,
    ...overrides,
  };
}

class MockDenyProvider implements IRiskSignalProvider {
  public readonly id = 'mock-custom-signal';

  public constructor(private readonly deniedTool: string) {}

  public vote(input: RiskSignalInput): RiskSignalVote {
    if (input.toolName === this.deniedTool) {
      return { providerId: this.id, stance: 'deny', reason: 'mock denial for the custom tool' };
    }
    return { providerId: this.id, stance: 'abstain', reason: 'mock abstention' };
  }
}

class MockTaintReader {
  public tainted = false;
  public throwUnknown = false;
  public assertCalls = 0;

  public isTainted(): boolean {
    return this.tainted;
  }

  public assertActionPermitted(): void {
    this.assertCalls += 1;
    if (this.throwUnknown) {
      throw new Error('tracker infrastructure blew up');
    }
    if (this.tainted) {
      const violation = new Error('tainted gated action');
      (violation as { code?: string }).code = 'ERR_TAINT_VIOLATION';
      throw violation;
    }
  }

  public getEvidence(): readonly { source: string; origin: string; reason: string }[] {
    return this.tainted
      ? [{ source: 'canal-externo-qualquer', origin: 'qa', reason: 'injected' }]
      : [];
  }
}

describe('DeterministicRiskSignalCombiner', () => {
  it('allows when every provider abstains', () => {
    const combiner = new DeterministicRiskSignalCombiner([
      new DeclaredCapabilitySignalProvider(),
      new DelegationAttenuationSignalProvider(),
    ]);
    const verdict = combiner.combine(baseInput());
    expect(verdict.decision).toBe('allow');
    expect(verdict.votes).toHaveLength(2);
  });

  it('fails closed on any single deny and keeps every vote for telemetry', () => {
    const combiner = new DeterministicRiskSignalCombiner([
      new DeclaredCapabilitySignalProvider(),
      new MockDenyProvider('custom-tool'),
    ]);
    const verdict = combiner.combine(baseInput({ toolName: 'custom-tool' }));
    expect(verdict.decision).toBe('deny');
    expect(verdict.reasons).toHaveLength(1);
    expect(verdict.reasons[0]).toContain('mock-custom-signal');
    expect(verdict.votes).toHaveLength(2);
  });

  it('accepts a brand-new mock signal without touching the combiner core', () => {
    const combiner = new DeterministicRiskSignalCombiner([new MockDenyProvider('future-tool')]);
    expect(combiner.combine(baseInput({ toolName: 'future-tool' })).decision).toBe('deny');
    expect(combiner.combine(baseInput({ toolName: 'other-tool' })).decision).toBe('allow');
  });

  it('denies inviolable capabilities without explicit approval, even with no mandate', () => {
    const combiner = new DeterministicRiskSignalCombiner(defaultRiskSignalProviders());
    const verdict = combiner.combine(baseInput({
      toolName: 'run_command',
      capabilityTags: ['shell.unrestricted'],
    }));
    expect(verdict.decision).toBe('deny');
  });

  it('denies a tainted mutating action through the provenance provider', () => {
    const taint = new MockTaintReader();
    taint.tainted = true;
    const combiner = new DeterministicRiskSignalCombiner([
      new DynamicProvenanceSignalProvider(taint),
    ]);
    const verdict = combiner.combine(baseInput());
    expect(verdict.decision).toBe('deny');
    expect(verdict.reasons[0]).toContain('canal-externo-qualquer');
    expect(taint.assertCalls).toBe(1);
  });

  it('denies an amplified delegation lineage', () => {
    const lineage: ApprovalPostureAgentLineage = [
      { agentId: 'root', attenuatedCapabilities: ['workspace.read'] },
      { agentId: 'child', attenuatedCapabilities: ['workspace.*'] },
    ];
    const combiner = new DeterministicRiskSignalCombiner([
      new DelegationAttenuationSignalProvider(),
    ]);
    const verdict = combiner.combine(baseInput({ lineage, capabilityTags: ['workspace.read'] }));
    expect(verdict.decision).toBe('deny');
    expect(verdict.reasons[0]).toContain('amplification');
  });

  it('denies at maximum trust credit when the call is irreversible and external', () => {
    const ledger = new AmortizedTrustLedger(() => 1_000);
    for (let index = 0; index < MAX_TRUST_CREDIT + 50; index += 1) {
      ledger.recordCleanExecution('C:/ws/proj::workspace.read');
    }
    expect(ledger.creditFor('C:/ws/proj::workspace.read')).toBe(MAX_TRUST_CREDIT);
    const combiner = new DeterministicRiskSignalCombiner([
      new AmortizedTrustSignalProvider(ledger),
    ]);
    const verdict = combiner.combine(baseInput({
      toolName: 'external_http_post',
      capabilityTags: ['network.external'],
    }));
    expect(verdict.decision).toBe('deny');
    expect(verdict.reasons[0]).toContain('trust ceiling');
  });

  it('uses the real default composition without throwing on a plain read', () => {
    const combiner = new DeterministicRiskSignalCombiner();
    const verdict = combiner.combine(baseInput({ sessionId: null }));
    expect(['allow', 'deny']).toContain(verdict.decision);
    expect(verdict.votes.length).toBeGreaterThanOrEqual(5);
  });

  it('abstains on reversibility when the registry covers nothing ordinary', () => {
    const registry = new ReversibilityProviderRegistry([]);
    const provider = new RuntimeReversibilitySignalProvider(registry, () => 1_000);
    const combiner = new DeterministicRiskSignalCombiner([provider]);
    const verdict = combiner.combine(baseInput());
    expect(verdict.decision).toBe('allow');
  });
});
