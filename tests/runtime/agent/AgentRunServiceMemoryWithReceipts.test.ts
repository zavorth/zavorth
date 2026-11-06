import { AgentRunService } from '../../../src/domain/execution/infrastructure/agent/AgentRunService.js';
import { MEMORY_WITH_RECEIPTS_CONTRACT_VERSION } from '../../../src/domain/execution/infrastructure/agent/MemoryWithReceiptsService.js';
import { NATURAL_FIRST_MEMORY_CONTINUITY_CONTRACT_VERSION } from '../../../src/domain/execution/infrastructure/agent/NaturalFirstMemoryContinuityService.js';
import { type UniversalAgentExecutor } from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createIdFactory() {
  let index = 0;
  return (prefix: string) => `${prefix}-memory-receipts-${++index}`;
}

// Contention budget: agent-run pipeline tests exceed the 5s Jest default
// when full-group parallel workers load the machine.
jest.setTimeout(120000);

describe('AgentRunService Memory With Receipts Memory Receipts', () => {
  // Memory receipts here come from the executor's declared signals, not from
  // the host's learned-knowledge stores; disable the plane for hermetic runs.
  const envBackup = { ...process.env };
  beforeAll(() => {
    process.env.ZAVORTH_LEARNED_KNOWLEDGE = '0';
    process.env.ZAVORTH_CONTINUUM_CAPTURE = '0';
  });
  afterAll(() => {
    process.env = { ...envBackup };
  });

  it('attaches memoryWithReceipts after executor returns memory signals', async () => {
    const executor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(() => ({
      status: 'completed',
      summary: 'Usei memoria com origem.',
      replyText: 'Sua preferencia e responder curto.',
      memorySignals: [
        {
          id: 'memory-short-portuguese',
          title: 'Preferencia de resposta',
          layer: 'semantic',
          summary: 'Usuario prefere respostas curtas em portugues.',
          confidence: 0.91,
        },
      ],
    }));
    const service = new AgentRunService({
      now: () => new Date('2026-05-03T23:05:00.000Z'),
      idFactory: createIdFactory(),
      executor,
    });

    const result = await service.run({
      userId: 'grey',
      channel: 'cli',
      sessionId: 'session-agent-memory-receipts',
      text: 'gere um resumo operacional com origem',
      requestedTools: ['workspace.read'],
    });

    const snapshot = asPartial(result.run.metadata.memoryWithReceipts);
    expect(result.run.status).toBe('completed');
    expect(snapshot).toEqual(
      expect.objectContaining({
        contractVersion: MEMORY_WITH_RECEIPTS_CONTRACT_VERSION,
        audit: expect.objectContaining({
          allMemoryHasReceipt: true,
          canForgetOrCorrect: true,
          runObservatoryLinked: true,
        }),
      }),
    );
    expect(snapshot.receipts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          memoryId: 'memory-short-portuguese',
          actions: expect.objectContaining({
            forgetCommand: 'zavorth memory forget memory-short-portuguese',
          }),
        }),
      ]),
    );
  });

  it('attaches canonical context memory receipt on createRun', () => {
    const service = new AgentRunService({
      now: () => new Date('2026-05-03T23:07:00.000Z'),
      idFactory: createIdFactory(),
    });

    const run = service.createRun({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-create-memory-receipts',
      text: 'continue de onde paramos',
      metadata: {
        memoryPrompt: 'A ultima entrega terminou no Safety Narrative.',
      },
    });

    const snapshot = asPartial(run.metadata.memoryWithReceipts);
    expect(snapshot).toEqual(
      expect.objectContaining({
        contractVersion: MEMORY_WITH_RECEIPTS_CONTRACT_VERSION,
        summary: expect.objectContaining({
          memoryCount: 1,
        }),
      }),
    );
    expect(snapshot.receipts[0]).toEqual(
      expect.objectContaining({
        memoryId: `canonical-context:${run.id}`,
        sourceType: 'canonical-context',
      }),
    );
  });

  it('answers memory recall from receipted canonical memory without calling the executor', async () => {
    const executor = jest.fn<ReturnType<UniversalAgentExecutor>, Parameters<UniversalAgentExecutor>>(() => ({
      status: 'completed',
      summary: 'Executor nao deveria responder recall.',
      replyText: 'executor-called',
    }));
    const service = new AgentRunService({
      now: () => new Date('2026-05-11T14:00:00.000Z'),
      idFactory: createIdFactory(),
      executor,
    });

    const result = await service.run({
      userId: 'grey',
      channel: 'web',
      sessionId: 'session-natural-memory',
      text: 'como resolvemos aquele erro de permissao?',
      requestedTools: [],
      metadata: {
        memoryPrompt: 'Resolvemos o erro de permissao executando o terminal no workspace correto e evitando sudo.',
      },
    });

    expect(executor).not.toHaveBeenCalled();
    expect(result.run.status).toBe('completed');
    expect(result.run.metadata.memoryWithReceipts).toEqual(
      expect.objectContaining({
        contractVersion: MEMORY_WITH_RECEIPTS_CONTRACT_VERSION,
        summary: expect.objectContaining({
          memoryCount: 1,
        }),
      }),
    );
    expect(result.run.metadata.naturalFirstMemoryContinuity).toEqual(
      expect.objectContaining({
        contractVersion: NATURAL_FIRST_MEMORY_CONTINUITY_CONTRACT_VERSION,
        stage: 6,
        route: 'memory-recall',
        status: 'memory-cited',
        memoryWithReceiptsLinked: true,
        receiptCount: 1,
        policy: expect.objectContaining({
          noMemoryInvented: true,
          citeOnlyReceiptedMemory: true,
          noToolExecution: true,
        }),
      }),
    );
    expect(result.replies[0].text).toContain('Found memory with recorded source');
    expect(result.replies[0].text).toContain('Resolvemos o erro de permissao');
  });

  it('answers memory recall honestly when no memory source is available', async () => {
    const executor = jest.fn(() => ({
      status: 'completed' as const,
      summary: 'No receipted memory was available; the model answered without claiming recall.',
      replyText: 'I do not have a receipted memory for that deployment.',
    }));
    const service = new AgentRunService({
      now: () => new Date('2026-05-11T14:05:00.000Z'),
      idFactory: createIdFactory(),
      executor,
    });

    const result = await service.run({
      userId: 'grey',
      channel: 'cli',
      sessionId: 'session-empty-memory',
      text: 'o que combinamos sobre aquele deploy?',
      requestedTools: [],
    });

    expect(executor).toHaveBeenCalledTimes(1);
    expect(result.run.status).toBe('completed');
    expect(result.run.metadata.memoryWithReceipts).toBeUndefined();
    expect(result.run.metadata.naturalFirstMemoryContinuity).toBeUndefined();
    expect(result.replies[0].text).toContain('do not have a receipted memory');
  });
});
