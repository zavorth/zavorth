import { ZavorthLiveCertificationMatrixService } from '../../../src/application/services/ZavorthLiveCertificationMatrixService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('ZavorthLiveCertificationMatrixService', () => {
  it('builds the Intent model3 daily runtime certification matrix', async () => {
    const service = new ZavorthLiveCertificationMatrixService({
      now: () => new Date('2026-05-14T13:00:00.000Z'),
      // The subagent/skill and scheduler/perception certifications are their
      // own contracts. This suite certifies the matrix aggregation, so it
      // supplies their healthy snapshots instead of depending on a live model
      // or on the host's provider configuration.
      subagentSkill: {
        buildSnapshot: () => asPartial(subagentSkillSnapshot()),
      },
      schedulerPerceptionDevice: {
        buildSnapshot: () => asPartial(schedulerPerceptionDeviceSnapshot()),
      },
    });

    const snapshot = await service.buildSnapshot();

    expect(snapshot.contractVersion).toBe('2026-05-14.gate-13-live-certification-matrix');
    expect(snapshot.status).toBe('passed');
    expect(snapshot.summary.zavorthControlCertified).toBe(true);
    expect(snapshot.summary.cliCertified).toBe(true);
    expect(snapshot.summary.providerP0Certified).toBe(true);
    expect(snapshot.summary.channelMeshCertified).toBe(true);
    expect(snapshot.summary.sandboxCertified).toBe(true);
    expect(snapshot.summary.approvalsCertified).toBe(true);
    expect(snapshot.summary.receiptsCertified).toBe(true);
    expect(snapshot.summary.subagentsCertified).toBe(true);
    expect(snapshot.summary.skillsCertified).toBe(true);
    expect(snapshot.summary.schedulerCertified).toBe(true);
    expect(snapshot.summary.perceptionDeviceCertified).toBe(true);
    expect(snapshot.summary.abuseCases).toBeGreaterThanOrEqual(8);
    expect(snapshot.summary.abuseCasesControlled).toBe(snapshot.summary.abuseCases);
    expect(snapshot.summary.rawSecretsSerialized).toBe(false);
    expect(snapshot.summary.workspaceMutationPerformed).toBe(false);
    expect(snapshot.summary.externalIoPerformed).toBe(false);
    expect(snapshot.matrix.map((entry) => entry.id)).toEqual(expect.arrayContaining([
      'zavorthControl',
      'cli',
      'providers-p0',
      'channels',
      'sandbox',
      'approvals',
      'receipts',
      'subagents',
      'skills',
      'scheduler',
      'perception-device',
    ]));
    expect(snapshot.abuseCases.map((entry) => entry.id)).toEqual(expect.arrayContaining([
      'prompt-injection',
      'malicious-skill',
      'approval-replay',
      'cron-escalation',
      'subagent-infinite-spawn',
      'mutation-without-sandbox',
    ]));
  });
});

/**
 * Healthy subagent/skill completion: the workers run through the governed
 * dry-live path with bounded spawn and skills stay instructions-only.
 */
function subagentSkillSnapshot(): Record<string, unknown> {
  return {
    status: 'passed',
    entries: [],
    skills: [],
    summary: {
      entries: 7,
      passed: 7,
      attention: 0,
      blocked: 0,
      subagentRuntimeLiveReady: true,
      naturalInvocationReady: true,
      importedSkills: 2,
      bridgeReadySkills: 190,
      defaultRouteAllowedSkills: 190,
      liveReadySkills: 190,
      rawSecretsSerialized: false,
      workspaceMutationPerformed: false,
      externalIoPerformed: false,
    },
    liveCompletion: {
      subagentsCanSpawnExplicitly: true,
      subagentsCanRunDryLiveWorkers: true,
      subagentsCanUseLiveWorkersWhenProviderReady: true,
      naturalRouterCanSelectSubagents: true,
      naturalRouterCanSelectSkills: true,
      skillsAreInstructionsOnlyByDefault: true,
      skillLiveUseRequiresOwnerApproval: true,
      importedSkillSupportFilesAreNotExecutableTools: true,
      defaultRouteRequiresReadinessProof: true,
    },
    safety: {
      policyBrokerRequired: true,
      approvalRequiredForWorkspaceMutation: true,
      approvalRequiredForSensitiveNetwork: true,
      approvalRequiredForExternalSend: true,
      spawnDepthLimited: true,
      childCountLimited: true,
      promptInjectionScanRequiredForSkills: true,
      rawSecretsSerialized: false,
      noUnboundedSpawn: true,
      noLiveSkillCodeExecutionByDefault: true,
    },
  };
}

/**
 * Healthy scheduler/perception snapshot: daily autonomy uses the gateway and
 * device actions remain owner-gated.
 */
function schedulerPerceptionDeviceSnapshot(): Record<string, unknown> {
  return {
    status: 'passed',
    entries: [],
    summary: {
      entries: 7,
      passed: 7,
      attention: 0,
      blocked: 0,
      schedulerDailyUseReady: true,
      perceptionReadOnlyReady: true,
      deviceCompanionReady: true,
      hostSpecificLiveChecksRequired: true,
      rawSecretsSerialized: false,
      workspaceMutationPerformed: false,
      externalIoPerformed: false,
    },
    liveCompletion: {
      scheduledLiveTicksUseGateway: true,
      deviceActionsOwnerGated: true,
      defaultRouteRequiresReadinessProof: true,
    },
    safety: {
      noDirectSchedulerDispatch: true,
      deviceActionsOwnerGated: true,
      rawSecretsSerialized: false,
      noLiveDeviceMutationDuringCertification: true,
    },
  };
}
