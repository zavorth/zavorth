import { ZavorthMemoryPlaneService } from '../../src/domain/memory/application/ZavorthMemoryPlaneService.js';
import { MemoryTrustLedger } from '../../src/domain/memory/infrastructure/persistence/MemoryTrustLedger.js';
import { SharedSurfaceMemoryCommandPack } from '../../src/domain/surface/presentation/shared-surface/SharedSurfaceMemoryCommandPack.js';
import { AgentRunLlmRuntimeExecutor } from '../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRuntimeExecutor.js';
import type { IMessageContext } from '../../src/contracts/core/IMessageBroker.js';
import type { UniversalAgentRun, UniversalAgentRequest } from '../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

describe('Memory Production Feedback Callers', () => {
  it('allows ZavorthMemoryPlaneService to record memory grounding and unhelpful signals', async () => {
    const ledger = new MemoryTrustLedger();
    const memoryPlane = new ZavorthMemoryPlaneService({
      memoryTrustLedger: ledger,
    });
    const key = 'fact:user-language-preference';

    const afterGrounded = await memoryPlane.recordMemoryGrounded(key);
    expect(afterGrounded).not.toBeNull();
    expect(afterGrounded?.helpfulCount).toBe(1);
    expect(afterGrounded?.trustScore).toBe(0.55); // 0.50 + 0.05

    const afterUnhelpful = await memoryPlane.recordMemoryUnhelpful(key);
    expect(afterUnhelpful?.unhelpfulCount).toBe(1);
    expect(afterUnhelpful?.trustScore).toBe(0.45); // 0.55 - 0.10
  });

  it('handles operator /memory feedback command via SharedSurfaceMemoryCommandPack', async () => {
    const ledger = new MemoryTrustLedger();
    const memoryPlane = new ZavorthMemoryPlaneService({
      memoryTrustLedger: ledger,
    });

    const mockLayeredMemory = {
      buildStatus: jest.fn().mockResolvedValue({ total: 1 }),
      readProcedures: jest.fn().mockResolvedValue({ total: 0, data: [] }),
      search: jest.fn().mockResolvedValue({ total: 0, query: 'test', data: [] }),
    };

    const commandPack = new SharedSurfaceMemoryCommandPack({
      memoryPlaneService: memoryPlane,
      layeredMemoryService: mockLayeredMemory as any,
    });

    const replies: string[] = [];
    const mockCtx: IMessageContext = {
      messageId: 'msg-1',
      channel: 'test',
      platform: 'cli',
      userId: 'op-1',
      chatId: 'chat-1',
      text: '/memory feedback fact:repo-owner helpful',
      timestamp: new Date().toISOString(),
      reply: async (text: string) => {
        replies.push(text);
      },
    };

    const handled = await commandPack.maybeHandle(mockCtx, '/memory', 'feedback fact:repo-owner helpful');
    expect(handled).toBe(true);
    expect(replies).toHaveLength(1);
    expect(replies[0]).toContain('Feedback recorded for "fact:repo-owner": helpful');
    expect(replies[0]).toContain('0.55');

    const trust = await ledger.getTrust('fact:repo-owner');
    expect(trust.helpfulCount).toBe(1);
    expect(trust.trustScore).toBe(0.55);

    // Operator marks unhelpful
    await commandPack.maybeHandle(mockCtx, '/memory', 'feedback fact:repo-owner unhelpful');
    expect(replies).toHaveLength(2);
    expect(replies[1]).toContain('Feedback recorded for "fact:repo-owner": unhelpful');
    expect(replies[1]).toContain('0.45');
  });

  it('triggers automatic memory trust reinforcement in AgentRunLlmRuntimeExecutor when grounded', async () => {
    const groundedKeys: string[] = [];
    const unhelpfulKeys: string[] = [];

    const mockMemoryPlane = {
      recordMemoryGrounded: async (key: string) => {
        groundedKeys.push(key);
        return null;
      },
      recordMemoryUnhelpful: async (key: string) => {
        unhelpfulKeys.push(key);
        return null;
      },
    };

    const mockLlmRuntime = {
      chatDetailed: jest.fn().mockResolvedValue({
        route: { provider: 'mock', model: 'mock-1' },
        providerName: 'mock',
        modelName: 'mock-1',
        response: {
          content: 'The user prefers TypeScript for all backend work.',
          finishReason: 'stop',
        },
      }),
    };

    const executor = new AgentRunLlmRuntimeExecutor({
      llmRuntime: mockLlmRuntime as any,
      memoryPlaneService: mockMemoryPlane,
    });

    const run: UniversalAgentRun = {
      id: 'run-1',
      sessionId: 'session-1',
      traceId: 'trace-1',
      requestId: 'req-1',
      channel: 'cli',
      status: 'running',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      metadata: {
        memoryWithReceipts: {
          source: 'MemoryWithReceiptsService',
          receipts: [
            { memoryId: 'pref:lang:typescript' },
          ],
        },
      },
      events: [],
      approvals: [],
      replyPorts: [],
      toolExposure: { tools: [] },
    };

    const request: UniversalAgentRequest = {
      id: 'req-1',
      runId: 'run-1',
      sessionId: 'session-1',
      channel: 'cli',
      text: 'What language do I prefer?',
      receivedAt: new Date().toISOString(),
    };

    const result = await executor.executeIfAvailable(run, request);
    expect(result?.status).toBe('completed');
    expect(groundedKeys).toContain('pref:lang:typescript');
    expect(unhelpfulKeys).toHaveLength(0);
  });
});
