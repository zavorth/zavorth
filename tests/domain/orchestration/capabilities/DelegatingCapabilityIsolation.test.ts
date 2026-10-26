import { DelegatingCapabilityTool } from '../../../../src/domain/orchestration/capabilities/DelegatingCapabilityTool.js';
import type { IsolationPreparationOutcome } from '../../../../src/domain/orchestration/capabilities/DelegatingCapabilityTool.js';
import { manifest } from './DelegatedCapabilityManifest.fixture.js';
import { AgentContextTaintTracker } from '../../../../src/domain/security/sentinel/AgentContextTaintTracker.js';
import type { ZavorthExternalAgentGatewayService } from '../../../../src/domain/execution/application/ZavorthExternalAgentGatewayService.js';

const MANIFEST = manifest();
const CAPABILITY_ID = 'external:discovery-demo-cli:tool.search';

function makeStubs(preparation: IsolationPreparationOutcome) {
  const sequence: string[] = [];
  const arsenal = {
    resolve: (capabilityId: string) =>
      String(capabilityId || '').trim() === CAPABILITY_ID ? MANIFEST : null,
  };
  const gateway = {
    invoke: async () => {
      sequence.push('invoke');
      return { status: 'completed' };
    },
  } as unknown as Pick<ZavorthExternalAgentGatewayService, 'invoke'>;
  const isolation = {
    prepareForAgent: async () => {
      sequence.push('prepare');
      return preparation;
    },
    releaseForAgent: async () => {
      sequence.push('release');
      return { released: true, reason: 'released' };
    },
  };
  return { sequence, arsenal, gateway, isolation };
}

function makeTool(stubs: ReturnType<typeof makeStubs>, withIsolation: boolean) {
  return new DelegatingCapabilityTool({
    arsenal: stubs.arsenal,
    gateway: stubs.gateway,
    taintTracker: new AgentContextTaintTracker(),
    selectTransport: () => ({ selected: 'cli', fallbackOrder: ['cli'], reason: "Selected 'cli'." }),
    ...(withIsolation ? { isolation: stubs.isolation } : {}),
  });
}

describe('DelegatingCapabilityTool isolation wiring (P1.d fiação)', () => {
  it('mounts the isolation before dispatch and releases it afterwards', async () => {
    const stubs = makeStubs({
      prepared: true,
      kind: 'process-direct',
      degradedFrom: null,
      handleId: 'iso-1',
      reason: "prepared 'process-direct' isolation runtime",
    });
    const tool = makeTool(stubs, true);

    const outcome = await tool.delegate({
      capabilityId: CAPABILITY_ID,
      prompt: 'run the report',
      sessionId: 'iso-session-1',
    });

    expect(outcome.status).toBe('delegated');
    expect(outcome.isolationKind).toBe('process-direct');
    expect(stubs.sequence).toEqual(['prepare', 'invoke', 'release']);
  });

  it('blocks the delegation when isolation preparation fails, touching nothing', async () => {
    const stubs = makeStubs({
      prepared: false,
      kind: 'container-docker',
      degradedFrom: null,
      handleId: null,
      reason: 'docker daemon is down; fail-closed',
    });
    const tool = makeTool(stubs, true);

    const outcome = await tool.delegate({
      capabilityId: CAPABILITY_ID,
      prompt: 'run the report',
      sessionId: 'iso-session-2',
    });

    expect(outcome.status).toBe('blocked');
    expect(outcome.isolationKind).toBe('container-docker');
    expect(outcome.reason).toContain('Isolation preparation failed: docker daemon is down; fail-closed');
    expect(stubs.sequence).toEqual(['prepare']);
  });

  it('still releases the isolation when the gateway invoke throws', async () => {
    const stubs = makeStubs({
      prepared: true,
      kind: 'process-direct',
      degradedFrom: null,
      handleId: 'iso-1',
      reason: "prepared 'process-direct' isolation runtime",
    });
    stubs.gateway.invoke = async () => {
      stubs.sequence.push('invoke');
      throw new Error('socket hang up');
    };
    const tool = makeTool(stubs, true);

    const outcome = await tool.delegate({
      capabilityId: CAPABILITY_ID,
      prompt: 'run the report',
      sessionId: 'iso-session-3',
    });

    expect(outcome.status).toBe('blocked');
    expect(outcome.reason).toContain('Delegated invoke failed: socket hang up');
    expect(stubs.sequence).toEqual(['prepare', 'invoke', 'release']);
  });

  it('keeps the P1.c behavior untouched when no isolation port is wired', async () => {
    const stubs = makeStubs({
      prepared: true,
      kind: null,
      degradedFrom: null,
      handleId: null,
      reason: 'unused',
    });
    const tool = makeTool(stubs, false);

    const outcome = await tool.delegate({
      capabilityId: CAPABILITY_ID,
      prompt: 'run the report',
      sessionId: 'iso-session-4',
    });

    expect(outcome.status).toBe('delegated');
    expect(outcome.isolationKind).toBeNull();
    expect(stubs.sequence).toEqual(['invoke']);
  });

  it('handles direct-dispatch preparations (kind null) and still releases', async () => {
    const stubs = makeStubs({
      prepared: true,
      kind: null,
      degradedFrom: null,
      handleId: null,
      reason: 'declares no canonical isolation requirement; direct dispatch',
    });
    const tool = makeTool(stubs, true);

    const outcome = await tool.delegate({
      capabilityId: CAPABILITY_ID,
      prompt: 'run the report',
      sessionId: 'iso-session-5',
    });

    expect(outcome.status).toBe('delegated');
    expect(outcome.isolationKind).toBeNull();
    expect(stubs.sequence).toEqual(['prepare', 'invoke', 'release']);
  });
});
