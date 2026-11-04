import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AgentRunCanonicalContextService } from '@zavorth/domain/execution/infrastructure/agent/AgentRunCanonicalContextService.js';
import { ArchitecturalGuardianService } from '@zavorth/domain/execution/application/ArchitecturalGuardianService.js';
import { GuardianFindingStore } from '@zavorth/domain/execution/application/GuardianFindingStore.js';
import { DecisionCausalityService } from '@zavorth/domain/memory/application/DecisionCausalityService.js';
import { CausalNoticeStore } from '@zavorth/domain/memory/application/CausalNoticeStore.js';
import { KnowledgeGraphStore } from '@zavorth/domain/memory/infrastructure/graph/KnowledgeGraphStore.js';
import { GraphTraversalEngine } from '@zavorth/domain/memory/infrastructure/graph/GraphTraversalEngine.js';
import { WorkspaceInvariantChecker } from '@zavorth/domain/execution/autonomy/WorkspaceInvariantChecker.js';
import { GUARDIAN_DEFAULTS } from '../../../../../src/shared/config/guardianGate.js';
import { CAUSALITY_DEFAULTS } from '../../../../../src/shared/config/causalityGate.js';

const SECRET_CONTENT = 'const key = "sk-abcdefghijklmnopqrstuvwxyz0123456789";';

function inMemoryFs(dir: string) {
  const files = new Map<string, string>();
  return {
    existsSync: ((target: string) => files.has(target) || fs.existsSync(target)) as typeof fs.existsSync,
    readFileSync: ((target: string) => files.get(target) ?? fs.readFileSync(target, 'utf8')) as typeof fs.readFileSync,
    writeFileSync: ((target: string, data: string) => { files.set(target, data); }) as typeof fs.writeFileSync,
    mkdirSync: (() => undefined) as unknown as typeof fs.mkdirSync,
    renameSync: ((from: string, to: string) => {
      files.set(to, files.get(from) ?? '');
      files.delete(from);
    }) as typeof fs.renameSync,
    rmSync: ((target: string) => { files.delete(target); }) as typeof fs.rmSync,
  };
}

interface Circuits {
  readonly guardian: ArchitecturalGuardianService;
  readonly causality: DecisionCausalityService;
  readonly dir: string;
}

function buildCircuits(options: {
  guardianEnabled: boolean;
  causalityNotify: boolean;
}): Circuits {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-circuits-'));
  const now = () => new Date('2026-10-30T12:00:00.000Z');
  const guardianStore = new GuardianFindingStore({
    statePath: path.join(dir, 'data', 'guardian-findings.json'),
    now,
    fsImpl: inMemoryFs(dir),
  });
  const graphStore = new KnowledgeGraphStore(path.join(dir, 'graph'));
  const traversal = new GraphTraversalEngine(graphStore);
  const causality = new DecisionCausalityService({
    settings: { ...CAUSALITY_DEFAULTS, recordEnabled: true, notifyEnabled: options.causalityNotify },
    workspaceRoot: dir,
    graphStore,
    traversal,
    noticeStore: new CausalNoticeStore({
      statePath: path.join(dir, 'data', 'causal-notices.json'),
      now,
      fsImpl: inMemoryFs(dir),
    }),
    now,
  });
  const guardian = new ArchitecturalGuardianService({
    settings: {
      ...GUARDIAN_DEFAULTS,
      inspectEnabled: options.guardianEnabled,
      injectEnabled: options.guardianEnabled,
    },
    workspaceRoot: dir,
    store: guardianStore,
    invariantChecker: new WorkspaceInvariantChecker(),
    architectureScorecard: {
      buildSnapshot: () => ({ gate: { status: 'passed' }, summary: { headline: 'ok' }, hotspots: [] }),
    } as unknown as Pick<import('@zavorth/domain/observability/ArchitectureRefactorScorecardService.js').ArchitectureRefactorScorecardService, 'buildSnapshot'>,
    now,
  });
  return { guardian, causality, dir };
}

function snapshotFor(circuits: Circuits) {
  const service = new AgentRunCanonicalContextService({
    guardian: circuits.guardian,
    causality: circuits.causality,
  });
  return service.buildSnapshot({
    text: 'continue the work',
    metadata: { canonicalSessionPrompt: 'base system prompt' },
    userId: 'user-1',
    channel: 'cli',
  } as never, { traceId: 'trace-1', sessionId: 'session-1' });
}

describe('guidance circuits — end-to-end composition', () => {
  it('delivers both guardian and causal guidance in the next turn when switches are on', async () => {
    const circuits = buildCircuits({ guardianEnabled: true, causalityNotify: true });

    // 1. A run wrote a secret: the guardian records an invariant violation.
    await circuits.guardian.inspectRun({
      run: {
        id: 'run-1',
        sessionId: 'session-1',
        metadata: {
          effectBoundary: { workspaceWrites: [{ path: 'src/secret.ts', content: SECRET_CONTENT }] },
        },
      } as never,
    });

    // 2. A decision was recorded against a premise, and the premise died.
    circuits.causality.recordDecision({
      planId: 'plan-1',
      premise: 'The deployment target stays local',
      intent: 'Persist locally with sqlite',
      artifacts: ['src/storage/localStore.ts'],
      riskLevel: 'medium',
      sessionId: 'session-1',
    });
    circuits.causality.onPremiseInvalidated({
      premiseLabel: 'The deployment target stays local',
      invalidatedBy: 'the user moved the deployment to the cloud',
      reason: 'the deployment target changed',
    });

    // 3. The next turn sees both guidance blocks.
    const snapshot = snapshotFor(circuits);
    expect(snapshot.canonicalSessionPrompt).toContain('base system prompt');
    expect(snapshot.canonicalSessionPrompt).toContain('Architectural guardian pending corrections');
    expect(snapshot.canonicalSessionPrompt).toContain('src/secret.ts');
    expect(snapshot.canonicalSessionPrompt).toContain('Causal timeline');
    expect(snapshot.canonicalSessionPrompt).toContain('src/storage/localStore.ts');
    expect(snapshot.canonicalSessionPrompt).toContain('never refactor silently');

    fs.rmSync(circuits.dir, { recursive: true, force: true });
  });

  it('delivers nothing while every switch is off', async () => {
    const circuits = buildCircuits({ guardianEnabled: false, causalityNotify: false });

    await circuits.guardian.inspectRun({
      run: {
        id: 'run-1',
        sessionId: 'session-1',
        metadata: {
          effectBoundary: { workspaceWrites: [{ path: 'src/secret.ts', content: SECRET_CONTENT }] },
        },
      } as never,
    });
    circuits.causality.recordDecision({
      planId: 'plan-1',
      premise: 'The deployment target stays local',
      intent: 'Persist locally with sqlite',
      artifacts: ['src/storage/localStore.ts'],
      riskLevel: 'medium',
      sessionId: 'session-1',
    });
    circuits.causality.onPremiseInvalidated({
      premiseLabel: 'The deployment target stays local',
      invalidatedBy: 'the user moved the deployment to the cloud',
    });

    const snapshot = snapshotFor(circuits);
    expect(snapshot.canonicalSessionPrompt).toBe('base system prompt');
    fs.rmSync(circuits.dir, { recursive: true, force: true });
  });
});
