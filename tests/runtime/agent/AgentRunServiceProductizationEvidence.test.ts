import {
  AgentRunService,
  PRODUCTIZATION_EVIDENCE_CONTRACT_VERSION,
} from '../../../src/runtime/agent/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createIdFactory() {
  let index = 0;
  return (prefix: string) => `${prefix}-agent-productization-evidence-${++index}`;
}

// Contention budget: agent-run pipeline tests exceed the 5s Jest default
// when full-group parallel workers load the machine.
jest.setTimeout(120000);

describe('AgentRunService productization evidence Channel mesh6', () => {
  it('publishes run.metadata.productizationEvidence after replay hardening', async () => {
    const service = new AgentRunService({
      now: () => new Date('2026-05-04T01:46:00.000Z'),
      idFactory: createIdFactory(),
      executor: () => ({
        status: 'completed' as const,
        summary: 'Productization evidence com artifact do executor.',
        replyText: 'ok',
        artifacts: [
          {
            id: 'artifact-agent-productization-evidence',
            title: 'Artifact de readiness',
            kind: 'report' as const,
            createdAt: '2026-05-04T01:46:00.000Z',
            status: 'ready' as const,
          },
        ],
      }),
    });

    const result = await service.run({
      userId: 'grey',
      channel: 'cli',
      sessionId: 'session-agent-productization-evidence',
      text: 'prepare readiness de produto',
      workspace: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
      requestedTools: ['workspace.read'],
      metadata: {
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
          rollbackAvailable: false,
        },
      },
    });

    const evidence = asPartial(result.run.metadata.productizationEvidence);
    expect(result.run.status).toBe('completed');
    expect(result.run.metadata.runArtifactReceiptReplay).toBeTruthy();
    expect(evidence).toEqual(expect.objectContaining({
      contractVersion: PRODUCTIZATION_EVIDENCE_CONTRACT_VERSION,
      source: 'ProductizationEvidenceService',
      summary: expect.objectContaining({
        productizationContractLinked: true,
        replayLinked: true,
        stableReleaseAllowed: false,
      }),
      releaseReadiness: expect.objectContaining({
        status: 'preview-ready',
        noReleasePublished: true,
        noInstallerExecuted: true,
      }),
      policy: expect.objectContaining({
        productizationClaimsNeedReceipts: true,
        replayEvidenceMustRemainReceiptsOnly: true,
        secretsSerialized: false,
      }),
    }));
    expect(evidence.gates).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'replay-hardening', status: 'ready' }),
    ]));
  });
});
