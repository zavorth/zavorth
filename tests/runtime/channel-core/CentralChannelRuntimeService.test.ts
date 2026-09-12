import {
  CentralChannelRuntimeService,
  type CentralAgentOrchestratorPort,
  type CentralDecisionSpinePort,
} from '../../../src/runtime/channel-core/CentralChannelRuntimeService.js';
import type {
  CanonicalChannelEvent,
  CanonicalApprovalIntent,
} from '../../../src/runtime/channel-core/CentralChannelRuntimeContract.js';

describe('CentralChannelRuntimeService', () => {
  function buildCanonicalEvent(text: string, chatId: string = 'chat-101'): CanonicalChannelEvent {
    return {
      eventId: 'evt-1',
      channelId: 'telegram',
      surface: 'telegram',
      chatId,
      actor: {
        actorId: 'usr-99',
        channelUserId: 'tg-99',
        surface: 'telegram',
        roles: ['user'],
      },
      message: {
        text,
      },
      timestamp: new Date().toISOString(),
    };
  }

  it('receives canonical event and dispatches to central orchestrator', async () => {
    const mockOrchestrator: CentralAgentOrchestratorPort = {
      processMessage: jest.fn().mockResolvedValue({
        text: 'Agent reply: Hello world',
        actions: ['notify'],
      }),
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: mockOrchestrator,
    });

    const event = buildCanonicalEvent('Hello Zavorth');
    const result = await runtime.receiveCanonicalEvent(event);

    expect(result.handled).toBe(true);
    expect(result.status).toBe('success');
    expect(result.response?.text).toBe('Agent reply: Hello world');
    expect(mockOrchestrator.processMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'Hello Zavorth',
        channelId: 'telegram',
        userId: 'usr-99',
      }),
    );
  });

  it('skips empty messages without calling orchestrator', async () => {
    const mockOrchestrator: CentralAgentOrchestratorPort = {
      processMessage: jest.fn(),
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: mockOrchestrator,
    });

    const event = buildCanonicalEvent('   ');
    const result = await runtime.receiveCanonicalEvent(event);

    expect(result.handled).toBe(false);
    expect(result.status).toBe('skipped');
    expect(mockOrchestrator.processMessage).not.toHaveBeenCalled();
  });

  it('enforces sequential FIFO order per session', async () => {
    const executionOrder: string[] = [];

    const mockOrchestrator: CentralAgentOrchestratorPort = {
      processMessage: jest.fn(async ({ text }: { text: string }) => {
        if (text === 'First') {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        executionOrder.push(text);
        return { text: `Replied ${text}` };
      }),
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: mockOrchestrator,
    });

    const p1 = runtime.receiveCanonicalEvent(buildCanonicalEvent('First', 'session-A'));
    const p2 = runtime.receiveCanonicalEvent(buildCanonicalEvent('Second', 'session-A'));

    await Promise.all([p1, p2]);

    expect(executionOrder).toEqual(['First', 'Second']);
  });

  it('delegates approval resolution to attached decision spine', async () => {
    const mockSpine: CentralDecisionSpinePort = {
      resolveApproval: jest.fn().mockResolvedValue({
        approved: true,
        reason: 'Authorized by operator policy',
      }),
    };

    const runtime = new CentralChannelRuntimeService({
      decisionSpine: mockSpine,
    });

    const intent: CanonicalApprovalIntent = {
      intentId: 'intent-1',
      actionName: 'deploy_service',
      summary: 'Deploy production service',
      requestedBy: {
        actorId: 'admin-1',
        channelUserId: 'tg-admin',
        surface: 'telegram',
        roles: ['admin'],
      },
      riskLevel: 3,
      requiresApproval: true,
    };

    const decision = await runtime.resolveApproval(intent);
    expect(decision.approved).toBe(true);
    expect(decision.reason).toBe('Authorized by operator policy');
  });

  it('resolves canonical actor identity using centralized resolver', async () => {
    const runtime = new CentralChannelRuntimeService();
    const event = buildCanonicalEvent('Test', 'chat-101');

    const actor = await runtime.resolveActor(event);
    expect(actor.actorId).toBe('usr-99');
    expect(actor.surface).toBe('telegram');
  });

  it('registers and manages channel adapters symmetrically as equal I/O plugins', () => {
    const runtime = new CentralChannelRuntimeService();

    const mockTelegramAdapter = {
      platform: 'telegram' as const,
      isStarted: jest.fn().mockReturnValue(true),
      attachCentralChannelRuntime: jest.fn(),
    };

    const mockDiscordAdapter = {
      platform: 'discord' as const,
      isStarted: jest.fn().mockReturnValue(true),
      attachCentralChannelRuntime: jest.fn(),
    };

    const mockWhatsAppAdapter = {
      platform: 'whatsapp' as const,
      isStarted: jest.fn().mockReturnValue(false),
      attachCentralChannelRuntime: jest.fn(),
    };

    runtime.registerChannelAdapter(mockTelegramAdapter);
    runtime.registerChannelAdapter(mockDiscordAdapter);
    runtime.registerChannelAdapter(mockWhatsAppAdapter);

    expect(mockTelegramAdapter.attachCentralChannelRuntime).toHaveBeenCalledWith(runtime);
    expect(mockDiscordAdapter.attachCentralChannelRuntime).toHaveBeenCalledWith(runtime);
    expect(mockWhatsAppAdapter.attachCentralChannelRuntime).toHaveBeenCalledWith(runtime);

    expect(runtime.listChannelAdapters()).toHaveLength(3);
    expect(runtime.getChannelAdapter('telegram')).toBe(mockTelegramAdapter);
    expect(runtime.getChannelAdapter('discord')).toBe(mockDiscordAdapter);
    expect(runtime.getChannelAdapter('whatsapp')).toBe(mockWhatsAppAdapter);
    expect(runtime.getChannelAdapter('unknown')).toBeNull();
  });

  it('renders native inline keyboard for Telegram when actions are provided', async () => {
    const mockOrchestrator: CentralAgentOrchestratorPort = {
      processMessage: jest.fn().mockResolvedValue({
        text: 'Do you approve deployment?',
        actions: ['Approve', 'Deny'],
      }),
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: mockOrchestrator,
    });

    const event: CanonicalChannelEvent = {
      ...buildCanonicalEvent('deploy status', 'chat-tg-1'),
      channelId: 'telegram',
      surface: 'telegram',
    };

    const result = await runtime.receiveCanonicalEvent(event);
    expect(result.handled).toBe(true);
    expect(result.response?.surfaceResponse).toBeDefined();
    expect(result.response?.rendered?.target).toBe('telegram');
    expect(result.response?.rendered?.format).toBe('telegram-text');
    expect(result.response?.rendered?.native).toEqual(
      expect.objectContaining({
        replyMarkup: expect.objectContaining({
          inline_keyboard: expect.any(Array),
        }),
      }),
    );
  });

  it('renders native Discord components and escapes mentions for Discord', async () => {
    const mockOrchestrator: CentralAgentOrchestratorPort = {
      processMessage: jest.fn().mockResolvedValue({
        text: 'Attention @everyone, please choose:',
        actions: ['Option A', 'Option B'],
      }),
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: mockOrchestrator,
    });

    const event: CanonicalChannelEvent = {
      ...buildCanonicalEvent('hello', 'chat-dc-1'),
      channelId: 'discord',
      surface: 'discord',
    };

    const result = await runtime.receiveCanonicalEvent(event);
    expect(result.handled).toBe(true);
    expect(result.response?.rendered?.target).toBe('discord');
    expect(result.response?.rendered?.format).toBe('discord-markdown');
    // Mention must be escaped with zero-width space
    expect(result.response?.rendered?.text).toContain('@\u200beveryone');
    expect(result.response?.rendered?.native).toEqual(
      expect.objectContaining({
        components: expect.any(Array),
      }),
    );
  });

  it('renders clean conversational text fallback for WhatsApp without breaking', async () => {
    const mockOrchestrator: CentralAgentOrchestratorPort = {
      processMessage: jest.fn().mockResolvedValue({
        text: 'Escolha uma opção:',
        actions: ['Confirmar', 'Cancelar'],
      }),
    };

    const runtime = new CentralChannelRuntimeService({
      orchestrator: mockOrchestrator,
    });

    const event: CanonicalChannelEvent = {
      ...buildCanonicalEvent('opções', 'chat-wa-1'),
      channelId: 'whatsapp',
      surface: 'whatsapp',
    };

    const result = await runtime.receiveCanonicalEvent(event);
    expect(result.handled).toBe(true);
    expect(result.response?.rendered?.target).toBe('whatsapp');
    expect(result.response?.rendered?.format).toBe('plain');
    expect(result.response?.rendered?.native).toBeNull();
    // Fallback text converts actions into structured text
    expect(result.response?.rendered?.text).toContain('Confirmar');
    expect(result.response?.rendered?.text).toContain('Cancelar');
  });
});
