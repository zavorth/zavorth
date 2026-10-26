import { DelegatingCapabilityTool } from '../../../../src/domain/orchestration/capabilities/DelegatingCapabilityTool.js';
import { AgentReliabilityLedger } from '../../../../src/domain/execution/health/AgentReliabilityLedger.js';
import { manifest } from './DelegatedCapabilityManifest.fixture.js';
import { AgentContextTaintTracker } from '../../../../src/domain/security/sentinel/AgentContextTaintTracker.js';
import type { ZavorthExternalAgentGatewayService } from '../../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';

const MANIFEST = manifest();
const CAPABILITY_ID = 'external:discovery-demo-cli:tool.search';
const AGENT_ID = 'discovery-demo-cli';
const FIXED_CLOCK = () => 1_780_000_000_000;

function makeRuntime(invokeStatus: string, options: { taintTracker?: AgentContextTaintTracker; withLedger?: boolean } = {}) {
  const ledger = new AgentReliabilityLedger({ now: FIXED_CLOCK });
  const invokeCalls: Array<Record<string, unknown>> = [];
  const gateway = {
    invoke: async (input: Record<string, unknown>) => {
      invokeCalls.push(input);
      return { status: invokeStatus };
    },
  } as unknown as Pick<ZavorthExternalAgentGatewayService, 'invoke'>;
  const tool = new DelegatingCapabilityTool({
    arsenal: {
      resolve: (capabilityId: string) => (capabilityId === CAPABILITY_ID ? MANIFEST : null),
    },
    gateway,
    taintTracker: options.taintTracker ?? new AgentContextTaintTracker(),
    selectTransport: () => ({ selected: 'cli', fallbackOrder: ['cli'], reason: "Selected 'cli'." }),
    ...(options.withLedger === false ? {} : { reliabilityLedger: ledger }),
  });
  return { ledger, tool, invokeCalls };
}

describe('DelegatingCapabilityTool reliability wiring — facts, not equations', () => {
  it('records a succeeded fact when the gateway completes the delegation', async () => {
    const { ledger, tool } = makeRuntime('completed');
    const outcome = await tool.delegate({ capabilityId: CAPABILITY_ID, prompt: 'run', sessionId: 's1' });

    expect(outcome.status).toBe('delegated');
    const records = ledger.recentOutcomes(AGENT_ID);
    expect(records).toHaveLength(1);
    expect(records[0]?.kind).toBe('succeeded');
    expect(records[0]?.source).toBe('delegating-capability-tool');
    expect(records[0]?.summary).toContain(CAPABILITY_ID);
    expect(records[0]?.summary).toContain('delegated');
  });

  it('records a governed refusal when the approval gate blocks the receipt', async () => {
    const { ledger, tool } = makeRuntime('blocked');
    const outcome = await tool.delegate({ capabilityId: CAPABILITY_ID, prompt: 'run', sessionId: 's2' });

    expect(outcome.status).toBe('blocked');
    expect(ledger.recentOutcomes(AGENT_ID)[0]?.kind).toBe('governed-refusal');
  });

  it('records a transient failure when the gateway reports a failed execution', async () => {
    const { ledger, tool } = makeRuntime('failed');
    const outcome = await tool.delegate({ capabilityId: CAPABILITY_ID, prompt: 'run', sessionId: 's3' });

    expect(outcome.status).toBe('blocked');
    expect(ledger.recentOutcomes(AGENT_ID)[0]?.kind).toBe('transient-failure');
  });

  it('records armor stops (taint) as governed refusals that never degrade the badge', async () => {
    const taintTracker = new AgentContextTaintTracker();
    taintTracker.markTainted({
      sessionId: 'tainted',
      source: 'web_fetch',
      origin: 'https://untrusted.example',
      reason: 'prompt injection payload',
    });
    const { ledger, tool } = makeRuntime('completed', { taintTracker });
    const outcome = await tool.delegate({ capabilityId: CAPABILITY_ID, prompt: 'run', sessionId: 'tainted' });

    expect(outcome.status).toBe('blocked');
    expect(outcome.reason).toContain('TAINTED');
    expect(ledger.recentOutcomes(AGENT_ID)[0]?.kind).toBe('governed-refusal');
    // The security block is a recorded fact, never a technical penalty.
    const assessment = ledger.deriveHealthBadge(AGENT_ID);
    expect(assessment.health).toBe('ok');
    expect(assessment.lastTechnicalFailure).toBeNull();
  });

  it('records nothing when the capability is unknown (no agent identity)', async () => {
    const { ledger, tool } = makeRuntime('completed');
    const outcome = await tool.delegate({
      capabilityId: 'external:ghost:tool.none',
      prompt: 'run',
      sessionId: 's4',
    });

    expect(outcome.status).toBe('blocked');
    expect(ledger.listAgents()).toEqual([]);
  });

  it('keeps the original behavior when no ledger is wired', async () => {
    const { tool, invokeCalls } = makeRuntime('completed', { withLedger: false });
    const outcome = await tool.delegate({ capabilityId: CAPABILITY_ID, prompt: 'run', sessionId: 's5' });

    expect(outcome.status).toBe('delegated');
    expect(invokeCalls).toHaveLength(1);
  });
});
