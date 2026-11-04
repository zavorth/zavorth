import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DecisionCausalityService,
  type DecisionRecordInput,
} from '@zavorth/domain/memory/application/DecisionCausalityService.js';
import { KnowledgeGraphStore } from '@zavorth/domain/memory/infrastructure/graph/KnowledgeGraphStore.js';
import { GraphTraversalEngine } from '@zavorth/domain/memory/infrastructure/graph/GraphTraversalEngine.js';
import {
  CAUSALITY_DEFAULTS,
  causalityIsInert,
  loadCausalitySettings,
} from '../../../../src/shared/config/causalityGate.js';
import { AgentRunCanonicalContextService } from '@zavorth/domain/execution/infrastructure/agent/AgentRunCanonicalContextService.js';

interface Harness {
  readonly service: DecisionCausalityService;
  readonly store: KnowledgeGraphStore;
  readonly traversal: GraphTraversalEngine;
  readonly dir: string;
}

function harness(options: {
  settings?: Partial<typeof CAUSALITY_DEFAULTS>;
  now?: () => Date;
} = {}): Harness {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-causality-'));
  const storage = path.join(dir, 'graph');
  const store = new KnowledgeGraphStore(storage);
  const traversal = new GraphTraversalEngine(store);
  const service = new DecisionCausalityService({
    settings: { ...CAUSALITY_DEFAULTS, ...options.settings },
    workspaceRoot: dir,
    graphStore: store,
    traversal,
    noticeStore: undefined,
    now: options.now,
  } as unknown as ConstructorParameters<typeof DecisionCausalityService>[0]);
  return { service, store, traversal, dir };
}

function recordInput(overrides: Partial<DecisionRecordInput> = {}): DecisionRecordInput {
  return {
    planId: 'plan-1',
    premise: 'The deployment target stays local',
    intent: 'Implement sqlite persistence',
    artifacts: ['src/storage/localStore.ts'],
    riskLevel: 'medium',
    sessionId: 'session-1',
    ...overrides,
  };
}

describe('DecisionCausalityService — recording', () => {
  it('records premise, decision and artifacts for a medium-risk decision', () => {
    const h = harness();
    const result = h.service.recordDecision(recordInput());
    expect(result.recorded).toBe(true);

    const premise = h.store.getNode('premise:the-deployment-target-stays-local');
    expect(premise?.category).toBe('premise');
    const decision = h.store.getNode('decision:plan:plan-1');
    expect(decision?.category).toBe('decision');
    expect(decision?.properties.artifacts).toContain('src/storage/localStore.ts');
    const edges = h.store.getAllEdges().filter((edge) => edge.relation === 'derived_from');
    expect(edges).toHaveLength(1);
    expect(edges[0].targetId).toBe('premise:the-deployment-target-stays-local');
  });

  it('skips recording below the risk floor and without artifacts', () => {
    const h = harness();
    expect(h.service.recordDecision(recordInput({ riskLevel: 'low' })).recorded).toBe(false);
    expect(h.service.recordDecision(recordInput({ artifacts: [] })).recorded).toBe(false);
  });

  it('refuses to record when recording is disabled', () => {
    const h = harness({ settings: { recordEnabled: false } });
    expect(h.service.recordDecision(recordInput()).recorded).toBe(false);
  });
});

describe('DecisionCausalityService — cascade', () => {
  it('queues a notice naming the decisions and artifacts that depended on the premise', () => {
    const h = harness({ settings: { notifyEnabled: true } });
    h.service.recordDecision(recordInput());
    h.service.recordDecision(recordInput({
      planId: 'plan-2',
      intent: 'Implement local backups',
      artifacts: ['src/storage/backup.ts'],
    }));

    const impact = h.service.onPremiseInvalidated({
      premiseLabel: 'The deployment target stays local',
      invalidatedBy: 'the user moved the deployment to the cloud',
      reason: 'the user changed the deployment target',
    });
    expect(impact.noticeQueued).toBe(true);
    expect(impact.impactedDecisions).toHaveLength(2);
    expect(impact.artifacts).toContain('src/storage/backup.ts');

    const notice = h.service.describePendingNotices('session-1');
    expect(notice).toContain('Causal timeline');
    expect(notice).toContain('the user moved the deployment to the cloud');
    expect(notice).toContain('src/storage/localStore.ts');
  });

  it('stays silent while notifications are disabled', () => {
    const h = harness();
    h.service.recordDecision(recordInput());
    const impact = h.service.onPremiseInvalidated({
      premiseLabel: 'The deployment target stays local',
      invalidatedBy: 'the user moved the deployment to the cloud',
    });
    expect(impact.noticeQueued).toBe(false);
    expect(h.service.describePendingNotices('session-1')).toBeNull();
  });

  it('stays silent when no recorded decision depended on the premise', () => {
    const h = harness({ settings: { notifyEnabled: true } });
    const impact = h.service.onPremiseInvalidated({
      premiseLabel: 'A premise nobody ever recorded',
      invalidatedBy: 'a conversation',
    });
    expect(impact.noticeQueued).toBe(false);
    expect(h.service.describePendingNotices('session-1')).toBeNull();
  });

  it('de-duplicates repeated invalidations of the same premise', () => {
    const h = harness({ settings: { notifyEnabled: true } });
    h.service.recordDecision(recordInput());
    h.service.onPremiseInvalidated({ premiseLabel: 'The deployment target stays local', invalidatedBy: 'chat 1' });
    h.service.onPremiseInvalidated({ premiseLabel: 'The deployment target stays local', invalidatedBy: 'chat 2' });
    const notice = h.service.describePendingNotices('session-1');
    expect(notice).toContain('Causal timeline');
    expect(notice?.match(/1\. Premise/g)).toHaveLength(1);
  });
});

describe('causality config gate', () => {
  it('ships recording on and notices off', () => {
    const settings = loadCausalitySettings();
    expect(settings.recordEnabled).toBe(true);
    expect(settings.notifyEnabled).toBe(false);
    expect(causalityIsInert(settings)).toBe(false);
  });

  it('reads an explicit notice opt-in from zavorth.yml', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-causality-cfg-'));
    fs.writeFileSync(
      path.join(dir, 'zavorth.yml'),
      ['causality:', '  notifyEnabled: true', '  minRiskLevel: high'].join('\n'),
      'utf8',
    );
    const settings = loadCausalitySettings(dir);
    expect(settings.notifyEnabled).toBe(true);
    expect(settings.minRiskLevel).toBe('high');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('AgentRunCanonicalContextService — causality injection', () => {
  it('appends queued causality notices to the canonical session prompt', () => {
    const service = new AgentRunCanonicalContextService({
      causality: { describePendingNotices: () => 'Causal timeline: premise X invalidated; artifacts: A.ts' },
    });
    const snapshot = service.buildSnapshot({
      text: 'ola',
      metadata: { canonicalSessionPrompt: 'base prompt' },
      userId: 'u',
      channel: 'cli',
    } as never, { traceId: 't', sessionId: 'session-1' });
    expect(snapshot.canonicalSessionPrompt).toContain('base prompt');
    expect(snapshot.canonicalSessionPrompt).toContain('Causal timeline');
  });

  it('leaves the prompt untouched while notices are silent', () => {
    const service = new AgentRunCanonicalContextService({
      causality: { describePendingNotices: () => null },
    });
    const snapshot = service.buildSnapshot({
      text: 'ola',
      metadata: { canonicalSessionPrompt: 'base prompt' },
      userId: 'u',
      channel: 'cli',
    } as never, { traceId: 't', sessionId: 'session-1' });
    expect(snapshot.canonicalSessionPrompt).toBe('base prompt');
  });
});
