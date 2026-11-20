import { gateMissionCompletion, gateRunCompletionFromMetadata } from '../../../../src/domain/execution/application/AgentMissionCompletionGate.js';
import type { ZavorthMissionDefinition, ZavorthMissionEvidence } from '../../../../src/contracts/runtime/ZavorthMissionContract';

const definition: ZavorthMissionDefinition = {
  objective: 'Ship health endpoint',
  expectedOutcome: 'Endpoint responds healthy',
  completionCriteria: [{
    id: 'health',
    description: 'Health check passes',
    requiredEvidence: ['test_result', 'service_probe'],
    minimumEvidenceCount: 2,
  }],
  boundaries: {
    workspaceRoots: ['.'],
    allowedFilePatterns: ['src/**'],
    deniedFilePatterns: ['**/.env'],
    allowedServices: ['api'],
    networkAccess: 'denied',
    maximumDurationMs: 60_000,
  },
  approvalRequirements: [],
  verificationRequirements: ['Independent probe'],
  stopConditions: ['Stop on secret'],
  rollbackPlan: null,
};

function evidence(partial: Partial<ZavorthMissionEvidence>): ZavorthMissionEvidence {
  return {
    id: 'e1',
    criterionId: 'health',
    kind: 'test_result',
    observedBy: 'verifier',
    capturedAt: '2026-07-14T04:00:00.000Z',
    status: 'passed',
    summary: 'ok',
    digest: 'a'.repeat(64),
    details: { exitCode: 0 },
    ...partial,
  };
}

describe('AgentMissionCompletionGate', () => {
  it('does not complete without independent evidence', () => {
    const result = gateMissionCompletion({
      missionId: 'm1',
      definition,
      evidence: [evidence({ kind: 'executor_claim', observedBy: 'executor' })],
      proposedStatus: 'completed',
    });
    expect(result.blocked).toBe(true);
    expect(result.allowedStatus).not.toBe('completed');
    expect(result.verification?.executorClaimsAccepted).toBe(false);
  });

  it('completes only when independent evidence verifies all criteria', () => {
    const result = gateMissionCompletion({
      missionId: 'm1',
      definition,
      evidence: [
        evidence({ id: 't1', kind: 'test_result', observedBy: 'verifier' }),
        evidence({ id: 'p1', kind: 'service_probe', observedBy: 'runtime', summary: '200' }),
      ],
      proposedStatus: 'completed',
    });
    expect(result.blocked).toBe(false);
    expect(result.allowedStatus).toBe('completed');
    expect(result.verification?.status).toBe('verified');
  });

  it('passes through non-completed statuses and runs without mission definition', () => {
    expect(gateMissionCompletion({
      missionId: 'm1',
      definition,
      evidence: [],
      proposedStatus: 'running',
    }).blocked).toBe(false);

    const noDef = gateRunCompletionFromMetadata({
      runId: 'run-1',
      proposedStatus: 'completed',
      metadata: {},
    });
    expect(noDef.blocked).toBe(false);
    expect(noDef.allowedStatus).toBe('completed');
  });

  it('blocks completion when metadata contains failed shell or test checks even with valid independent evidence', () => {
    const result = gateMissionCompletion({
      missionId: 'm1',
      definition,
      evidence: [
        evidence({ id: 't1', kind: 'test_result', observedBy: 'verifier' }),
        evidence({ id: 'p1', kind: 'service_probe', observedBy: 'runtime', summary: '200' }),
      ],
      proposedStatus: 'completed',
      qualityGateOutcomes: [
        {
          name: 'npm test',
          command: 'npm test',
          required: true,
          passed: false,
          exitCode: 1,
          timedOut: false,
          durationMs: 120,
          stdoutTail: '',
          stderrTail: '1 test failed',
        },
      ],
    });

    expect(result.blocked).toBe(true);
    expect(result.allowedStatus).toBe('blocked');
    expect(result.reason).toContain('Deterministic shell/test quality gate blocked completion');
    expect(result.reason).toContain('npm test (exitCode=1)');
  });

  it('blocks completion on un-governed runs when metadata shellChecks contain failures', () => {
    const failedRun = gateRunCompletionFromMetadata({
      runId: 'run-ungoverned-failed',
      proposedStatus: 'completed',
      metadata: {
        shellChecks: [
          {
            name: 'typecheck',
            command: 'npm run typecheck',
            required: true,
            exitCode: 2,
            passed: false,
          },
        ],
      },
    });

    expect(failedRun.blocked).toBe(true);
    expect(failedRun.allowedStatus).toBe('blocked');
    expect(failedRun.reason).toContain('typecheck (exitCode=2)');

    const passedRun = gateRunCompletionFromMetadata({
      runId: 'run-ungoverned-passed',
      proposedStatus: 'completed',
      metadata: {
        shellChecks: [
          {
            name: 'typecheck',
            command: 'npm run typecheck',
            required: true,
            exitCode: 0,
            passed: true,
          },
        ],
      },
    });

    expect(passedRun.blocked).toBe(false);
    expect(passedRun.allowedStatus).toBe('completed');
  });
});
