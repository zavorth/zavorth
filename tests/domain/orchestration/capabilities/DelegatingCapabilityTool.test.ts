import { DelegatingCapabilityTool } from '../../../../src/domain/orchestration/capabilities/DelegatingCapabilityTool.js';
import type { DelegatingCapabilityToolRuntime } from '../../../../src/domain/orchestration/capabilities/DelegatingCapabilityTool.js';
import type { DelegatedCapabilityArsenalService } from '../../../../src/domain/orchestration/capabilities/DelegatedCapabilityArsenalService.js';
import type { DelegatedCapabilityManifest } from '../../../../src/domain/orchestration/capabilities/DelegatedCapabilityManifest.js';
import { manifest } from './DelegatedCapabilityManifest.fixture.js';
import { AgentContextTaintTracker } from '../../../../src/domain/security/sentinel/AgentContextTaintTracker.js';
import { TransportSelectionPolicy } from '../../../../src/application/external-agents/TransportSelectionPolicy.js';
import type { ZavorthExternalAgentGatewayService } from '../../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';

const MANIFEST = manifest();
const CAPABILITY_ID = 'external:discovery-demo-cli:tool.search';
const AGENT_ID = 'discovery-demo-cli';

function arsenalWith(...manifests: DelegatedCapabilityManifest[]): Pick<DelegatedCapabilityArsenalService, 'resolve'> {
  const byId = new Map(manifests.map((entry) => [entry.capabilityId, entry]));
  return {
    resolve: (capabilityId: string) => byId.get(String(capabilityId || '').trim()) ?? null,
  };
}

function gatewayStub(initialStatus: string) {
  const invokeCalls: Array<Record<string, unknown>> = [];
  let status = initialStatus;
  const gateway = {
    invoke: async (input: Record<string, unknown>) => {
      invokeCalls.push(input);
      if (status === 'THROW') {
        throw new Error('socket hang up');
      }
      return { status };
    },
  } as unknown as Pick<ZavorthExternalAgentGatewayService, 'invoke'>;
  return {
    gateway,
    invokeCalls,
    setStatus: (next: string) => {
      status = next;
    },
  };
}

function makeTool(runtime: Partial<Omit<DelegatingCapabilityToolRuntime, 'gateway'>> = {}) {
  const stub = gatewayStub('completed');
  return {
    stub,
    tool: new DelegatingCapabilityTool({
      arsenal: arsenalWith(MANIFEST),
      taintTracker: new AgentContextTaintTracker(),
      selectTransport: () => ({ selected: 'cli', fallbackOrder: ['cli'], reason: "Selected 'cli' as the best declared-healthy transport." }),
      ...runtime,
      gateway: runtime.gateway ?? stub.gateway,
    }),
  };
}

describe('DelegatingCapabilityTool (P1.c governed delegation)', () => {
  it('delegates through the three gates to the canonical gateway invoke', async () => {
    const { tool, stub } = makeTool();

    const outcome = await tool.delegate({
      capabilityId: CAPABILITY_ID,
      prompt: 'search the workspace for stale invoices',
      sessionId: 'clean-session',
    });

    expect(outcome.status).toBe('delegated');
    expect(outcome.provenance).toBe(`external:${AGENT_ID}`);
    expect(outcome.transportKind).toBe('cli');
    expect(outcome.receipt).toEqual({ status: 'completed' });
    expect(stub.invokeCalls).toHaveLength(1);
    expect(stub.invokeCalls[0]).toMatchObject({
      profileId: AGENT_ID,
      prompt: 'search the workspace for stale invoices',
      requestedBy: 'delegating-capability-tool',
      approvalGranted: false,
      dryRun: true,
    });
  });

  it('blocks unknown capabilities without ever touching the gateway', async () => {
    const { tool, stub } = makeTool();
    const outcome = await tool.delegate({
      capabilityId: 'external:discovery-ghost:tool.none',
      prompt: 'do something',
      sessionId: 'clean-session',
    });
    expect(outcome.status).toBe('blocked');
    expect(outcome.reason).toContain('not published in the delegated capability arsenal');
    expect(stub.invokeCalls).toHaveLength(0);
  });

  it('intercepts delegation from a TAINTED context through the STOCK Sentinel set', async () => {
    const taintTracker = new AgentContextTaintTracker();
    taintTracker.markTainted({
      sessionId: 's1',
      source: 'web_fetch',
      origin: 'https://untrusted.example',
      reason: 'prompt injection payload detected',
    });
    const { tool, stub } = makeTool({ taintTracker });

    const outcome = await tool.delegate({ capabilityId: CAPABILITY_ID, prompt: 'run', sessionId: 's1' });

    expect(outcome.status).toBe('blocked');
    expect(outcome.reason).toContain('TAINTED');
    expect(outcome.reason).toContain('prompt injection payload detected');
    expect(stub.invokeCalls).toHaveLength(0);
  });

  it('intercepts delegation through the domain action on trackers configured for it', async () => {
    const taintTracker = new AgentContextTaintTracker({ customBlockedActions: ['delegate_external_agent'] });
    taintTracker.markTainted({
      sessionId: 's2',
      source: 'email',
      origin: 'mailbox-7',
      reason: 'suspicious attachment instructions',
    });
    const { tool, stub } = makeTool({ taintTracker });

    const outcome = await tool.delegate({ capabilityId: CAPABILITY_ID, prompt: 'run', sessionId: 's2' });

    expect(outcome.status).toBe('blocked');
    expect(outcome.reason).toContain('delegate_external_agent');
    expect(stub.invokeCalls).toHaveLength(0);
  });

  it('stays fail-closed when no transport declarations are wired', async () => {
    const { tool } = makeTool({ selectTransport: undefined });
    const outcome = await tool.delegate({ capabilityId: CAPABILITY_ID, prompt: 'run', sessionId: 's3' });
    expect(outcome.status).toBe('blocked');
    expect(outcome.reason).toContain('No transport declarations wired for delegated execution');
  });

  it('channels the call through the REAL TransportSelectionPolicy (P1.a)', async () => {
    const policy = new TransportSelectionPolicy();
    const { tool, stub } = makeTool({
      selectTransport: (agentId) => policy.select([{ kind: 'cli', supported: true }]),
    });

    const outcome = await tool.delegate({ capabilityId: CAPABILITY_ID, prompt: 'run', sessionId: 's4' });
    expect(outcome.status).toBe('delegated');
    expect(outcome.transportKind).toBe('cli');
    expect(stub.invokeCalls[0]).toMatchObject({ profileId: AGENT_ID });
  });

  it('relays the policy fail-closed verdict as the auditable block reason', async () => {
    const policy = new TransportSelectionPolicy();
    const { tool } = makeTool({
      selectTransport: (agentId) => policy.select([]),
    });

    const outcome = await tool.delegate({ capabilityId: CAPABILITY_ID, prompt: 'run', sessionId: 's5' });
    expect(outcome.status).toBe('blocked');
    expect(outcome.reason).toContain('No usable transport declared; fail-closed selection.');
  });

  it('honors approval semantics: unapproved delegation stays dry-run', async () => {
    const { tool, stub } = makeTool();

    await tool.delegate({
      capabilityId: CAPABILITY_ID,
      prompt: 'live run',
      sessionId: 's6',
      approvalGranted: true,
      dryRun: false,
    });
    expect(stub.invokeCalls[0]).toMatchObject({ approvalGranted: true, dryRun: false });

    await tool.delegate({
      capabilityId: CAPABILITY_ID,
      prompt: 'unapproved run',
      sessionId: 's6',
      approvalGranted: false,
      dryRun: false,
    });
    expect(stub.invokeCalls[1]).toMatchObject({ approvalGranted: false, dryRun: true });
  });

  it('blocks when no gateway is wired, when the gateway fails, or when it throws', async () => {
    const unwired = new DelegatingCapabilityTool({
      arsenal: arsenalWith(MANIFEST),
      taintTracker: new AgentContextTaintTracker(),
      selectTransport: () => ({ selected: 'cli', fallbackOrder: ['cli'], reason: 'Selected cli.' }),
    });
    const blockedUnwired = await unwired.delegate({ capabilityId: CAPABILITY_ID, prompt: 'run', sessionId: 's7' });
    expect(blockedUnwired.status).toBe('blocked');
    expect(blockedUnwired.reason).toContain('No external agent gateway wired');

    const { tool, stub } = makeTool();
    stub.setStatus('failed');
    const failed = await tool.delegate({ capabilityId: CAPABILITY_ID, prompt: 'run', sessionId: 's7' });
    expect(failed.status).toBe('blocked');
    expect(failed.reason).toContain('status "failed"');

    stub.setStatus('THROW');
    const thrown = await tool.delegate({ capabilityId: CAPABILITY_ID, prompt: 'run', sessionId: 's7' });
    expect(thrown.status).toBe('blocked');
    expect(thrown.reason).toContain('Delegated invoke failed: socket hang up');
  });
});
