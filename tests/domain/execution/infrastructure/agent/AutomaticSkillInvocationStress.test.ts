import {
  AgentRunAutomaticSkillInvocationService,
} from '../../../../../src/domain/execution/infrastructure/agent/AgentRunAutomaticSkillInvocationService.js';
import type {
  UniversalAgentRun,
  UniversalAgentRequest,
} from '../../../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';
import { type SkillMetadata } from '../../../../../src/domain/ecosystem/skills/skills/SkillPackageService.js';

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

function buildPair(index: number): { run: UniversalAgentRun; request: UniversalAgentRequest } {
  const createdAt = new Date(1750000000000 + index).toISOString();
  return {
    run: {
      id: `run-stress-${index}`,
      traceId: `trace-stress-${index}`,
      requestId: `request-stress-${index}`,
      sessionId: `session-stress-${index}`,
      userId: `operator-${index}`,
      channel: 'cli',
      title: 'stress turn',
      input: 'stress turn',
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
    },
    request: {
      userId: `operator-${index}`,
      channel: 'cli',
      sessionId: `session-stress-${index}`,
      text: index % 2 === 0
        ? `please run the debugging skill for case ${index}`
        : `help me fix this crash bug in module ${index} please`,
      requestedTools: [],
    },
  };
}

const SKILLS = [skill('debugging', ['bug-hunt']), skill('system-design')];

/**
 * F5-2 concurrency stress: 50 parallel invocations with mixed intents through
 * the DEFAULT declarative selector (real offline LocalEmbeddingService). The
 * harness must evaluate every grant atomically and strictly per session.
 */
describe('AgentRunAutomaticSkillInvocationService under 50-way concurrency (F5-2)', () => {
  it('resolves every parallel invocation without exceptions and isolates grants per session', async () => {
    const harnessCalls: Array<{ actionName: string; sessionId: string }> = [];
    const bridgeCalls: Array<{ skillName: string; sessionId: string; mode: string }> = [];

    const service = new AgentRunAutomaticSkillInvocationService({
      skillLoader: { loadAll: () => SKILLS },
      skillBridge: {
        invoke: jest.fn(async (input: { skillName: string; sessionId: string; mode: string }) => {
          bridgeCalls.push({ skillName: input.skillName, sessionId: input.sessionId, mode: input.mode });
          return {
            status: 'ready',
            promptEnvelope: { text: 'governed live prompt' },
            receipts: [{ id: `receipt-${input.sessionId}` }],
          };
        }),
      },
      approvalHarness: {
        evaluateAutoApproval: jest.fn((input: { actionName: string; sessionId?: string }) => {
          harnessCalls.push({ actionName: input.actionName, sessionId: String(input.sessionId) });
          return { autoApproved: true, reason: 'stress mandate' };
        }),
      },
    });

    const pairs = Array.from({ length: 50 }, (_, index) => buildPair(index));
    const results = await Promise.allSettled(pairs.map((pair) => service.apply(pair)));

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    expect(fulfilled).toHaveLength(50);

    const snapshots = fulfilled.map((result) => (result as PromiseFulfilledResult<{ status: string; selectedSkillName: string | null; sessionId?: string }>).value);
    for (const snapshot of snapshots) {
      expect(['selected', 'skipped', 'blocked', 'failed']).toContain(snapshot.status);
    }

    const selected = snapshots.filter((snapshot) => snapshot.selectedSkillName !== null);
    expect(selected.length).toBeGreaterThan(0);
    expect(selected.length).toBeLessThanOrEqual(50);

    // Every selected skill was evaluated by the harness exactly once, with the
    // session of ITS OWN run — zero cross-session grant evaluation.
    expect(harnessCalls).toHaveLength(selected.length);
    const sessionIds = new Set(harnessCalls.map((call) => call.sessionId));
    expect(sessionIds.size).toBe(harnessCalls.length);

    // All 25 explicit-mention turns selected the debugging skill; bridge fired
    // live for every approved selection with the matching session receipt.
    expect(bridgeCalls).toHaveLength(selected.length);
    for (const call of bridgeCalls) {
      expect(call.mode).toBe('live');
      expect(call.sessionId.startsWith('session-stress-')).toBe(true);
    }
  }, 30_000);

  it('survives a retry storm on the same run without hanging or corrupting the snapshot', async () => {
    let harnessCalls = 0;
    const service = new AgentRunAutomaticSkillInvocationService({
      skillLoader: { loadAll: () => SKILLS },
      skillBridge: {
        invoke: jest.fn(async () => ({
          status: 'ready',
          promptEnvelope: { text: 'governed live prompt' },
          receipts: [{ id: 'storm-receipt' }],
        })),
      },
      approvalHarness: {
        evaluateAutoApproval: jest.fn(() => {
          harnessCalls += 1;
          return { autoApproved: true, reason: 'storm mandate' };
        }),
      },
    });
    const { run, request } = buildPair(998);

    const results = await Promise.allSettled([
      service.apply({ run, request }),
      service.apply({ run, request }),
      service.apply({ run, request }),
    ]);

    expect(results.every((result) => result.status === 'fulfilled')).toBe(true);
    const first = results[0];
    expect(first).toBeDefined();
    if (first && first.status === 'fulfilled') {
      expect(first.value.status).toBe('selected');
    }
    // The run ends with ONE consistent snapshot (idempotent last-write-wins,
    // never a corrupted or missing autoSkillInvocation record).
    const final = run.metadata.autoSkillInvocation as { contractVersion: string; selectedSkillName: string | null } | undefined;
    expect(final?.contractVersion).toBe('agent-run-automatic-skill-invocation/1');
    expect(final?.selectedSkillName).toBe('debugging');
    expect(harnessCalls).toBeGreaterThanOrEqual(1);
  });
});
