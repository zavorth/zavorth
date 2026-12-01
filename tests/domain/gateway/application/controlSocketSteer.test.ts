import { ServiceRegistry } from '../../../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../src/bootstrap/ServiceTokens.js';
import { InterjectionQueue } from '../../../../src/domain/execution/infrastructure/agent/InterjectionQueue.js';
import { ZavorthAgentGateway } from '../../../../src/domain/execution/infrastructure/agent/ZavorthAgentGateway.js';
import { handleGatewayControlSocketMessage } from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketDispatch.js';
import type {
  GatewayConnectionState,
  GatewayControlSocketDeps,
} from '../../../../src/domain/gateway/zavorth-gateway-control-socket/controlSocketTypes.js';
import type { ChatMessage, ToolDefinition } from '../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import type { LlmRuntimeResult } from '../../../../src/domain/providers/infrastructure/llm/runtime-service/LlmRuntimeContracts.js';

jest.setTimeout(60000);

function makeState(sessionId = 'web:steer-session'): GatewayConnectionState {
  return {
    sessionId,
    heartbeat: null,
    unsubscribe: null,
    controlPlane: null,
  };
}

function makeLlmResult(content: string): LlmRuntimeResult {
  return {
    providerName: 'test-replay-provider',
    modelName: 'test-model',
    response: {
      content,
      toolCalls: [],
      finishReason: 'stop',
    },
    route: {
      source: 'LlmRuntimeService',
      requestedProviderName: 'test-replay-provider',
      primaryProviderName: 'test-replay-provider',
      providerName: 'test-replay-provider',
      modelName: 'test-model',
      fallbackAllowed: false,
      fallbackUsed: false,
      providerChain: ['test-replay-provider'],
      attempts: [],
      request: {
        messageCount: 2,
        toolCount: 0,
        inputChars: 64,
      },
    },
  };
}

async function waitUntil(predicate: () => boolean, timeoutMs = 5000): Promise<void> {
  const startedAt = Date.now();
  while (!predicate()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out waiting for active run.');
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('controlSocketDispatch real agent.steer and session.steer', () => {
  beforeEach(() => {
    InterjectionQueue.dequeueAll();
    ServiceRegistry.resetForTests();
  });

  afterEach(() => {
    InterjectionQueue.dequeueAll();
    ServiceRegistry.resetForTests();
  });

  async function dispatchMethod(
    method: 'agent.steer' | 'session.steer',
    params: Record<string, unknown>,
    depsOverride: Partial<GatewayControlSocketDeps> & Record<string, unknown> = {},
    sessionId = 'web:steer-session',
  ): Promise<{
    responses: Array<{ id: string | null; result: unknown }>;
    errors: Array<{ id: string | null; code: string; message: string }>;
    events: Array<{ type: string; payload: unknown }>;
  }> {
    const responses: Array<{ id: string | null; result: unknown }> = [];
    const errors: Array<{ id: string | null; code: string; message: string }> = [];
    const events: Array<{ type: string; payload: unknown }> = [];

    const deps = {
      getUserId: () => 'operator-1',
      getChatId: (sid: string) => sid,
      buildCanonicalState: async () => ({}),
      ...depsOverride,
    } as unknown as GatewayControlSocketDeps;

    await handleGatewayControlSocketMessage({
      rawMessage: JSON.stringify({ jsonrpc: '2.0', id: 'req-steer-1', method, params }),
      state: makeState(sessionId),
      deps,
      activateSession: async () => {},
      sendResponse: (id, result) => responses.push({ id, result }),
      sendError: (id, code, message) => errors.push({ id, code, message }),
      sendEvent: (type, payload) => events.push({ type, payload }),
    });

    return { responses, errors, events };
  }

  it('rejects empty directive and never returns a hardcoded steered stub', async () => {
    const result = await dispatchMethod('agent.steer', { sessionId: 'web:steer-session', text: '   ' });
    expect(result.responses).toHaveLength(0);
    expect(result.errors).toEqual([
      expect.objectContaining({
        id: 'req-steer-1',
        code: 'invalid_params',
      }),
    ]);
  });

  it('rejects unknown steer actions with invalid_params', async () => {
    const result = await dispatchMethod('session.steer', {
      sessionId: 'web:steer-session',
      action: 'rewind-forever',
      text: 'do something',
    });
    expect(result.responses).toHaveLength(0);
    expect(result.errors).toEqual([
      expect.objectContaining({
        code: 'invalid_params',
      }),
    ]);
  });

  it('fails closed with active_run_not_found when session has no active run or task', async () => {
    const result = await dispatchMethod('agent.steer', {
      sessionId: 'web:idle-session',
      text: 'switch to concise output',
    });
    expect(result.responses).toHaveLength(0);
    expect(result.errors).toEqual([
      expect.objectContaining({
        code: 'active_run_not_found',
      }),
    ]);
  });

  it('steers an active live ZavorthAgentGateway run via ServiceRegistry and reissues interrupted LLM turn', async () => {
    const capturedMessages: ChatMessage[][] = [];
    const abortMock = jest.fn();
    let seq = 0;

    const llmRuntime = {
      chatDetailed: jest.fn(
        (messages: ChatMessage[], _tools?: ToolDefinition[], options?: { signal?: AbortSignal }) => {
          capturedMessages.push(messages.map((msg) => ({ ...msg })));
          if (capturedMessages.length === 1) {
            return new Promise<LlmRuntimeResult>((_resolve, reject) => {
              options?.signal?.addEventListener(
                'abort',
                () => {
                  abortMock();
                  const err = new Error('Interrupted by mid-turn steer');
                  err.name = 'AbortError';
                  reject(err);
                },
                { once: true },
              );
            });
          }
          return Promise.resolve(makeLlmResult('Steered answer delivered cleanly.'));
        },
      ),
      getPreferredProviderName: jest.fn(() => 'test-replay-provider'),
    };

    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-11-18T00:00:00.000Z'),
      idFactory: (prefix: string) => `${prefix}-${++seq}`,
      llmRuntime,
      defaultProviderLabel: 'TestProvider',
      defaultModelLabel: 'test-model',
    });

    ServiceRegistry.register(ServiceTokens.FoundationAgentGateway, gateway);

    const pendingRun = gateway.handle({
      userId: 'operator-1',
      channel: 'web',
      sessionId: 'web:live-socket-steer',
      text: 'start long running analysis',
      requestedTools: [],
      metadata: { capabilityNegotiationApproved: true },
    });

    await waitUntil(() => capturedMessages.length === 1);

    const socketResult = await dispatchMethod(
      'agent.steer',
      {
        sessionId: 'web:live-socket-steer',
        text: 'Stop and summarize the key takeaway only.',
        source: 'desktop-ws',
      },
      {},
      'web:live-socket-steer',
    );

    expect(socketResult.errors).toEqual([]);
    expect(socketResult.responses).toEqual([
      {
        id: 'req-steer-1',
        result: expect.objectContaining({
          ok: true,
          sessionId: 'web:live-socket-steer',
          steered: true,
          deliveryMode: 'live-run',
          runId: expect.any(String),
          steeringId: expect.any(String),
        }),
      },
    ]);
    expect(socketResult.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'session.steered',
          payload: expect.objectContaining({
            sessionId: 'web:live-socket-steer',
            deliveryMode: 'live-run',
          }),
        }),
      ]),
    );

    const completed = await pendingRun;
    expect(completed.replies[0]?.text).toBe('Steered answer delivered cleanly.');
    expect(abortMock).toHaveBeenCalledTimes(1);
    expect(capturedMessages).toHaveLength(2);
    expect(capturedMessages[1].map((msg) => msg.content).join('\n')).toContain(
      'Stop and summarize the key takeaway only.',
    );
  });

  it('enqueues into InterjectionQueue when an active canonical session run exists outside ZavorthAgentGateway', async () => {
    const result = await dispatchMethod(
      'session.steer',
      {
        sessionId: 'web:canonical-running',
        text: 'Include unit verification details.',
        source: 'web-control',
      },
      {
        buildCanonicalState: async () => ({
          agentRuntime: {
            activeRun: {
              id: 'run-canonical-99',
              status: 'running',
            },
          },
          session: { tasks: [] },
        }),
      },
      'web:canonical-running',
    );

    expect(result.errors).toEqual([]);
    expect(result.responses).toEqual([
      {
        id: 'req-steer-1',
        result: expect.objectContaining({
          ok: true,
          sessionId: 'web:canonical-running',
          runId: 'run-canonical-99',
          steered: true,
          deliveryMode: 'interjection-queue',
          queueDepth: 1,
        }),
      },
    ]);

    const queued = InterjectionQueue.dequeueAll();
    expect(queued).toHaveLength(1);
    expect(queued[0]?.text).toBe('Include unit verification details.');
    expect(queued[0]?.source).toBe('web-control');
  });

  it('delegates to deps.steerSession when provided and respects rejection', async () => {
    const result = await dispatchMethod(
      'agent.steer',
      {
        sessionId: 'web:injected-steer',
        text: 'Pause current plan.',
      },
      {
        steerSession: async () => ({
          ok: false,
          sessionId: 'web:injected-steer',
          steered: false,
          deliveryMode: 'rejected',
          errorCode: 'run_not_active',
          reason: 'Run already finalized.',
        }),
      },
      'web:injected-steer',
    );

    expect(result.responses).toHaveLength(0);
    expect(result.errors).toEqual([
      expect.objectContaining({
        code: 'run_not_active',
        message: 'Run already finalized.',
      }),
    ]);
  });
});
