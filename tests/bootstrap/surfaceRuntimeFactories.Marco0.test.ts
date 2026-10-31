import { ServiceRegistry } from '../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../src/bootstrap/ServiceTokens.js';
import { registerSurfaceRuntimeFactories } from '../../src/bootstrap/surfaceRuntimeFactories.js';
import { ChatWidgetStreamingService } from '../../src/domain/surface/application/services/ChatWidgetStreamingService.js';
import { IdleCompactionService } from '../../src/domain/execution/application/services/IdleCompactionService.js';
import { NestedSessionReporter } from '../../src/domain/execution/application/services/NestedSessionReporter.js';
import type { AgentRunRuntimeEventBus, AgentRunRuntimeEventType } from '../../src/domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import type { BootstrapFoundation } from '../../src/bootstrap/bootstrapTypes.js';

describe('Marco 0: IoC Foundation & Pure Injection of EventBus', () => {
  let mockEventBus: AgentRunRuntimeEventBus;
  let emittedEvents: Array<{ type: AgentRunRuntimeEventType; payload?: Record<string, unknown> }>;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    ServiceRegistry.resetForTests();
    emittedEvents = [];

    mockEventBus = {
      emit: jest.fn(async (type, payload) => {
        emittedEvents.push({ type, payload });
      }),
      subscribe: jest.fn(() => () => {}),
      snapshot: jest.fn(() => ({ listenerCount: 0 })),
    };

    // Register our controlled test event bus in the container
    ServiceRegistry.register(ServiceTokens.AgentRunRuntimeEventBus, mockEventBus);

    // Call factory registrations
    const mockBotGateway = {
      id: 'test-gateway',
      getExecutionController: () => ({}),
      getOpsController: () => ({}),
    } as any;

    const mockFoundation = {} as BootstrapFoundation;

    registerSurfaceRuntimeFactories({
      foundation: mockFoundation,
      botGateway: mockBotGateway,
    });
  });

  afterEach(() => {
    ServiceRegistry.resetForTests();
  });

  it('resolves ChatWidgetStreamingService with injected AgentRunRuntimeEventBus and emits via pure IoC', async () => {
    expect(ServiceRegistry.has(ServiceTokens.ChatWidgetStreamingService)).toBe(true);
    const streamingService = ServiceRegistry.get(ServiceTokens.ChatWidgetStreamingService);

    expect(streamingService).toBeInstanceOf(ChatWidgetStreamingService);

    // Test emission using the injected event bus (without explicitly passing bus)
    await streamingService.emitStream({
      widgetId: 'widget_ioc_1',
      initialHeight: 200,
      html: '<div>Hello IoC</div>',
    });

    expect(mockEventBus.emit).toHaveBeenCalled();
    expect(emittedEvents.some((e) => e.type === 'agent.widget.stream')).toBe(true);
    const htmlChunk = emittedEvents.find((e) => (e.payload as any)?.channel === 'html');
    expect((htmlChunk?.payload as any)?.content).toBe('<div>Hello IoC</div>');
  });

  it('resolves IdleCompactionService with injected AgentRunRuntimeEventBus and emits on session compaction', async () => {
    expect(ServiceRegistry.has(ServiceTokens.IdleCompactionService)).toBe(true);
    const idleService = ServiceRegistry.get(ServiceTokens.IdleCompactionService);

    expect(idleService).toBeInstanceOf(IdleCompactionService);

    // Track a session and compact
    const messages = Array.from({ length: 60 }, (_, i) => ({
      role: 'user' as const,
      content: `Message ${i} with substantial token payload to trigger compaction above threshold. `.repeat(10),
    }));

    idleService.touchSession('session-test-ioc', messages, Date.now() - 4000000);
    const result = await idleService.evaluateSession('session-test-ioc', Date.now(), {
      idleTtlMs: 1000,
      minTokensFloor: 100,
    });

    expect(result.compacted).toBe(true);
    expect(mockEventBus.emit).toHaveBeenCalledWith(
      'agent.session.compacted',
      expect.objectContaining({ sessionId: 'session-test-ioc' }),
    );
  });

  it('resolves NestedSessionReporter with injected AgentRunRuntimeEventBus and emits subsession report', async () => {
    expect(ServiceRegistry.has(ServiceTokens.NestedSessionReporter)).toBe(true);
    const reporter = ServiceRegistry.get(ServiceTokens.NestedSessionReporter);

    expect(reporter).toBeInstanceOf(NestedSessionReporter);

    const report = await reporter.reportOutcome({
      parentSessionId: 'parent-123',
      childSessionId: 'child-456',
      subagentRole: 'codebase-researcher',
      taskDescription: 'Inspect repository structure',
      status: 'completed',
      summary: 'Inspected 4 files successfully',
      changedFiles: ['file1.ts', 'file2.ts'],
      startedAt: Date.now() - 5000,
    });

    expect(report.parentSessionId).toBe('parent-123');
    expect(mockEventBus.emit).toHaveBeenCalledWith(
      'agent.subsession.reported',
      expect.objectContaining({ parentSessionId: 'parent-123', childSessionId: 'child-456' }),
    );
  });
});
