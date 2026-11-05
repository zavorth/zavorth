import { IdleCompactionService } from '../../../../../src/domain/execution/application/services/IdleCompactionService.js';
import type { AgentRunRuntimeEventBus } from '../../../../../src/domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import { type ChatMessage } from '../../../../../src/domain/providers/infrastructure/adapters/LLMAdapterContract.js';

describe('IdleCompactionService', () => {
  let eventBus: AgentRunRuntimeEventBus;
  let emittedEvents: Array<{ type: string; payload: unknown }>;

  beforeEach(() => {
    emittedEvents = [];
    eventBus = {
      emit: jest.fn(async (event, payload) => {
        emittedEvents.push({ type: String(event), payload });
      }),
    };
  });

  function createLongMessages(): ChatMessage[] {
    const messages: ChatMessage[] = [];
    for (let i = 0; i < 50; i++) {
      messages.push({
        role: i % 2 === 0 ? 'user' : 'assistant',
        content: `Message ${i}: This is a verbose content block designed to consume tokens across multiple conversation turns in the active session. `.repeat(15),
      });
    }
    return messages;
  }

  it('tracks, retrieves, and forgets sessions correctly', () => {
    const service = new IdleCompactionService({}, eventBus);
    const msgs: ChatMessage[] = [{ role: 'user', content: 'test' }];

    service.touchSession('session-1', msgs, 1000);
    const record = service.getSession('session-1');
    expect(record).not.toBeNull();
    expect(record?.sessionId).toBe('session-1');
    expect(record?.lastActivityAt).toBe(1000);

    service.forgetSession('session-1');
    expect(service.getSession('session-1')).toBeNull();
  });

  it('returns session-not-found for untracked sessions', async () => {
    const service = new IdleCompactionService({}, eventBus);
    const result = await service.evaluateSession('unknown-session', 5000);

    expect(result.compacted).toBe(false);
    expect(result.reason).toBe('session-not-found');
  });

  it('returns not-idle when idle duration is below threshold', async () => {
    const service = new IdleCompactionService({ idleTtlMs: 50 * 60 * 1000 }, eventBus);
    service.touchSession('session-active', createLongMessages(), 1000);

    // Only 10 minutes passed
    const now = 1000 + 10 * 60 * 1000;
    const result = await service.evaluateSession('session-active', now);

    expect(result.compacted).toBe(false);
    expect(result.reason).toBe('not-idle');
  });

  it('returns below-token-floor when messages are short even if idle', async () => {
    const service = new IdleCompactionService({ idleTtlMs: 1000, minTokensFloor: 10000 }, eventBus);
    service.touchSession('session-short', [{ role: 'user', content: 'hello' }], 1000);

    const now = 5000;
    const result = await service.evaluateSession('session-short', now);

    expect(result.compacted).toBe(false);
    expect(result.reason).toBe('below-token-floor');
  });

  it('compacts session and emits agent.session.compacted when idle threshold is exceeded', async () => {
    const service = new IdleCompactionService({ idleTtlMs: 1000, minTokensFloor: 500 }, eventBus);
    const messages = createLongMessages();
    service.touchSession('session-long', messages, 1000);

    const now = 5000;
    const result = await service.evaluateSession('session-long', now);

    expect(result.compacted).toBe(true);
    expect(result.reason).toBe('compacted');
    expect(result.metrics).toBeDefined();
    expect(eventBus.emit).toHaveBeenCalledWith(
      'agent.session.compacted',
      expect.objectContaining({
        sessionId: 'session-long',
        idleDurationMs: 4000,
      }),
    );
  });

  it('sweeps multiple idle sessions in batch', async () => {
    const service = new IdleCompactionService({ idleTtlMs: 1000, minTokensFloor: 500 }, eventBus);
    service.touchSession('s1', createLongMessages(), 1000);
    service.touchSession('s2', createLongMessages(), 1000);
    service.touchSession('s3', [{ role: 'user', content: 'short' }], 1000);

    const results = await service.sweepIdleSessions(5000);
    expect(results.length).toBe(2);
    expect(results.map((r) => r.sessionId)).toEqual(['s1', 's2']);
  });
});
