import {
  AgentRunAutomaticSkillInvocationService,
  createDefaultSkillSelector,
} from '../../../src/domain/execution/infrastructure/agent/AgentRunAutomaticSkillInvocationService.js';
import type { ICapabilitySearchPort } from '../../../src/domain/ecosystem/domain/contracts/ICapabilitySearchPort.js';
import type { UniversalAgentRun } from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';
import type { UniversalAgentRequest } from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';
import { type SkillMetadata } from '../../../src/domain/ecosystem/skills/skills/SkillPackageService.js';

function skill(name: string, aliases: string[] = []): SkillMetadata {
  return {
    name,
    description: `${name} skill`,
    aliases,
    dirPath: `C:/skills/${name}`,
    skillFilePath: `C:/skills/${name}/SKILL.md`,
    supportFilePaths: [],
  };
}

function approvingHarness() {
  return {
    evaluateAutoApproval: jest.fn(() => ({
      autoApproved: true,
      reason: 'Auto-approved by standing grant on namespace "skill.invoke:*".',
    })),
  };
}

function denyingHarness(reason: string) {
  return {
    evaluateAutoApproval: jest.fn(() => ({
      autoApproved: false,
      reason,
    })),
  };
}

/**
 * Local run factory: builds the UniversalAgentRun/Request fixtures directly
 * (same pattern as AgentRunToolCallRepair.test.ts) instead of routing through
 * AgentRunService, whose transitive barrel graph is being restructured by the
 * concurrent M13 lane.
 */
function buildRun(requestText: string, prefix: string): { run: UniversalAgentRun; request: UniversalAgentRequest } {
  const createdAt = '2026-06-10T15:00:00.000Z';
  const run: UniversalAgentRun = {
    id: `run-${prefix}`,
    traceId: `trace-${prefix}`,
    requestId: `request-${prefix}`,
    sessionId: `session-${prefix}`,
    userId: 'operator',
    channel: 'cli',
    title: requestText,
    input: requestText,
    status: 'running',
    createdAt,
    updatedAt: createdAt,
    summary: '',
    events: [],
    toolExposure: { mode: 'safe', summary: 'Tools exposed.', tools: [] },
    replyPorts: [],
    modelProfile: { providerLabel: 'test', modelLabel: 'test', routingPolicy: 'direct' },
    approvals: [],
    artifacts: [],
    memorySignals: [],
    metadata: {},
  };
  const request: UniversalAgentRequest = {
    userId: 'operator',
    channel: 'cli',
    sessionId: `session-${prefix}`,
    text: requestText,
    requestedTools: [],
  };
  return { run, request };
}

describe('createDefaultSkillSelector (hexagonal port-based default)', () => {
  function fakePort(matches: string[], track: { searched: boolean; indexed: boolean }): ICapabilitySearchPort {
    return {
      search: async () => {
        track.searched = true;
        return matches.map((capabilityId, index) => ({
          capabilityId,
          score: 1 / (index + 1),
          matchKind: 'hybrid' as const,
          provenance: 'test',
        }));
      },
      indexCapabilities: async () => {
        track.indexed = true;
      },
    };
  }

  it('maps the port ranking to primary and support skills', async () => {
    const track = { searched: false, indexed: false };
    const selector = createDefaultSkillSelector(fakePort(['debugging', 'system-design'], track));

    const selection = await selector('help me fix this crash', [skill('debugging'), skill('system-design')]);

    expect(track.indexed).toBe(true);
    expect(track.searched).toBe(true);
    expect(selection.primarySkillName).toBe('debugging');
    expect(selection.supportSkillName).toBe('system-design');
  });

  it('short-circuits on explicit skill mentions without touching the port', async () => {
    const track = { searched: false, indexed: false };
    const selector = createDefaultSkillSelector(fakePort([], track));

    const selection = await selector('please run the debugging skill now', [
      skill('debugging'),
      skill('system-design'),
    ]);

    expect(selection.primarySkillName).toBe('debugging');
    expect(track.searched).toBe(false);
    expect(track.indexed).toBe(false);
  });

  it('treats an empty port ranking as no selection (relative cutoff honored)', async () => {
    const track = { searched: false, indexed: false };
    const selector = createDefaultSkillSelector(fakePort([], track));

    const selection = await selector('random small talk', [skill('debugging')]);

    expect(selection.primarySkillName).toBeNull();
    expect(selection.supportSkillName).toBeNull();
  });
});

describe('AgentRunAutomaticSkillInvocationService (F4 live invocation)', () => {
  it('auto-selects a governed skill and invokes the bridge LIVE under an approving mandate', async () => {
    const skillBridge = {
      invoke: jest.fn(async () => ({
        status: 'ready',
        skillName: 'debugging',
        mode: 'live',
        promptEnvelope: {
          text: 'Governed debugging skill prompt',
        },
        receipts: [{ id: 'skill-receipt-1' }],
      })),
    };
    const harness = approvingHarness();
    const service = new AgentRunAutomaticSkillInvocationService({
      skillLoader: { loadAll: jest.fn(() => [skill('debugging'), skill('system-design')]) },
      skillSelector: jest.fn(async () => ({ primarySkillName: 'debugging', supportSkillName: null })),
      skillBridge,
      approvalHarness: harness,
    });
    const { run, request } = buildRun('tem um bug erro falha crash nesse fluxo', 'auto-skill');

    const snapshot = await service.apply({ run, request });

    expect(harness.evaluateAutoApproval).toHaveBeenCalledWith(expect.objectContaining({
      actionName: 'skill.invoke:debugging',
      sessionId: 'session-auto-skill',
    }));
    expect(skillBridge.invoke).toHaveBeenCalledWith(expect.objectContaining({
      skillName: 'debugging',
      intent: request.text,
      mode: 'live',
      channel: 'cli',
      sessionId: 'session-auto-skill',
      actorId: 'operator',
    }));
    expect(snapshot).toMatchObject({
      status: 'selected',
      selectedSkillName: 'debugging',
      mode: 'live',
      receiptIds: ['skill-receipt-1'],
    });
    expect(run.metadata.autoSkillInvocation).toMatchObject({
      status: 'selected',
      selectedSkillName: 'debugging',
      promptEnvelopeText: 'Governed debugging skill prompt',
      rawSecretsSerialized: false,
    });
    expect(run.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: 'planning',
        title: 'Skill auto-selected',
        metadata: expect.objectContaining({ selectedSkillName: 'debugging' }),
      }),
    ]));
  });

  it('blocks auto-invocation when the UnifiedApprovalHarness denies (no active mandate)', async () => {
    const skillBridge = { invoke: jest.fn() };
    const harness = denyingHarness('No standing grant covers namespace "skill.invoke:write-file".');
    const service = new AgentRunAutomaticSkillInvocationService({
      skillLoader: { loadAll: jest.fn(() => [skill('write-file')]) },
      skillSelector: jest.fn(async () => ({ primarySkillName: 'write-file', supportSkillName: null })),
      skillBridge,
      approvalHarness: harness,
    });
    const { run, request } = buildRun('edite esse arquivo com o write-file', 'blocked-skill');

    const snapshot = await service.apply({ run, request });

    expect(skillBridge.invoke).not.toHaveBeenCalled();
    expect(snapshot).toMatchObject({
      status: 'blocked',
      selectedSkillName: 'write-file',
      bridgeStatus: 'approval-required',
      promptEnvelopeText: null,
      receiptIds: [],
    });
    expect(snapshot.reason).toContain('UnifiedApprovalHarness');
    expect(snapshot.reason).toContain('No standing grant covers namespace');
  });

  it('marks skills blocked when the governed bridge denies a live invocation', async () => {
    const skillBridge = {
      invoke: jest.fn(async () => ({
        status: 'approval-required',
        promptEnvelope: { text: 'should not be exposed' },
        receipts: [{ id: 'skill-blocked-receipt-1' }],
      })),
    };
    const service = new AgentRunAutomaticSkillInvocationService({
      skillLoader: { loadAll: jest.fn(() => [skill('write-file')]) },
      skillSelector: jest.fn(async () => ({ primarySkillName: 'write-file', supportSkillName: null })),
      skillBridge,
      approvalHarness: approvingHarness(),
    });
    const { run, request } = buildRun('edite esse arquivo', 'bridge-blocked');

    const snapshot = await service.apply({ run, request });

    expect(skillBridge.invoke).toHaveBeenCalledWith(expect.objectContaining({ mode: 'live' }));
    expect(snapshot).toMatchObject({
      status: 'blocked',
      selectedSkillName: 'write-file',
      bridgeStatus: 'approval-required',
      promptEnvelopeText: null,
      receiptIds: ['skill-blocked-receipt-1'],
    });
  });

  it('skips when no skill matches with enough semantic affinity', async () => {
    const skillBridge = { invoke: jest.fn() };
    const service = new AgentRunAutomaticSkillInvocationService({
      skillLoader: { loadAll: jest.fn(() => [skill('debugging')]) },
      skillSelector: jest.fn(async () => ({ primarySkillName: null, supportSkillName: null })),
      skillBridge,
      approvalHarness: approvingHarness(),
    });
    const { run, request } = buildRun('conversa casual sem skill', 'no-skill');

    const snapshot = await service.apply({ run, request });

    expect(skillBridge.invoke).not.toHaveBeenCalled();
    expect(snapshot.status).toBe('skipped');
    expect(snapshot.selectedSkillName).toBeNull();
  });

  it('fires a real skill through the DEFAULT declarative selector wiring (no injected selector)', async () => {
    const skillBridge = {
      invoke: jest.fn(async () => ({
        status: 'ready',
        mode: 'live',
        promptEnvelope: { text: 'Governed live skill prompt' },
        receipts: [{ id: 'default-wiring-receipt-1' }],
      })),
    };
    const harness = approvingHarness();
    const service = new AgentRunAutomaticSkillInvocationService({
      skillLoader: { loadAll: jest.fn(() => [skill('debugging', ['bug-hunt'])]) },
      skillBridge,
      approvalHarness: harness,
    });
    const { run, request } = buildRun('por favor rode a skill debugging agora', 'default-wiring');

    const snapshot = await service.apply({ run, request });

    // Default selector picked the skill via explicit declarative mention.
    expect(snapshot.status).toBe('selected');
    expect(snapshot.selectedSkillName).toBe('debugging');
    expect(snapshot.mode).toBe('live');
    // The invocation was registered in the approval harness before firing.
    expect(harness.evaluateAutoApproval).toHaveBeenCalledTimes(1);
    expect(skillBridge.invoke).toHaveBeenCalledWith(expect.objectContaining({
      skillName: 'debugging',
      mode: 'live',
    }));
    expect(snapshot.receiptIds).toEqual(['default-wiring-receipt-1']);
  });
});
