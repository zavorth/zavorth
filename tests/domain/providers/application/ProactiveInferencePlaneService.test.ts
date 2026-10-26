import { ZavorthProactivePermissionService } from '../../../../src/domain/execution/application/ZavorthProactivePermissionService.js';
import { PendingExecutionStoreService } from '../../../../src/domain/execution/infrastructure/PendingExecutionStoreService.js';
import { HybridMemoryService } from '../../../../src/domain/memory/application/HybridMemoryService.js';
import { ProactiveInferencePlaneService } from '../../../../src/domain/providers/application/ProactiveInferencePlaneService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ProactiveInferencePlaneService', () => {
  it('skips the cycle when there is no recent canonical history', async () => {
    const service = new ProactiveInferencePlaneService(null, new ZavorthProactivePermissionService(), {
      history: {
        getHistory: () => [],
      },
      memory: asPartial({
        previewRecall: jest.fn(),
      }),
      llm: asPartial({
        chat: jest.fn(),
      }),
    });

    const result = await service.runInferenceCycle();

    expect(result).toEqual({
      ok: true,
      skipped: 'no_recent_execution',
    });
  });

  it('creates a pending proactive intent backed by the canonical execution boundary', async () => {
    const permissionService = new ZavorthProactivePermissionService();
    const pendingExecutionStore = new PendingExecutionStoreService();
    const executionBoundary = asPartial({
      buildToolIntent: jest.fn(() => ({
        objective: 'Echo tool light_turn_on',
        surface: 'proactive',
        requestedBy: 'the-mind',
        sessionId: 'sess-1',
        approved: false,
        metadata: {
          origin: 'proactive_inference',
        },
        correlation: {
          traceId: 'trace-1',
          runId: 'run-1',
          sessionId: 'sess-1',
          approvalId: null,
          artifactId: null,
        },
      })),
      decide: jest.fn(async () => ({
        ok: false,
        decision: 'approval_required',
        summary: 'approval required',
        correlation: {
          traceId: 'trace-1',
          runId: 'run-1',
          sessionId: 'sess-1',
          approvalId: null,
          artifactId: null,
        },
        runContext: {
          traceId: 'trace-1',
          runId: 'run-1',
          sessionId: 'sess-1',
          surface: 'proactive',
          requestedBy: 'the-mind',
          profile: 'IOT',
        },
        approval: {
          approvalId: null,
          required: true,
          summary: 'Approval gate linked to canonical run.',
        },
        lifecycle: [],
        error: null,
        metadata: {},
      })),
    });

    const service = new ProactiveInferencePlaneService(null, permissionService, {
      history: {
        getHistory: () => [{
          prompt: 'ligue a luz da sala',
          status: 'success',
          toolCalls: [{
            toolName: 'light_turn_on',
            args: {},
            securityDecision: 'approved',
            result: 'ok',
            durationMs: 20,
          }],
          runContext: {
            traceId: 'trace-previous',
            runId: 'run-previous',
            sessionId: 'sess-1',
            surface: 'echo',
            requestedBy: 'dashboard',
            profile: 'IOT',
          },
          metadata: {},
        }],
      },
      memory: asPartial({
        previewRecall: jest.fn(async () => ({
          ok: true,
          mode: 'hybrid',
          summary: {
            returned: 2,
          },
          context: '- [ledger/memory] Usuario costuma acender a luz da sala no fim da tarde.',
          warnings: [],
        })),
      }),
      llm: asPartial({
        chat: jest.fn(async () => ({
          content: JSON.stringify({
            suggestAction: true,
            actionName: 'light_turn_on',
            actionArgs: { entity_id: 'light.sala', action: 'turn_on' },
            category: 'IOT',
            reason: 'O usuario normalmente acende a luz da sala neste horario.',
          }),
        })),
      }),
      executionBoundary,
      pendingExecutionStore,
      now: () => new Date('2026-04-18T12:00:00.000Z'),
    });

    const result = await service.runInferenceCycle();
    const permission = permissionService.listPending()[0];
    const pendingExecution = pendingExecutionStore.get(permission.id);

    expect(result.ok).toBe(true);
    expect(result.permissionId).toBe(permission.id);
    expect(permission.metadata).toEqual(expect.objectContaining({
      kind: 'intent',
      source: 'proactive_inference',
      toolName: 'light_turn_on',
    }));
    expect(pendingExecution).toEqual(expect.objectContaining({
      permissionId: permission.id,
      kind: 'intent',
      toolName: 'light_turn_on',
      args: { entity_id: 'light.sala', action: 'turn_on' },
    }));
    expect(executionBoundary.buildToolIntent).toHaveBeenCalledWith(expect.objectContaining({
      toolName: 'light_turn_on',
      category: 'IOT',
      approved: false,
    }));
  });

  it('uses semantic hybrid recall inside the proactive loop when embeddings are available', async () => {
    const permissionService = new ZavorthProactivePermissionService();
    const pendingExecutionStore = new PendingExecutionStoreService();
    const vectorStore = {
      count: jest.fn(() => 1),
      searchSemantic: jest.fn(() => [
        {
          id: 'chunk-semantic',
          sessionId: 'sess-2',
          createdAt: '2026-04-18T11:30:00.000Z',
          originalTokenCount: 320,
          compressedSummary: 'Rotina semanticamente similar de ligar a luz da sala ao iniciar o turno.',
          keywords: ['luz', 'sala', 'turno'],
          relevanceScore: 0.93,
          embedding: [0.9, 0.1],
        },
      ]),
      search: jest.fn(() => []),
    };
    const memory = new HybridMemoryService({
      layeredMemory: {
        search: jest.fn(async () => ({
          generatedAt: '2026-04-18T12:00:00.000Z',
          query: 'luz sala turno',
          total: 1,
          data: [{
            id: 'memory:habit',
            label: 'Habit ledger',
            summary: 'Usuario costuma preparar a sala no inicio do turno.',
            memoryLayer: 'semantic',
            source: 'layered-memory',
            confidence: 0.89,
            lastValidatedAt: '2026-04-18T11:00:00.000Z',
            metadata: {},
          }],
        })),
        readProcedures: jest.fn(),
      },
      embeddingService: {
        generate: jest.fn(async () => [0.9, 0.1]),
      },
      vectorStore,
      now: () => new Date('2026-04-18T12:00:00.000Z'),
    });
    const executionBoundary = asPartial({
      buildToolIntent: jest.fn(() => ({
        objective: 'Echo tool light_turn_on',
        surface: 'proactive',
        requestedBy: 'the-mind',
        sessionId: 'sess-2',
        approved: false,
        metadata: {
          origin: 'proactive_inference',
        },
        correlation: {
          traceId: 'trace-2',
          runId: 'run-2',
          sessionId: 'sess-2',
          approvalId: null,
          artifactId: null,
        },
      })),
      decide: jest.fn(async () => ({
        ok: false,
        decision: 'approval_required',
        summary: 'approval required',
        correlation: {
          traceId: 'trace-2',
          runId: 'run-2',
          sessionId: 'sess-2',
          approvalId: null,
          artifactId: null,
        },
        runContext: {
          traceId: 'trace-2',
          runId: 'run-2',
          sessionId: 'sess-2',
          surface: 'proactive',
          requestedBy: 'the-mind',
          profile: 'IOT',
        },
        approval: {
          approvalId: null,
          required: true,
          summary: 'Approval gate linked to canonical run.',
        },
        lifecycle: [],
        error: null,
        metadata: {},
      })),
    });

    const service = new ProactiveInferencePlaneService(null, permissionService, {
      history: {
        getHistory: () => [{
          prompt: 'ligue a luz da sala',
          status: 'success',
          toolCalls: [{
            toolName: 'light_turn_on',
            args: {},
            securityDecision: 'approved',
            result: 'ok',
            durationMs: 20,
          }],
          runContext: {
            traceId: 'trace-prev',
            runId: 'run-prev',
            sessionId: 'sess-2',
            surface: 'echo',
            requestedBy: 'dashboard',
            profile: 'IOT',
          },
          metadata: {},
        }],
      },
      memory,
      llm: asPartial({
        chat: jest.fn(async () => ({
          content: JSON.stringify({
            suggestAction: true,
            actionName: 'light_turn_on',
            actionArgs: { entity_id: 'light.sala', action: 'turn_on' },
            category: 'IOT',
            reason: 'A memoria semantica indica o padrao de ligar a luz da sala no inicio do turno.',
          }),
        })),
      }),
      executionBoundary,
      pendingExecutionStore,
      now: () => new Date('2026-04-18T12:00:00.000Z'),
    });

    const result = await service.runInferenceCycle();
    const permission = permissionService.listPending()[0];

    expect(result.ok).toBe(true);
    expect(permission.metadata?.memory).toEqual(expect.objectContaining({
      mode: 'hybrid',
      returned: 2,
      warnings: [],
    }));
    expect(vectorStore.searchSemantic).toHaveBeenCalledWith([0.9, 0.1], 12, ['ligue', 'luz', 'sala', 'light_turn_on', 'success']);
  });
});
