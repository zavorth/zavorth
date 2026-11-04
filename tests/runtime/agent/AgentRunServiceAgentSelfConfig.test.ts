import {
  AgentRunService,
  AGENT_SELF_CONFIG_CONTRACT_VERSION,
} from '../../../src/runtime/agent/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createIdFactory() {
  let index = 0;
  return (prefix: string) => `${prefix}-agent-self-config-${++index}`;
}

// Contention budget: agent-run pipeline tests exceed the 5s Jest default
// when full-group parallel workers load the machine.
jest.setTimeout(120000);

describe('AgentRunService Agent Self Config', () => {
  // The self-config contract is about run.metadata.agentSelfConfig; keep the
  // run hermetic from the host's learned-knowledge stores.
  const envBackup = { ...process.env };
  beforeAll(() => {
    process.env.ZAVORTH_LEARNED_KNOWLEDGE = '0';
    process.env.ZAVORTH_CONTINUUM_CAPTURE = '0';
  });
  afterAll(() => {
    process.env = { ...envBackup };
  });

  it('publishes run.metadata.agentSelfConfig during the agent run lifecycle', async () => {
    const service = new AgentRunService({
      now: () => new Date('2026-05-04T00:37:00.000Z'),
      idFactory: createIdFactory(),
      executor: () => ({
        status: 'completed' as const,
        summary: 'Agent self config atualizado apos executor.',
        replyText: 'ok',
        memorySignals: [
          {
            id: 'executor-memory',
            title: 'Memoria do executor',
            layer: 'semantic' as const,
            summary: 'Executor confirmou preferencia do usuario.',
            confidence: 0.86,
          },
        ],
      }),
    });

    const result = await service.run({
      userId: 'grey',
      channel: 'cli',
      sessionId: 'session-agent-self-config',
      text: 'publique agent self config',
      workspace: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
      requestedTools: ['workspace.read'],
      metadata: {
        profileId: 'developer',
        runtimeProfileId: 'developer',
        contextInput: {
          warm: {
            workspaceProfile: {
              workspaceName: 'Zavorth',
              agentDisplayName: 'Zavorth',
              userDisplayName: 'Grey',
              tonePreference: 'curto e direto',
              memoryMode: 'receipts-first',
              safetyPosture: 'preview-before-apply',
            },
            identityFiles: [
              {
                path: 'SOUL.md',
                exists: true,
                summary: 'Identidade viva do agente.',
              },
            ],
          },
        },
      },
    });

    const agentSelfConfig = asPartial(result.run.metadata.agentSelfConfig);
    expect(result.run.status).toBe('completed');
    expect(agentSelfConfig).toEqual(expect.objectContaining({
      contractVersion: AGENT_SELF_CONFIG_CONTRACT_VERSION,
      source: 'AgentSelfConfigService',
      identity: expect.objectContaining({
        agentName: 'Zavorth',
        userName: 'Grey',
      }),
      summary: expect.objectContaining({
        identityFileCount: 1,
        memoryReceiptCount: 1,
        knownToolCount: expect.any(Number),
      }),
      policy: expect.objectContaining({
        readOnlySnapshot: true,
        noIdentityChanged: true,
        noMemoryChanged: true,
      }),
    }));
    expect(agentSelfConfig.cards.some((card: unknown) => card.title === 'Memoria do executor')).toBe(true);
  });
});
