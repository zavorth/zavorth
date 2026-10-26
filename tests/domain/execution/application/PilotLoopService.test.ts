import {
  PilotLoopService,
  type PilotLoopServiceOptions,
} from '../../../../src/domain/execution/application/PilotLoopService.js';
import {
  PILOT_ZAVORTH_CONTROL_METRICS,
  PILOT_LEDGER_ENTRIES,
  PILOT_LOOP_REQUIRED_CORE_SCRIPTS,
  PILOT_SUPPORT_POLICY,
  PILOT_TRIAGE_RULES,
} from '../../../../src/contracts/core/PilotLoopContract';

describe('PilotLoopService', () => {
  it('builds an ok Credential vault7 snapshot from pilot loop artifacts', () => {
    const service = serviceFromFixture({}, { requireArtifacts: true });

    const snapshot = service.buildSnapshot();

    expect(snapshot.gate).toBe('pilot-loop');
    expect(snapshot.surface).toBe('pilot-loop');
    expect(snapshot.summary.ok).toBe(true);
    expect(snapshot.status).toBe('ready');
    expect(snapshot.nextRecommendedGate).toEqual(expect.objectContaining({
      gate: 'integration-showcase',
      title: 'Integration Showcase And Partner Surface',
    }));
  });

  it('warns about missing artifacts when not required yet', () => {
    const service = serviceFromFixture({
      'artifact:feedback-preview-redacted.json': undefined,
      'artifact:pilot-ledger.json': undefined,
      'artifact:support-zavorthControl.json': undefined,
    });

    const snapshot = service.buildSnapshot();

    expect(snapshot.summary.ok).toBe(true);
    expect(snapshot.status).toBe('attention');
    expect(snapshot.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'pilot-loop:feedback-preview',
        status: 'warn',
      }),
    ]));
  });

  it('fails when qa:pilot-loop is missing from package scripts', () => {
    const scripts = coreScriptsFixture();
    delete scripts['qa:pilot-loop'];
    const service = serviceFromFixture({
      'core:package.json': JSON.stringify({ scripts }),
    }, { requireArtifacts: true });

    const snapshot = service.buildSnapshot();

    expect(snapshot.summary.ok).toBe(false);
    expect(snapshot.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'pilot-loop:script:qa:pilot-loop',
        status: 'fail',
      }),
    ]));
  });

  it('fails when the preview artifact would send data', () => {
    const service = serviceFromFixture({
      'artifact:feedback-preview-redacted.json': JSON.stringify({
        ...feedbackPreviewArtifact(),
        sendsData: true,
      }),
    }, { requireArtifacts: true });

    const snapshot = service.buildSnapshot();

    expect(snapshot.summary.ok).toBe(false);
    expect(snapshot.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'pilot-loop:feedback-preview',
        status: 'fail',
      }),
    ]));
  });

  it('fails when the pilot ledger contains workspace payload data policy', () => {
    const artifact = pilotLedgerArtifact();
    artifact.entries[0] = {
      ...artifact.entries[0],
      dataPolicy: 'workspace-payload',
    };
    const service = serviceFromFixture({
      'artifact:pilot-ledger.json': JSON.stringify(artifact),
    }, { requireArtifacts: true });

    const snapshot = service.buildSnapshot();

    expect(snapshot.summary.ok).toBe(false);
    expect(snapshot.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'pilot-loop:pilot-ledger',
        status: 'fail',
      }),
    ]));
  });

  it('fails when docs no longer point to Credential vault8', () => {
    const service = serviceFromFixture({
      'core:docs/product-direction.md': roadmapSource().replace(
        'Readiness gate - Integration Showcase And Partner Surface',
        'Future step',
      ),
    }, { requireArtifacts: true });

    const snapshot = service.buildSnapshot();

    expect(snapshot.summary.ok).toBe(false);
    expect(snapshot.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'pilot-loop:next-phase',
        status: 'fail',
      }),
    ]));
  });

  it('renders a human report with the next gate recommendation', () => {
    const service = serviceFromFixture();

    const report = service.renderReport();

    expect(report).toContain('Readiness gate - Feedback, Support And Pilot Loop');
    expect(report).toContain('next recommended step: integration-showcase - Integration Showcase And Partner Surface');
  });
});

function serviceFromFixture(
  overrides: Record<string, string | undefined> = {},
  options: Partial<PilotLoopServiceOptions> = {},
) {
  const files = filesFixture();
  for (const [key, value] of Object.entries(overrides)) {
    if (typeof value === 'undefined') {
      delete files[key];
    } else {
      files[key] = value;
    }
  }
  return new PilotLoopService({
    projectRoot: 'C:\\repo\\Zavorth',
    websiteRoot: 'C:\\repo\\zavorth-website',
    artifactDir: 'C:\\repo\\Zavorth\\.qa\\pilot-loop',
    files,
    existsSync: (targetPath: string) => {
      const normalized = targetPath.replace(/\\/g, '/');
      if (normalized === 'C:/repo/zavorth-website') {
        return true;
      }
      return [
        '/app/feedback/page.tsx',
        '/data/feedback-loop.ts',
        '/app/docs/page.tsx',
      ].some((suffix) => normalized.endsWith(suffix));
    },
    readFileSync: () => '',
    now: () => new Date('2026-04-26T00:00:00.000Z'),
    ...options,
  });
}

function filesFixture(): Record<string, string> {
  return {
    'core:package.json': JSON.stringify({
      scripts: coreScriptsFixture(),
    }, null, 2),
    'core:src/contracts/FeedbackTelemetryContract.ts': 'Feedback opt-in feedback-preview-redacted.json',
    'core:src/services/FeedbackTelemetryContractService.ts': 'export class FeedbackTelemetryContractService {}',
    'core:scripts/feedback-loop.ts': 'feedback-preview-redacted.json product-feedback-ledger.json',
    'core:docs/product-direction.md': roadmapSource(),
    'website:app/feedback/page.tsx': feedbackSource(),
    'website:data/feedback-loop.ts': feedbackSource(),
    'website:app/docs/page.tsx': docsSource(),
    'artifact:feedback-preview-redacted.json': JSON.stringify(feedbackPreviewArtifact()),
    'artifact:pilot-ledger.json': JSON.stringify(pilotLedgerArtifact()),
    'artifact:support-zavorthControl.json': JSON.stringify(zavorthControlArtifact()),
  };
}

function coreScriptsFixture() {
  const scripts: Record<string, string> = {};
  for (const scriptName of PILOT_LOOP_REQUIRED_CORE_SCRIPTS) {
    scripts[scriptName] = `echo ${scriptName}`;
  }
  return scripts;
}

function feedbackSource() {
  return [
    'issue/report template',
    'Product feedback ledger',
    'aggregator without sensitive payload',
    'feedback:preview',
    'feedback:revoke',
    'feedback:delete',
    'Telemetry disabled by default',
    'redacted preview',
    'without mandatory cloud dependency',
  ].join('\n');
}

function docsSource() {
  return [
    feedbackSource(),
    'triage',
    'pilots',
    'support',
  ].join('\n');
}

function roadmapSource() {
  return [
    'Readiness gate - Feedback, Telemetry Opt-In And Product Loop',
    'Readiness gate - Feedback, Support And Pilot Loop: implemented.',
    'feedback support pilot loop triage local ledger sensitive payload',
    'qa:pilot-loop',
    'qa:pilot-loop',
    'Readiness gate - Integration Showcase And Partner Surface',
    'qa:integration-showcase',
  ].join('\n');
}

function feedbackPreviewArtifact() {
  return {
    schemaVersion: '1.0.0',
    stage: '57',
    ok: true,
    telemetry: 'disabled-by-default',
    sendsData: false,
    redactions: ['tokens', 'secrets', 'personal paths', 'raw payload'],
  };
}

function pilotLedgerArtifact() {
  return {
    schemaVersion: '1.0.0',
    stage: '57',
    ok: true,
    entries: PILOT_LEDGER_ENTRIES.map((entry) => ({ ...entry })),
    supportPolicy: PILOT_SUPPORT_POLICY,
    triageRules: PILOT_TRIAGE_RULES,
  };
}

function zavorthControlArtifact() {
  return {
    schemaVersion: '1.0.0',
    stage: '57',
    ok: true,
    containsPayload: false,
    metrics: PILOT_ZAVORTH_CONTROL_METRICS.map((metric) => ({ ...metric, value: 0 })),
  };
}
