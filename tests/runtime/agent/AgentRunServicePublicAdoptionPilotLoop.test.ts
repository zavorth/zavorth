import {
  AgentRunService,
  ProductEntryRuntimeService,
  PUBLIC_ADOPTION_PILOT_LOOP_CONTRACT_VERSION,
} from '../../../src/runtime/agent/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createIdFactory() {
  let index = 0;
  return (prefix: string) => `${prefix}-agent-public-adoption-pilot-${++index}`;
}

function productEntryRuntime() {
  return new ProductEntryRuntimeService({
    now: () => new Date('2026-05-04T04:51:00.000Z'),
    firstRunProfileService: {
      buildPlan: () => (asPartial({
        nativeContract: 'ZavorthFirstRunBootstrapPlan/v1',
        generatedAt: '2026-05-04T04:51:00.000Z',
        mode: 'dry-run',
        status: 'ready',
        dryRun: true,
        nonInteractiveSafe: true,
        paths: {
          storageRoot: '<workspace>',
          runtimeDir: 'data/runtime/first-run',
          profilePath: 'data/runtime/first-run/profile.json',
          workspacePath: 'data/runtime/first-run/workspace.json',
          identityPath: 'data/runtime/first-run/identity.json',
          policyPath: 'data/runtime/first-run/policy.json',
        },
        questions: [],
        writes: [],
        summary: ['Profile pronto.'],
      })),
      buildWorkspaceIdentitySnapshot: () => (asPartial({
        nativeContract: 'ZavorthWorkspaceIdentityProfileSnapshot/v1',
        configured: true,
        profilePath: 'data/runtime/first-run/profile.json',
        userDisplayName: 'Ermys',
        agentDisplayName: 'Zavorth',
        tonePreference: 'balanced',
        workspaceRoot: '<workspace>',
        memoryMode: 'local-metadata',
        safetyPosture: 'preview-first',
        providerStatus: 'deferred',
      })),
      resolvePaths: () => (asPartial({ profilePath: 'data/runtime/first-run/profile.json' })),
    },
    personalizationService: {
      getStatus: () => ({
        pending: false,
        reasons: [],
        files: {
          identity: 'IDENTITY.md',
          soul: 'SOUL.md',
          user: 'USER.md',
          bootstrap: 'BOOTSTRAP.md',
        },
        bootstrapExists: false,
        missingUserFields: [],
        identityName: 'Zavorth',
      }),
    },
  });
}

function publicMetadata() {
  return {
    productizationContract: {
      source: 'ZavorthProductizationContractService',
      stage: 'C9',
      status: 'ready',
      control: { ready: true },
      cli: { ready: true },
      sdk: { ready: true },
      docs: { ready: true },
      website: { ready: true },
    },
    releaseStatus: {
      status: 'preview',
      channel: 'preview',
      version: 'v0.1-preview',
      rollbackAvailable: true,
    },
    websitePublic: {
      stage: '46',
      surface: 'website-public',
      generatedAt: '2026-05-04T04:51:00.000Z',
      status: 'ready',
      websiteRoot: '<website>',
      summary: { ok: true, passed: 12, warnings: 0, failed: 0 },
      requiredRoutes: [{ route: '/' }, { route: '/docs' }, { route: '/privacy' }, { route: '/security' }],
      forbiddenClaims: [],
      checks: [],
    },
    publicDocsRecipes: {
      stage: '56',
      surface: 'public-docs-recipes',
      generatedAt: '2026-05-04T04:51:00.000Z',
      status: 'ready',
      projectRoot: '<core>',
      websiteRoot: '<website>',
      artifactDir: '<artifacts>',
      summary: { ok: true, passed: 9, warnings: 0, failed: 0 },
      routes: ['/docs', '/examples'],
      recipes: [{ id: 'quickstart' }, { id: 'release' }],
      troubleshooting: [],
      noSecretsMatrix: [{ id: 'first-run', runsWithoutSecrets: true }],
      artifacts: { fixtureSmokePath: '<artifact>' },
      checks: [],
    },
    publicDemo: {
      stage: '47',
      surface: 'public-demo',
      generatedAt: '2026-05-04T04:51:00.000Z',
      status: 'ready',
      websiteRoot: '<website>',
      summary: { ok: true, passed: 9, warnings: 0, failed: 0 },
      route: '/demo',
      fixturePath: 'data/public-demo.ts',
      requiredStates: ['request', 'Approval', 'artifact', 'replay', 'summary'],
      requiredArtifacts: ['demo-build-fix-report.md'],
      screenshots: [],
      checks: [],
    },
    publicReleaseBundle: {
      stage: '51',
      surface: 'release-bundle',
      generatedAt: '2026-05-04T04:51:00.000Z',
      status: 'ready',
      websiteRoot: '<website>',
      summary: { ok: true, passed: 9, warnings: 0, failed: 0 },
      route: '/release',
      fixturePath: 'data/release-bundle.ts',
      requiredCommands: ['release:status:fast', 'doctor:fast', 'release:rollback-preview'],
      screenshots: [],
      checks: [],
    },
    feedbackTelemetry: {
      stage: '52',
      surface: 'feedback-loop',
      generatedAt: '2026-05-04T04:51:00.000Z',
      status: 'ready',
      websiteRoot: '<website>',
      summary: { ok: true, passed: 11, warnings: 0, failed: 0 },
      route: '/feedback',
      fixturePath: 'data/feedback-loop.ts',
      requiredCommands: ['feedback:preview', 'feedback:revoke', 'feedback:delete'],
      screenshots: [],
      checks: [
        {
          id: 'feedback-loop:route-contract',
          title: 'Feedback route contract',
          status: 'pass',
          reason: 'Product feedback ledger and issue/report template ready.',
          evidence: ['product-feedback-ledger.json', 'feedback-preview-redacted.json', 'issue/report template'],
        },
      ],
      nextRecommendedGate: {
        stage: 'complete',
        title: 'Product feedback loop ready',
        reason: 'opt-in preview sem envio externo',
      },
    },
    pilotLoop: {
      stage: '57',
      surface: 'pilot-loop',
      generatedAt: '2026-05-04T04:51:00.000Z',
      status: 'ready',
      projectRoot: '<core>',
      websiteRoot: '<website>',
      artifactDir: '.qa/pilot-loop',
      summary: { ok: true, passed: 16, warnings: 0, failed: 0 },
      artifacts: {
        feedbackPreviewPath: '.qa/pilot-loop/feedback-preview-redacted.json',
        pilotLedgerPath: '.qa/pilot-loop/pilot-ledger.json',
        zavorthControlPath: '.qa/pilot-loop/support-zavorthControl.json',
      },
      templates: [{ id: 'bug' }, { id: 'docs' }, { id: 'install' }, { id: 'feature' }],
      triageRules: [
        { id: 'install-high', severity: 'high' },
        { id: 'bug-medium', severity: 'medium' },
        { id: 'docs-low', severity: 'low' },
        { id: 'release-high', severity: 'high' },
        { id: 'feature-low', severity: 'low' },
      ],
      pilotLedger: [
        { id: 'pilot-local-engineering', status: 'planned', dataPolicy: 'redacted-only' },
        { id: 'pilot-release-operator', status: 'planned', dataPolicy: 'no-workspace-payload' },
        { id: 'pilot-feedback-loop', status: 'planned', dataPolicy: 'redacted-only' },
      ],
      supportPolicy: [{ id: 'privacy-first' }, { id: 'install-runtime' }, { id: 'feature-planning' }],
      zavorthControlMetrics: [
        { id: 'feedback-count-by-area', aggregateOnly: true, excludesPayload: true },
        { id: 'severity-mix', aggregateOnly: true, excludesPayload: true },
        { id: 'pilot-status', aggregateOnly: true, excludesPayload: true },
        { id: 'follow-up-aging', aggregateOnly: true, excludesPayload: true },
      ],
      checks: [
        { id: 'pilot-loop:feedback-preview', status: 'pass' },
        { id: 'pilot-loop:pilot-ledger', status: 'pass' },
        { id: 'pilot-loop:zavorthControl', status: 'pass' },
      ],
      nextRecommendedGate: {
        stage: '58',
        title: 'Integration Showcase And Partner Surface',
        reason: 'fixture e degradacao segura',
      },
    },
  };
}

// Contention budget: agent-run pipeline tests exceed the 5s Jest default
// when full-group parallel workers load the machine.
jest.setTimeout(120000);

describe('AgentRunService Public Adoption Pilot Loop Public Adoption Pilot', () => {
  it('publishes run.metadata.publicAdoptionPilotLoop after feedbackTelemetryProductLoop', async () => {
    const service = new AgentRunService({
      now: () => new Date('2026-05-04T04:51:00.000Z'),
      idFactory: createIdFactory(),
      productEntryRuntime: productEntryRuntime(),
      executor: () => ({
        status: 'completed' as const,
        summary: 'Public adoption pilot pronto.',
        replyText: 'ok',
      }),
    });

    const result = await service.run({
      userId: 'grey',
      channel: 'cli',
      sessionId: 'session-agent-public-adoption-pilot',
      text: 'go public adoption pilot',
      workspace: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
      requestedTools: ['workspace.read'],
      metadata: publicMetadata(),
    });

    const pilotLoop = asPartial(result.run.metadata.publicAdoptionPilotLoop);
    expect(result.run.metadata.feedbackTelemetryProductLoop).toBeTruthy();
    expect(pilotLoop).toEqual(expect.objectContaining({
      contractVersion: PUBLIC_ADOPTION_PILOT_LOOP_CONTRACT_VERSION,
      source: 'PublicAdoptionPilotLoopService',
      status: 'pilot-ready',
      readiness: expect.objectContaining({
        feedbackProductLoopReady: true,
        pilotLoopContractLinked: true,
        canStartControlledPilot: true,
        canCollectPublicFeedback: true,
        canPublishPilotMetrics: true,
      }),
      policy: expect.objectContaining({
        noImplicitCollection: true,
        noTelemetryEnabled: true,
        noExternalSubmission: true,
        noWorkspacePayloadStored: true,
        zavorthControlAggregatedOnly: true,
        pilotRequiresExplicitOwner: true,
      }),
    }));
  });
});
