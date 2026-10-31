import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import {
  PrismStateService,
} from '../../../../../src/domain/surface/application/services/PrismStateService.js';
import {
  PRISM_STATE_CHANNEL,
  type PrismMessageSender,
  type PrismOutboundMessage,
} from '../../../../../src/domain/surface/application/contracts/IPrismStateBridge.js';
import { SurfaceWidgetStore } from '../../../../../src/domain/surface/widgets/SurfaceWidgetStore.js';
import { GenerativeUIReliabilityService } from '../../../../../src/domain/surface/application/services/GenerativeUIReliabilityService.js';
import type {
  AgentRunRuntimeEventBus,
} from '../../../../../src/domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';

describe('PrismStateService - Frente 1: Client Runtime Error Self-Healing Loop', () => {
  let widgetStore: SurfaceWidgetStore;
  let reliabilityService: GenerativeUIReliabilityService;
  let mockEventBus: AgentRunRuntimeEventBus;
  let emittedEvents: Array<{ type: string; payload: unknown }>;
  let service: PrismStateService;

  beforeEach(() => {
    PrismStateService.resetInstance();
    widgetStore = new SurfaceWidgetStore({ dbPath: ':memory:' });
    reliabilityService = new GenerativeUIReliabilityService();
    reliabilityService.reset();
    emittedEvents = [];

    mockEventBus = {
      emit: jest.fn(async (type: string, payload: unknown) => {
        emittedEvents.push({ type, payload });
      }),
    } as unknown as AgentRunRuntimeEventBus;

    service = new PrismStateService({
      widgetStore,
      eventBus: mockEventBus,
      reliabilityService,
    });
  });

  afterEach(() => {
    service.dispose();
    widgetStore.close();
    PrismStateService.resetInstance();
  });

  it('captures client_error, updates telemetry, dispatches runtime event, and proposes self-healing', async () => {
    // 1. Seed a widget state that has structured report data
    await service.setState({
      widgetId: 'w-crashed-chart',
      sessionId: 'sess-crash',
      state: {
        report: { cpu: 85, memory: 60 },
        title: 'System Telemetry',
      },
    });

    const sentResponses: PrismOutboundMessage[] = [];
    const mockSender: PrismMessageSender = {
      postMessage: (msg) => { sentResponses.push(msg as PrismOutboundMessage); },
    };

    // 2. Dispatch client runtime crash from sandboxed iframe
    const result = await service.handlePostMessage(
      {
        channel: PRISM_STATE_CHANNEL,
        type: 'client_error',
        widgetId: 'w-crashed-chart',
        sessionId: 'sess-crash',
        errorType: 'runtime_error',
        message: 'Uncaught ReferenceError: Chart is not defined',
        line: 42,
        column: 15,
      },
      mockSender,
    );

    expect(result.success).toBe(true);
    expect(result.code).toBe('CLIENT_ERROR_HANDLED');

    // 3. Verify telemetry recorded the failure
    const health = reliabilityService.getHealthSummary();
    expect(health.failedRenders).toBe(1);
    expect(health.failuresByType.render_error).toBe(1);

    // 4. Verify runtime event bus dispatched agent.widget.error
    expect(emittedEvents.some((e) => e.type === 'agent.widget.error')).toBe(true);
    const errorEvent = emittedEvents.find((e) => e.type === 'agent.widget.error');
    expect((errorEvent?.payload as any)?.message).toContain('ReferenceError');

    // 5. Verify proactive self-healing response sent to iframe
    expect(sentResponses).toHaveLength(1);
    const healingMsg = sentResponses[0];
    expect(healingMsg.type).toBe('self_healing');
    if (healingMsg.type === 'self_healing') {
      expect(healingMsg.action).toBe('morph_template');
      expect(healingMsg.suggestedTemplate).toBe('card-view');
    }
  });

  it('suggests reload when widget state lacks structured report fallback data', async () => {
    const sentResponses: PrismOutboundMessage[] = [];
    const mockSender: PrismMessageSender = {
      postMessage: (msg) => { sentResponses.push(msg as PrismOutboundMessage); },
    };

    const result = await service.handlePostMessage(
      {
        channel: PRISM_STATE_CHANNEL,
        type: 'client_error',
        widgetId: 'w-unseeded',
        sessionId: 'sess-plain',
        errorType: 'unhandled_rejection',
        message: 'Promise rejected with network timeout',
      },
      mockSender,
    );

    expect(result.success).toBe(true);
    expect(sentResponses).toHaveLength(1);
    const healingMsg = sentResponses[0];
    if (healingMsg.type === 'self_healing') {
      expect(healingMsg.action).toBe('reload');
    }
  });
});
