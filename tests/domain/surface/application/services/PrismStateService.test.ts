import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import {
  PrismStateService,
  type PrismRuntimeStateBusDispatcher,
} from '../../../../../src/domain/surface/application/services/PrismStateService.js';
import {
  PRISM_STATE_CHANNEL,
  type PrismMessageSender,
} from '../../../../../src/domain/surface/application/contracts/IPrismStateBridge.js';
import { SurfaceWidgetStore } from '../../../../../src/domain/surface/widgets/SurfaceWidgetStore.js';
import type {
  AgentRunRuntimeEventBus,
  AgentRunRuntimeEventType,
} from '../../../../../src/domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import { ServiceRegistry } from '../../../../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../../src/bootstrap/ServiceTokens.js';
import { registerSurfaceRuntimeFactories } from '../../../../../src/bootstrap/surfaceRuntimeFactories.js';

describe('PrismStateService - Secure State Bridge & Runtime Bus Integration', () => {
  let widgetStore: SurfaceWidgetStore;
  let mockEventBus: AgentRunRuntimeEventBus;
  let emittedEvents: Array<{ type: AgentRunRuntimeEventType; payload: Record<string, unknown> | undefined }>;
  let mockStateBusDispatcher: PrismRuntimeStateBusDispatcher;
  let dispatchedActions: Array<{ domain: string; action: string; payload?: Record<string, unknown>; source?: string }>;
  let service: PrismStateService;

  beforeEach(() => {
    PrismStateService.resetInstance();
    widgetStore = new SurfaceWidgetStore({ dbPath: ':memory:' });
    emittedEvents = [];
    dispatchedActions = [];

    mockEventBus = {
      emit: jest.fn(async (type: AgentRunRuntimeEventType, payload?: Record<string, unknown>) => {
        emittedEvents.push({ type, payload });
      }) as any,
    };

    mockStateBusDispatcher = {
      dispatch: jest.fn(async (action) => {
        dispatchedActions.push(action);
      }),
    };

    service = new PrismStateService({
      widgetStore,
      eventBus: mockEventBus,
      stateBusDispatcher: mockStateBusDispatcher,
      maxMutationsPerWindow: 10,
      rateLimitWindowMs: 5000,
    });
  });

  afterEach(() => {
    service.dispose();
    widgetStore.close();
    PrismStateService.resetInstance();
  });

  it('handles inbound postMessage set and emits agent.widget.state on the event bus', async () => {
    const sentMessages: unknown[] = [];
    const mockSender: PrismMessageSender = {
      postMessage: (msg) => { sentMessages.push(msg); },
    };

    const result = await service.handlePostMessage(
      {
        channel: PRISM_STATE_CHANNEL,
        type: 'set',
        widgetId: 'chart-1',
        sessionId: 'session-42',
        tenantId: 'tenant-acme',
        state: { selectedMetric: 'cpu', threshold: 85 },
        userActivation: true,
      },
      mockSender,
    );

    expect(result.success).toBe(true);
    expect(result.code).toBe('STATE_SET_SUCCESS');

    // 1. Sender receives outbound state_update message
    expect(sentMessages).toHaveLength(1);
    const outbound = sentMessages[0] as any;
    expect(outbound.channel).toBe(PRISM_STATE_CHANNEL);
    expect(outbound.type).toBe('state_update');
    expect(outbound.widgetId).toBe('chart-1');
    expect(outbound.tenantId).toBe('tenant-acme');
    expect(outbound.version).toBe(1);
    expect(outbound.state).toEqual({ selectedMetric: 'cpu', threshold: 85 });

    // 2. Canonical event bus received 'agent.widget.state_changed' and 'agent.widget.state'
    expect(mockEventBus.emit).toHaveBeenCalledTimes(2);
    expect(emittedEvents).toHaveLength(2);
    expect(emittedEvents[0].type).toBe('agent.widget.state_changed');
    expect(emittedEvents[0].payload?.widgetId).toBe('chart-1');
    expect(emittedEvents[0].payload?.sessionId).toBe('session-42');
    expect(emittedEvents[0].payload?.tenantId).toBe('tenant-acme');
    expect(emittedEvents[0].payload?.version).toBe(1);
    expect(emittedEvents[1].type).toBe('agent.widget.state');
    expect(emittedEvents[1].payload?.widgetId).toBe('chart-1');

    // 3. Runtime State Bus received dispatched domain event
    expect(mockStateBusDispatcher.dispatch).toHaveBeenCalledTimes(1);
    expect(dispatchedActions[0]).toEqual({
      domain: 'surface',
      action: 'widget.state.update',
      payload: {
        widgetId: 'chart-1',
        sessionId: 'session-42',
        tenantId: 'tenant-acme',
        version: 1,
        state: { selectedMetric: 'cpu', threshold: 85 },
      },
      source: 'prism-state-bridge',
    });
  });

  it('rejects postMessage set and patch when userActivation is missing', async () => {
    const setResult = await service.handlePostMessage({
      channel: PRISM_STATE_CHANNEL,
      type: 'set',
      widgetId: 'spam-widget',
      sessionId: 'sess-1',
      state: { flooded: true },
      // userActivation: false/missing
    });
    expect(setResult.success).toBe(false);
    expect(setResult.code).toBe('SECURITY_HUMAN_INTERACTION_REQUIRED');

    const patchResult = await service.handlePostMessage({
      channel: PRISM_STATE_CHANNEL,
      type: 'patch',
      widgetId: 'spam-widget',
      sessionId: 'sess-1',
      patch: { flooded: true },
      // userActivation: false/missing
    });
    expect(patchResult.success).toBe(false);
    expect(patchResult.code).toBe('SECURITY_HUMAN_INTERACTION_REQUIRED');
  });

  it('handles inbound patch and delivers real-time updates to local and remote subscribers', async () => {
    // Seed initial state
    await service.setState({
      widgetId: 'table-grid',
      sessionId: 'session-10',
      state: { page: 1, pageSize: 20, sort: 'asc' },
    });

    // Setup local subscriber
    const localUpdates: any[] = [];
    const unsubscribeLocal = service.subscribeToWidget('table-grid', 'session-10', (record) => {
      localUpdates.push(record);
    });

    // Setup remote subscriber
    const remoteUpdates: any[] = [];
    const mockRemoteSender: PrismMessageSender = {
      postMessage: (msg) => { remoteUpdates.push(msg); },
    };
    await service.handlePostMessage(
      {
        channel: PRISM_STATE_CHANNEL,
        type: 'subscribe',
        widgetId: 'table-grid',
        sessionId: 'session-10',
      },
      mockRemoteSender,
    );
    // Remote gets current state on subscription
    expect(remoteUpdates).toHaveLength(1);
    expect(remoteUpdates[0].version).toBe(1);

    // Execute patch via postMessage
    const patchResult = await service.handlePostMessage({
      channel: PRISM_STATE_CHANNEL,
      type: 'patch',
      widgetId: 'table-grid',
      sessionId: 'session-10',
      patch: { page: 2 },
      userActivation: true,
    });

    expect(patchResult.success).toBe(true);

    // Local subscriber received updated state
    expect(localUpdates).toHaveLength(1);
    expect(localUpdates[0].version).toBe(2);
    expect(localUpdates[0].state).toEqual({ page: 2, pageSize: 20, sort: 'asc' });

    // Remote subscriber received updated state
    expect(remoteUpdates).toHaveLength(2);
    expect(remoteUpdates[1].version).toBe(2);
    expect(remoteUpdates[1].state.page).toBe(2);

    unsubscribeLocal();
  });

  it('handles postMessage get accurately', async () => {
    await service.setState({
      widgetId: 'widget-query',
      sessionId: 'sess-q',
      state: { query: 'SELECT 1' },
    });

    const replies: any[] = [];
    const sender: PrismMessageSender = {
      postMessage: (msg) => { replies.push(msg); },
    };

    const res = await service.handlePostMessage(
      {
        channel: PRISM_STATE_CHANNEL,
        type: 'get',
        widgetId: 'widget-query',
        sessionId: 'sess-q',
      },
      sender,
    );

    expect(res.success).toBe(true);
    expect(replies[0].state).toEqual({ query: 'SELECT 1' });
    expect(replies[0].version).toBe(1);
  });

  it('enforces rate limiting when rapid state mutations exceed threshold', async () => {
    const widgetId = 'rate-limited-widget';
    const sessionId = 'session-burst';

    // Max is 10 per window
    for (let i = 0; i < 10; i++) {
      await service.setState({
        widgetId,
        sessionId,
        state: { count: i },
      });
    }

    // 11th call within window throws rate limit error
    await expect(
      service.setState({
        widgetId,
        sessionId,
        state: { count: 11 },
      }),
    ).rejects.toThrow(/Rate limit exceeded/);
  });

  it('is resolved via ServiceTokens.PrismStateService in IoC container and dispatches over runtime buses', async () => {
    PrismStateService.resetInstance();
    const processedMessages: Array<Record<string, unknown>> = [];
    const mockCoreOrchestrator = {
      processMessage: jest.fn(async (msg: Record<string, unknown>) => {
        processedMessages.push(msg);
      }),
    };
    ServiceRegistry.register(ServiceTokens.CoreOrchestrator, mockCoreOrchestrator as any);

    const emittedRuntimeEvents: Array<{ type: string; payload?: Record<string, unknown> }> = [];
    const mockBus: AgentRunRuntimeEventBus = {
      emit: jest.fn(async (type, payload) => {
        emittedRuntimeEvents.push({ type, payload });
      }),
    };
    ServiceRegistry.register(ServiceTokens.AgentRunRuntimeEventBus, mockBus);

    const mockDeps: any = {
      foundation: {
        taskManager: {},
        logRepo: {},
        runtimeToolCatalogService: {},
      },
      botGateway: {
        getSurfaceTaskDispatcher: () => ({}),
        getPermissionService: () => ({}),
      },
    };

    registerSurfaceRuntimeFactories(mockDeps);

    expect(ServiceRegistry.has(ServiceTokens.PrismStateService)).toBe(true);
    const resolved = ServiceRegistry.get(ServiceTokens.PrismStateService);
    expect(resolved).toBeDefined();
    expect(typeof resolved.getState).toBe('function');
    expect(typeof resolved.handlePostMessage).toBe('function');

    expect(ServiceRegistry.has(ServiceTokens.WidgetStateBridgeService)).toBe(true);
    const widgetBridgeResolved = ServiceRegistry.get(ServiceTokens.WidgetStateBridgeService);
    expect(widgetBridgeResolved).toBeDefined();
    expect(widgetBridgeResolved).toBe(resolved);

    // 1. Verify mutation triggers event on AgentRunRuntimeEventBus
    await resolved.setState({
      widgetId: 'ioc-widget-1',
      sessionId: 'session-ioc',
      state: { key: 'val' },
    });

    expect(emittedRuntimeEvents.some((e) => e.type === 'agent.widget.state')).toBe(true);

    // 2. Verify onAction and onPrompt forward to CoreOrchestrator
    const postResult = await resolved.handlePostMessage({
      channel: PRISM_STATE_CHANNEL,
      type: 'prompt',
      widgetId: 'ioc-widget-1',
      sessionId: 'session-ioc',
      text: 'Hello from widget',
      userActivation: true,
    });
    expect(postResult.success).toBe(true);
    expect(processedMessages.some((m) => m.rawText === 'Hello from widget')).toBe(true);

    const actionResult = await resolved.handlePostMessage({
      channel: PRISM_STATE_CHANNEL,
      type: 'action',
      widgetId: 'ioc-widget-1',
      sessionId: 'session-ioc',
      action: 'submit-filter',
      payload: { filter: 'active' },
      userActivation: true,
    });
    expect(actionResult.success).toBe(true);
    expect(processedMessages.some((m) => typeof m.rawText === 'string' && m.rawText.includes('submit-filter'))).toBe(true);
  });

  it('supports session lifecycle destruction via deleteSessionStates', async () => {
    await service.setState({
      widgetId: 'w1',
      sessionId: 'sess-to-delete',
      state: { a: 1 },
    });
    await service.setState({
      widgetId: 'w2',
      sessionId: 'sess-to-delete',
      state: { b: 2 },
    });
    await service.setState({
      widgetId: 'w3',
      sessionId: 'other-sess',
      state: { c: 3 },
    });

    const deleted = await service.deleteSessionStates('sess-to-delete');
    expect(deleted).toBe(2);

    expect(await service.getState('w1', 'sess-to-delete')).toBeNull();
    expect(await service.getState('w2', 'sess-to-delete')).toBeNull();
    expect(await service.getState('w3', 'other-sess')).not.toBeNull();
  });
});

