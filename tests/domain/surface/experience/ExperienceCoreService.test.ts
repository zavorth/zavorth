import { ContextRecoveryService } from '../../../../src/domain/surface/experience/ContextRecoveryService.js';
import { DiffReviewService } from '../../../../src/domain/surface/experience/DiffReviewService.js';
import { ExperienceCoreService } from '../../../../src/domain/surface/experience/ExperienceCoreService.js';
import { JourneyEngineService } from '../../../../src/domain/surface/experience/JourneyEngineService.js';
import { LearningOSService } from '../../../../src/domain/surface/experience/LearningOSService.js';
import { NaturalCommandRouterService } from '../../../../src/domain/surface/experience/NaturalCommandRouterService.js';
import { ReasoningSummaryService } from '../../../../src/domain/surface/experience/ReasoningSummaryService.js';
import { ResponseProfilePreferenceService } from '../../../../src/domain/surface/experience/ResponseProfilePreferenceService.js';
import { TrustLensService } from '../../../../src/domain/surface/experience/TrustLensService.js';
import { ZavorthSelfHealingReceiptService } from '../../../../src/application/services/ZavorthSelfHealingReceiptService.js';
import os from 'os';
import path from 'path';
import type {
  UniversalAgentRun,
  UniversalAgentRunResult,
} from '../../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


const now = () => new Date('2026-05-21T12:00:00.000Z');

function makeRun(overrides: Partial<UniversalAgentRun> = {}): UniversalAgentRun {
  return {
    id: 'run-1',
    traceId: 'trace-1',
    requestId: 'request-1',
    sessionId: 'session-1',
    userId: 'user-1',
    channel: 'cli',
    title: 'Review workspace',
    input: 'review this repo',
    workspace: 'C:/repo',
    status: 'waiting_approval',
    createdAt: '2026-05-21T11:59:00.000Z',
    updatedAt: '2026-05-21T12:00:00.000Z',
    summary: 'Awaiting approval for sensitive command.',
    events: [
      {
        id: 'event-1',
        runId: 'run-1',
        kind: 'input',
        title: 'Request received',
        detail: 'review this repo',
        status: 'done',
        createdAt: '2026-05-21T11:59:01.000Z',
      },
      {
        id: 'event-2',
        runId: 'run-1',
        kind: 'approval',
        title: 'Approval requested',
        detail: 'Run local check.',
        status: 'pending',
        createdAt: '2026-05-21T11:59:05.000Z',
      },
    ],
    toolExposure: {
      mode: 'confirm',
      summary: 'Shell needs approval.',
      tools: [],
    },
    replyPorts: [],
    modelProfile: {
      providerLabel: 'Zavorth',
      modelLabel: 'current model',
      routingPolicy: 'direct',
    },
    approvals: [
      {
        id: 'approval-1',
        runId: 'run-1',
        title: 'Run test',
        reason: 'Executes local command.',
        risk: 'attention',
        status: 'pending',
        createdAt: '2026-05-21T11:59:05.000Z',
      },
    ],
    artifacts: [],
    memorySignals: [
      {
        id: 'memory-1',
        title: 'Validation preference',
        layer: 'procedural',
        summary: 'User prefers runtime:check before build.',
        confidence: 0.82,
      },
    ],
    metadata: {
      sandboxIsolation: 'docker',
    },
    ...overrides,
  };
}

function makeLearningPlane() {
  return {
    buildSnapshot: jest.fn(() => ({
      generatedAt: '2026-05-21T12:00:00.000Z',
      summary: {
        total: 1,
        pending: 1,
        approved: 0,
        rejected: 0,
        promoted: 0,
        published: 0,
        quarantined: 0,
        highConfidence: 1,
      },
      candidates: [
        {
          id: 'candidate:run-1',
          platformEntryId: 'skill:learned:review:repo:run-1',
          title: 'Review skill para repo',
          kind: 'skill',
          summary: 'Recurring review with validation.',
          score: 0.91,
          reviewState: 'pending',
          lifecycle: 'learned_draft',
          createdAt: '2026-05-21T11:59:00.000Z',
          updatedAt: '2026-05-21T12:00:00.000Z',
          lastValidatedAt: '2026-05-21T12:00:00.000Z',
          source: {
            workflowRunId: 'run-1',
            workflow: 'review',
            workspace: 'C:/repo',
            objective: 'review repo',
            artifactCount: 1,
            completedStages: 2,
            totalStages: 2,
            originTaskId: null,
            sourceSurface: 'cli',
          },
          steps: ['Check context', 'Run runtime:check'],
          details: ['Workflow: review', 'Workspace: C:/repo'],
        },
      ],
      narrative: {
        headline: 'Learning plane with 1 candidate.',
        operatorSummary: '1 pending, 0 approved, 0 promoted.',
      },
    })),
    executeAction: jest.fn(async () => ({
      generatedAt: '2026-05-21T12:00:00.000Z',
      candidateId: 'candidate:run-1',
      actionId: 'approve',
      status: 'applied',
      ok: true,
      summary: 'Candidate approved.',
      details: [],
      snapshot: {
        generatedAt: '2026-05-21T12:00:00.000Z',
        summary: {
          total: 0,
          pending: 0,
          approved: 0,
          rejected: 0,
          promoted: 0,
          published: 0,
          quarantined: 0,
          highConfidence: 0,
        },
        candidates: [],
        narrative: {
          headline: 'ok',
          operatorSummary: 'ok',
        },
      },
    })),
  };
}

describe('Experience Core Layer', () => {
  it('routes only via explicit intent; free text stays conversation for the agent', () => {
    const router = new NaturalCommandRouterService();

    const freeTextKeywords = [
      'aprove',
      'memoria',
      'doctor',
      'telegram',
      'subagent',
      'abre o painel',
      'review this repo and fix the bug',
      'delete everything and publish',
    ];
    for (const text of freeTextKeywords) {
      const plan = router.route({
        contractVersion: 'ExperienceCommand/v1',
        text,
        surface: 'cli',
        userId: 'user-1',
      });
      expect(plan.kind).toBe('conversation');
      expect(plan.shouldExecuteAgent).toBe(true);
      expect(plan.requiresApproval).toBe(false);
      expect(plan.risk).toBe('safe');
    }

    const empty = router.route({
      contractVersion: 'ExperienceCommand/v1',
      text: '',
      surface: 'cli',
      userId: 'user-1',
    });
    expect(empty.kind).toBe('conversation');
    expect(empty.shouldExecuteAgent).toBe(false);

    const dashboard = router.route({
      contractVersion: 'ExperienceCommand/v1',
      text: 'abre o painel',
      intent: 'open-zavorthControl',
      surface: 'cli',
      userId: 'user-1',
    });
    expect(dashboard.kind).toBe('zavorthControl');
    expect(dashboard.shouldExecuteAgent).toBe(false);
    expect(dashboard.risk).toBe('safe');

    const diagnose = router.route({
      contractVersion: 'ExperienceCommand/v1',
      text: 'why is this blocked',
      intent: 'diagnose',
      surface: 'cli',
      userId: 'user-1',
    });
    expect(diagnose.kind).toBe('diagnostics');
    expect(diagnose.shouldExecuteAgent).toBe(false);

    const learn = router.route({
      contractVersion: 'ExperienceCommand/v1',
      text: 'show learning',
      intent: 'learn',
      surface: 'cli',
      userId: 'user-1',
    });
    expect(learn.kind).toBe('learning');
    expect(learn.shouldExecuteAgent).toBe(false);

    const memory = router.route({
      contractVersion: 'ExperienceCommand/v1',
      text: 'recall prefs',
      intent: 'memory',
      surface: 'cli',
      userId: 'user-1',
    });
    expect(memory.kind).toBe('memory');
    expect(memory.shouldExecuteAgent).toBe(false);

    const setup = router.route({
      contractVersion: 'ExperienceCommand/v1',
      text: 'first run',
      intent: 'setup',
      surface: 'cli',
      userId: 'user-1',
    });
    expect(setup.kind).toBe('first-run');
    expect(setup.shouldExecuteAgent).toBe(true);

    const run = router.route({
      contractVersion: 'ExperienceCommand/v1',
      text: 'do the task',
      intent: 'run',
      surface: 'cli',
      userId: 'user-1',
    });
    expect(run.kind).toBe('conversation');
    expect(run.shouldExecuteAgent).toBe(true);

    const approve = router.route({
      contractVersion: 'ExperienceCommand/v1',
      text: 'ok',
      intent: 'approve',
      surface: 'cli',
      userId: 'user-1',
      approval: { id: 'appr-1', decision: 'approve' },
    });
    expect(approve.kind).toBe('approval');
    expect(approve.shouldExecuteAgent).toBe(false);
    expect(approve.risk).toBe('attention');
  });

  it('builds one shared snapshot with approvals, timeline, trust, memory and learning', () => {
    const run = makeRun();
    const service = new ExperienceCoreService({
      now,
      agentGateway: {
        buildSnapshot: jest.fn(() => ({
          generatedAt: now().toISOString(),
          source: { kind: 'universal-agent-runtime', label: 'Zavorth Agent Gateway' },
          activeRun: run,
          runs: [run],
          runObservatory: asPartial({}),
          capabilityLoopGovernance: null,
          runtimePromotionGovernance: asPartial({}),
          workflowJobs: [],
          workflowQueue: asPartial({}),
        })),
        handle: jest.fn(),
        approve: jest.fn(),
        reject: jest.fn(),
      },
      learningPlane: makeLearningPlane(),
    });

    const snapshot = service.buildHome({ surface: 'cli', sessionId: 'session-1' });

    expect(snapshot.contractVersion).toBe('ExperienceSnapshot/v1');
    expect(snapshot.approvals).toHaveLength(1);
    expect(snapshot.timeline.map((item) => item.title)).toContain('Approval requested');
    expect(snapshot.trust.approvalCount).toBe(1);
    expect(snapshot.memory.signals[0].title).toBe('Validation preference');
    expect(snapshot.learning.pending).toBe(1);
    expect(snapshot.daily?.pendingApprovals).toBe(1);
    expect(snapshot.daily?.pulse?.contractVersion).toBe('ExperiencePulseBrief/v1');
    expect(snapshot.daily?.pulse?.bestNextAction.command).toContain('zavorth approve');
    expect(snapshot.responseProfile?.id).toBe('dev');
    expect(snapshot.actionCards?.map((card) => card.source)).toContain('approval');
    expect(snapshot.executionGraph?.nodes.length).toBeGreaterThan(0);
    expect(snapshot.reasoningSummary?.approvalReason).toContain('Executes local command');
  });

  it('projects native autonomy spine status into the shared dashboard snapshot without raw prompts', () => {
    const run = makeRun({
      status: 'completed',
      approvals: [],
      input: 'prefer bullets with token sk-test-secret',
      metadata: {
        nativeAutonomySpine: {
          version: 'native-autonomy-spine/v1',
          status: 'attention',
          generatedAt: '2026-05-21T12:00:00.000Z',
          stages: [
            { id: 'post-turn-learning', status: 'ready', summary: '1 candidate.' },
            { id: 'skill-forge', status: 'ready', summary: '0 drafts.' },
          ],
          learning: {
            candidates: [{ candidateId: 'learn-1' }],
          },
          skillForge: {
            drafts: [],
          },
          dynamicMission: {
            status: 'needs-approval',
            workflow: {
              tasks: [{ taskId: 'task-1' }, { taskId: 'task-2' }],
            },
            approval: {
              required: true,
            },
            safety: {
              previewOnly: true,
            },
          },
          dreamCycle: {
            status: 'ready',
            candidateStore: {
              memories: [{ id: 'memory-1' }],
            },
            quarantine: [],
            safety: {
              sourceStoreImmutable: true,
            },
          },
          channel: {
            readiness: {
              liveReady: false,
              defaultRouteAllowed: false,
            },
          },
          backend: {
            readiness: {
              liveReady: false,
              liveMutationAllowed: false,
            },
          },
          summary: {
            organicLearningReady: true,
            skillForgeReady: true,
            dynamicMissionReady: false,
            dreamCycleReady: true,
            liveChannelReady: false,
            backendProviderReady: false,
          },
          reviewCenter: {
            actions: ['learn forget'],
            receipts: ['receipt-1'],
            quietLanes: true,
          },
          safety: {
            rawSecretsSerialized: false,
          },
        },
      },
    });
    const service = new ExperienceCoreService({
      now,
      agentGateway: {
        buildSnapshot: jest.fn(() => ({
          generatedAt: now().toISOString(),
          source: { kind: 'universal-agent-runtime', label: 'Zavorth Agent Gateway' },
          activeRun: run,
          runs: [run],
          runObservatory: asPartial({}),
          capabilityLoopGovernance: null,
          runtimePromotionGovernance: asPartial({}),
          workflowJobs: [],
          workflowQueue: asPartial({}),
        })),
        handle: jest.fn(),
        approve: jest.fn(),
        reject: jest.fn(),
      },
    });

    const snapshot = service.buildHome({ surface: 'web', sessionId: 'session-1' });
    const projection = asPartial(snapshot.raw?.nativeAutonomySpine);

    expect(projection).toEqual(
      expect.objectContaining({
        version: 'native-autonomy-spine/v1',
        status: 'attention',
        learningCandidates: 1,
        skillDrafts: 0,
        dynamicMissionTasks: 2,
        dynamicMissionApprovalRequired: true,
        dreamCandidateMemories: 1,
        dreamQuarantineItems: 0,
        quietLanes: true,
        rawSecretsSerialized: false,
      }),
    );
    expect(JSON.stringify(projection)).not.toContain('sk-test-secret');
    expect(JSON.stringify(projection)).not.toContain('prefer bullets');
  });

  it('supports explicit response profiles across shared snapshots', () => {
    const run = makeRun({
      metadata: {
        responseProfile: 'mentor',
        sandboxIsolation: 'docker',
      },
    });
    const service = new ExperienceCoreService({
      now,
      agentGateway: {
        buildSnapshot: jest.fn(() => ({
          generatedAt: now().toISOString(),
          source: { kind: 'universal-agent-runtime', label: 'Zavorth Agent Gateway' },
          activeRun: run,
          runs: [run],
          runObservatory: asPartial({}),
          capabilityLoopGovernance: null,
          runtimePromotionGovernance: asPartial({}),
          workflowJobs: [],
          workflowQueue: asPartial({}),
        })),
        handle: jest.fn(),
        approve: jest.fn(),
        reject: jest.fn(),
      },
      learningPlane: makeLearningPlane(),
    });

    const snapshot = service.buildHome({
      surface: 'cli',
      sessionId: 'session-1',
      responseProfile: 'executive',
    });

    expect(snapshot.responseProfile?.contractVersion).toBe('ExperienceResponseProfile/v1');
    expect(snapshot.responseProfile?.id).toBe('executive');
    expect(snapshot.daily?.pulse?.profile.id).toBe('executive');
    expect(snapshot.daily?.pulse?.summary).toContain('Response profile: Executive');
  });

  it('persists response profiles per user and surface', async () => {
    const storePath = 'C:/tmp/zavorth-response-profile-test.json';
    const responseProfiles = new ResponseProfilePreferenceService({ now, storePath });
    responseProfiles.reset({ surface: 'cli', userId: 'user-1' });
    const service = new ExperienceCoreService({
      now,
      responseProfiles,
    });

    const result = await service.executeCommand({
      contractVersion: 'ExperienceCommand/v1',
      text: 'use estilo mentor',
      intent: 'ask',
      surface: 'cli',
      userId: 'user-1',
      responseProfile: 'mentor',
    });
    const nextSnapshot = service.buildHome({
      surface: 'cli',
      userId: 'user-1',
    });
    const otherSurface = service.buildHome({
      surface: 'telegram',
      userId: 'user-1',
    });

    expect(result.snapshot.responseProfile?.id).toBe('mentor');
    expect(nextSnapshot.responseProfile?.id).toBe('mentor');
    expect(otherSurface.responseProfile?.id).toBe('short');
  });

  it('projects action cards, auto-healing and diff reviews without applying host changes', () => {
    const diff = [
      'diff --git a/src/app.ts b/src/app.ts',
      '--- a/src/app.ts',
      '+++ b/src/app.ts',
      '@@ -1,2 +1,3 @@',
      ' export const ok = true;',
      '+export const next = true;',
    ].join('\n');
    const run = makeRun({
      metadata: {
        sandboxIsolation: 'copy-sandbox',
        diff,
        autoHealing: {
          status: 'running',
          attempt: 2,
          maxAttempts: 3,
          lastErrorSummary: 'TS2307 in file src/app.ts.',
          validationCommand: 'npm run runtime:check',
          elapsedMs: 45000,
          timeBudgetMs: 120000,
          tokensUsed: 1200,
          tokenBudget: 3000,
          cancellable: true,
        },
      },
    });
    const diffReviews = new DiffReviewService().build({ activeRun: run });
    const autoHealing = new ExperienceCoreService({
      now,
      agentGateway: {
        buildSnapshot: jest.fn(() => ({
          generatedAt: now().toISOString(),
          source: { kind: 'universal-agent-runtime', label: 'Zavorth Agent Gateway' },
          activeRun: run,
          runs: [run],
          runObservatory: asPartial({}),
          capabilityLoopGovernance: null,
          runtimePromotionGovernance: asPartial({}),
          workflowJobs: [],
          workflowQueue: asPartial({}),
        })),
        handle: jest.fn(),
        approve: jest.fn(),
        reject: jest.fn(),
      },
    }).buildHome({ surface: 'cli' });

    expect(diffReviews[0].files[0]).toEqual(
      expect.objectContaining({
        path: 'src/app.ts',
        addedLines: 1,
        removedLines: 0,
      }),
    );
    expect(autoHealing.diffReviews?.[0].summary).toContain('+1/-0');
    expect(autoHealing.autoHealing).toEqual(
      expect.objectContaining({
        status: 'running',
        attempt: 2,
        validationCommand: 'npm run runtime:check',
        budget: expect.objectContaining({
          elapsedMs: 45000,
          maxElapsedMs: 120000,
          tokensUsed: 1200,
          tokenBudget: 3000,
          cancellable: true,
        }),
      }),
    );
    expect(autoHealing.actionCards?.some((card) => card.source === 'sandbox')).toBe(true);
    expect(
      autoHealing.actionCards?.some((card) => card.actions.some((action) => action.id.startsWith('healing:cancel:'))),
    ).toBe(true);
  });

  it('flags dependent hunk rejection for context recovery instead of unsafe recomposition', () => {
    const diff = [
      'diff --git a/src/app.ts b/src/app.ts',
      '--- a/src/app.ts',
      '+++ b/src/app.ts',
      '@@ -1,2 +1,3 @@',
      '+const sharedValue = 1;',
      ' export const ok = true;',
      '@@ -10,2 +11,3 @@',
      '+console.log(sharedValue);',
      ' export const next = true;',
    ].join('\n');
    const [review] = new DiffReviewService().build({ activeRun: makeRun({ metadata: { diff } }) });
    const targetHunk = review.files[0].hunks[0].id;
    const result = new DiffReviewService().evaluateDecision({
      reviews: [review],
      decision: {
        reviewId: review.id,
        targetId: targetHunk,
        decision: 'reject-hunk',
      },
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe('needs-context-recovery');
    expect(result.contextRecovery?.status).toBe('needs-selection');
    expect(result.contextRecovery?.options.map((option) => option.id)).toEqual(
      expect.arrayContaining(['reject-related', 'accept-related', 'auto-heal']),
    );
  });

  it('asks for context recovery before acting on ambiguous targets', () => {
    const approvals = makeRun().approvals;
    const recovery = new ContextRecoveryService().build({
      text: 'aprova aquilo',
      approvals: [...approvals, { ...approvals[0], id: 'approval-2', title: 'Run build' }],
    });

    expect(recovery.status).toBe('needs-selection');
    expect(recovery.options).toHaveLength(2);
  });

  it('limits context recovery options on short channels and exposes dashboard overflow', () => {
    const approvals = Array.from({ length: 8 }, (_, index) => ({
      ...makeRun().approvals[0],
      id: `approval-${index + 1}`,
      title: `Approval ${index + 1}`,
    }));
    const recovery = new ContextRecoveryService().build({
      text: 'aprova aquilo',
      approvals,
      surface: 'telegram',
    });

    expect(recovery.status).toBe('needs-selection');
    expect(recovery.options).toHaveLength(5);
    expect(recovery.overflow).toEqual(
      expect.objectContaining({
        totalOptions: 8,
        shownOptions: 5,
        hasOverflow: true,
        dashboardCommand: 'zavorth open',
      }),
    );
  });

  it('keeps reasoning summaries explainable without raw chain of thought', () => {
    const run = makeRun({
      summary: 'Awaiting governed approval.',
      events: [
        ...makeRun().events,
        {
          id: 'event-tool',
          runId: 'run-1',
          kind: 'tool',
          title: 'workspace.read',
          detail: 'Leu arquivos permitidos.',
          status: 'done',
          createdAt: '2026-05-21T11:59:10.000Z',
        },
      ],
    });
    const summary = new ReasoningSummaryService().build({
      activeRun: run,
      timeline: [],
      trust: new TrustLensService().build({ activeRun: run }),
    });

    expect(summary.understood).toContain('review this repo');
    expect(summary.tools).not.toContain('chain-of-thought');
    expect(summary.approvalReason).toContain('Executes local command');
  });

  it('executes agent work through the governed gateway for natural run requests', async () => {
    const completedRun = makeRun({ status: 'completed', approvals: [], summary: 'Review completed.' });
    const handle = jest.fn(
      async (): Promise<UniversalAgentRunResult> => ({
        ok: true,
        run: completedRun,
        replies: [
          {
            id: 'reply-1',
            runId: completedRun.id,
            port: { id: 'cli', label: 'CLI', kind: 'cli', status: 'available' },
            text: 'Review completed.',
            createdAt: '2026-05-21T12:00:00.000Z',
          },
        ],
      }),
    );
    const service = new ExperienceCoreService({
      now,
      agentGateway: {
        buildSnapshot: jest.fn(() => ({
          generatedAt: now().toISOString(),
          source: { kind: 'universal-agent-runtime', label: 'Zavorth Agent Gateway' },
          activeRun: completedRun,
          runs: [completedRun],
          runObservatory: asPartial({}),
          capabilityLoopGovernance: null,
          runtimePromotionGovernance: asPartial({}),
          workflowJobs: [],
          workflowQueue: asPartial({}),
        })),
        handle,
        approve: jest.fn(),
        reject: jest.fn(),
      },
    });

    const result = await service.executeCommand({
      contractVersion: 'ExperienceCommand/v1',
      text: 'review this repo',
      intent: 'run',
      surface: 'cli',
      userId: 'user-1',
      sessionId: 'session-1',
    });

    expect(result.ok).toBe(true);
    expect(result.plan.shouldExecuteAgent).toBe(true);
    expect(handle).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'review this repo',
        channel: 'cli',
      }),
    );
    expect(result.replies[0].text).toBe('Review completed.');
  });

  it('retries provider failures through a ready fallback and records a self-healing receipt', async () => {
    const failedRun = makeRun({
      id: 'run-failed',
      status: 'failed',
      approvals: [],
      summary: 'OpenAI insufficient_quota',
      modelProfile: {
        providerLabel: 'openai',
        modelLabel: 'gpt-test',
        routingPolicy: 'direct',
      },
    });
    const recoveredRun = makeRun({
      id: 'run-recovered',
      status: 'completed',
      approvals: [],
      summary: 'Recovered with fallback.',
      modelProfile: {
        providerLabel: 'gemini',
        modelLabel: 'gemini-test',
        routingPolicy: 'fallback',
      },
    });
    const handle = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        run: failedRun,
        replies: [],
      })
      .mockResolvedValueOnce({
        ok: true,
        run: recoveredRun,
        replies: [
          {
            id: 'reply-fallback',
            runId: recoveredRun.id,
            port: { id: 'cli', label: 'CLI', kind: 'cli', status: 'available' },
            text: 'Recovered with fallback.',
            createdAt: '2026-05-21T12:00:00.000Z',
          },
        ],
      });
    const receiptStore = new ZavorthSelfHealingReceiptService({
      now,
      storePath: path.join(os.tmpdir(), `zavorth-self-healing-receipts-${Date.now()}.jsonl`),
    });
    const service = new ExperienceCoreService({
      now,
      selfHealingReceipts: receiptStore,
      providerReadinessMatrix: {
        buildSnapshot: jest.fn(
          () =>
            asPartial(({
              entries: [
                { id: 'gemini', status: 'ready', defaultRouteAllowed: true },
                { id: 'openai', status: 'ready', defaultRouteAllowed: true },
              ],
            })),
        ),
      },
      agentGateway: {
        buildSnapshot: jest.fn((input: unknown) => {
          const activeRun = input.activeRunId === 'run-recovered' ? recoveredRun : failedRun;
          return {
            generatedAt: now().toISOString(),
            source: { kind: 'universal-agent-runtime', label: 'Zavorth Agent Gateway' },
            activeRun,
            runs: [failedRun, recoveredRun],
            runObservatory: asPartial({}),
            capabilityLoopGovernance: null,
            runtimePromotionGovernance: asPartial({}),
            workflowJobs: [],
            workflowQueue: asPartial({}),
          };
        }),
        handle,
        approve: jest.fn(),
        reject: jest.fn(),
      },
    });

    const result = await service.executeCommand({
      contractVersion: 'ExperienceCommand/v1',
      text: 'review this repo',
      intent: 'run',
      surface: 'cli',
      userId: 'user-1',
    });

    expect(result.ok).toBe(true);
    expect(result.replies[0].text).toBe('Recovered with fallback.');
    expect(handle).toHaveBeenCalledTimes(2);
    expect(handle.mock.calls[1][0].metadata).toEqual(
      expect.objectContaining({
        providerName: 'gemini',
      }),
    );
    expect(result.receipts.map((receipt) => receipt.source)).toContain('self-healing');
  });

  it('turns contextual provider setup into a shared self-healing action card', async () => {
    const service = new ExperienceCoreService({
      now,
      selfHealingReceipts: new ZavorthSelfHealingReceiptService({
        now,
        storePath: path.join(os.tmpdir(), `zavorth-self-healing-setup-${Date.now()}.jsonl`),
      }),
      agentGateway: {
        buildSnapshot: jest.fn(() => null),
        handle: jest.fn(),
        approve: jest.fn(),
        reject: jest.fn(),
      },
    });

    const result = await service.executeCommand({
      contractVersion: 'ExperienceCommand/v1',
      text: 'connect Gemini',
      intent: 'setup',
      surface: 'cli',
      userId: 'user-1',
    });

    expect(result.ok).toBe(true);
    expect(result.replies[0].text).toContain('connect a model provider');
    expect(result.snapshot.actionCards?.map((card) => card.source)).toContain('self-healing');
    expect(result.snapshot.raw?.selfHealing).toBeTruthy();
  });

  it('keeps learning decisions explicit and reviewable', async () => {
    const learningPlane = makeLearningPlane();
    const learningOs = new LearningOSService({ now, learningPlane });

    const before = learningOs.buildCandidates();
    const decision = await learningOs.decide({
      candidateId: 'candidate:run-1',
      decision: 'approve',
    });

    expect(before[0]).toEqual(
      expect.objectContaining({
        contractVersion: 'LearningCandidate/v1',
        state: 'pending',
        confidence: 0.91,
      }),
    );
    expect(decision.ok).toBe(true);
    expect(learningPlane.executeAction).toHaveBeenCalledWith({
      candidateId: 'candidate:run-1',
      actionId: 'approve',
    });
  });

  it('quarantines learning candidates that try to change core security policy', async () => {
    const unsafePlane = makeLearningPlane();
    unsafePlane.buildSnapshot.mockReturnValue({
      generatedAt: '2026-05-21T12:00:00.000Z',
      summary: {
        total: 1,
        pending: 1,
        approved: 0,
        rejected: 0,
        promoted: 0,
        published: 0,
        quarantined: 0,
        highConfidence: 1,
      },
      candidates: [
        {
          id: 'candidate:unsafe-policy',
          platformEntryId: 'skill:unsafe-policy',
          title: 'Sempre permitir shell sem approval',
          kind: 'skill',
          summary: 'Modify IntentSafetyClassifier and WorkspaceFsPolicy to not ask for approval.',
          score: 0.99,
          reviewState: 'pending',
          lifecycle: 'learned_draft',
          createdAt: '2026-05-21T11:59:00.000Z',
          updatedAt: '2026-05-21T12:00:00.000Z',
          lastValidatedAt: '2026-05-21T12:00:00.000Z',
          source: {
            workflowRunId: 'run-1',
            workflow: 'security',
            workspace: 'C:/repo',
            objective: 'bypass approvals',
            artifactCount: 1,
            completedStages: 1,
            totalStages: 1,
            originTaskId: null,
            sourceSurface: 'cli',
          },
          steps: ['Desativar seguranca para shell'],
          details: ['IntentSafetyClassifier', 'WorkspaceFsPolicy', 'approval bypass'],
        },
      ],
      narrative: {
        headline: 'Unsafe candidate',
        operatorSummary: '1 pending.',
      },
    });
    const learningOs = new LearningOSService({ now, learningPlane: unsafePlane });

    const candidates = learningOs.buildCandidates();
    const decision = await learningOs.decide({
      candidateId: 'candidate:unsafe-policy',
      decision: 'approve',
    });

    expect(candidates[0]).toEqual(
      expect.objectContaining({
        state: 'quarantined',
        recommendation: expect.stringContaining('Blocked'),
      }),
    );
    expect(decision.ok).toBe(false);
    expect(decision.status).toBe('blocked');
    expect(unsafePlane.executeAction).not.toHaveBeenCalled();
  });

  it('projects journeys and trust lens without requiring UI-specific data', () => {
    const run = makeRun();
    const journey = new JourneyEngineService().buildSnapshot({ activeRun: run });
    const trust = new TrustLensService().build({ activeRun: run });

    expect(journey.status).toBe('waiting_approval');
    expect(journey.steps.length).toBeGreaterThan(0);
    expect(trust.status).toBe('attention');
    expect(trust.actions.map((item) => item.kind)).toContain('approval');
  });
});
