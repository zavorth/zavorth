import { CentralChannelRuntimeService, type CentralAgentOrchestratorPort } from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeService.js';
import { type CentralDecisionSpinePort } from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelApprovalResolver.js';
import type {
  CanonicalChannelEvent,
  CanonicalApprovalIntent,
} from '../../../src/domain/channels/infrastructure/channel-core/CentralChannelRuntimeContract.js';
import { ActorSqliteStore } from '../../../src/infrastructure/actors/ActorSqliteStore.js';
import { ActorRegistryService } from '../../../src/application/actors/ActorRegistryService.js';
import { ActorAccessService } from '../../../src/application/actors/ActorAccessService.js';
import { TriggerPolicyService } from '../../../src/application/actors/TriggerPolicyService.js';
import { ActorCommandDispatcher } from '../../../src/application/actors/ActorCommandDispatcher.js';
import { CouponService } from '../../../src/application/actors/CouponService.js';
import { clearSessionLocale } from '../../../src/i18n/localization/session-locale.js';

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

  describe('Zavorth Casa Actor & Policy Integration', () => {
    let store: ActorSqliteStore;
    let registry: ActorRegistryService;
    let access: ActorAccessService;
    let triggers: TriggerPolicyService;

    beforeEach(() => {
      store = new ActorSqliteStore({ dbPath: ':memory:' });
      registry = new ActorRegistryService(store);
      access = new ActorAccessService(registry, store);
      triggers = new TriggerPolicyService();
    });

    afterEach(() => {
      store.close();
    });

    it('resolves and registers canonical actor from channel event', async () => {
      const runtime = new CentralChannelRuntimeService({
        actorRegistry: registry,
        actorAccessService: access,
        triggerPolicyService: triggers,
      });

      const event = buildCanonicalEvent('Hello', 'chat-casa-1');
      const resolved = await runtime.resolveActor(event);

      expect(resolved.actorId).toMatch(/^act_/);
      expect(resolved.surface).toBe('telegram');
      expect(resolved.channelUserId).toBe('tg-99');
      expect(resolved.roles).toEqual(['guest']);

      const storedActor = registry.getActorById(resolved.actorId);
      expect(storedActor).not.toBeNull();
      expect(storedActor?.platformActorRef).toBe('tg-99');
    });

    it('rejects blocked actor before dispatching to orchestrator', async () => {
      const mockOrchestrator: CentralAgentOrchestratorPort = {
        processMessage: jest.fn(),
      };

      registry.resolveOrCreateActor({
        surface: 'telegram',
        platformActorRef: 'tg-99',
      });
      store.addToBlocklist({
        platformActorRef: 'tg-99',
        reason: 'Malicious intent detected',
        blockedAt: new Date().toISOString(),
      });

      const runtime = new CentralChannelRuntimeService({
        orchestrator: mockOrchestrator,
        actorRegistry: registry,
        actorAccessService: access,
        triggerPolicyService: triggers,
      });

      const event = buildCanonicalEvent('@zavorth Malicious command');
      const result = await runtime.receiveCanonicalEvent(event);

      expect(result.handled).toBe(false);
      expect(result.status).toBe('skipped');
      expect(result.error).toContain('blocked');
      expect(mockOrchestrator.processMessage).not.toHaveBeenCalled();
    });

    it('evaluates triggers and strips trigger prefix before agent dispatch', async () => {
      const mockOrchestrator: CentralAgentOrchestratorPort = {
        processMessage: jest.fn().mockResolvedValue({
          text: 'Acknowledged',
        }),
      };

      triggers.setSurfaceDefaultPolicy('telegram', {
        mode: 'custom',
        triggers: ['!z', '@zavorth'],
        position: 'prefix',
        caseSensitive: false,
        stripTrigger: true,
        applyEveryMessage: true,
      });

      const runtime = new CentralChannelRuntimeService({
        orchestrator: mockOrchestrator,
        actorRegistry: registry,
        actorAccessService: access,
        triggerPolicyService: triggers,
      });

      // 1. Message without trigger -> skipped
      const ignoredEvent = buildCanonicalEvent('Just random chat');
      const ignoredResult = await runtime.receiveCanonicalEvent(ignoredEvent);
      expect(ignoredResult.handled).toBe(false);
      expect(ignoredResult.status).toBe('skipped');
      expect(mockOrchestrator.processMessage).not.toHaveBeenCalled();

      // 2. Message with trigger -> processed with stripped trigger
      const triggeredEvent = buildCanonicalEvent('!z what is the time?');
      const triggeredResult = await runtime.receiveCanonicalEvent(triggeredEvent);
      expect(triggeredResult.handled).toBe(true);
      expect(triggeredResult.status).toBe('success');
      expect(mockOrchestrator.processMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          text: 'what is the time?',
        }),
      );
    });

    it('intercepts /menu command deterministically without calling orchestrator', async () => {
      const mockOrchestrator: CentralAgentOrchestratorPort = {
        processMessage: jest.fn(),
      };

      const couponService = new CouponService(store, registry);
      const commandDispatcher = new ActorCommandDispatcher(registry, couponService, store);

      triggers.setSurfaceDefaultPolicy('telegram', {
        mode: 'custom',
        triggers: ['!z'],
        position: 'prefix',
        caseSensitive: false,
        stripTrigger: true,
        applyEveryMessage: true,
      });

      const runtime = new CentralChannelRuntimeService({
        orchestrator: mockOrchestrator,
        actorRegistry: registry,
        actorAccessService: access,
        triggerPolicyService: triggers,
        actorCommandDispatcher: commandDispatcher,
      });

      const menuEvent = buildCanonicalEvent('!z /menu', 'chat-menu-1');
      const result = await runtime.receiveCanonicalEvent(menuEvent);

      expect(result.handled).toBe(true);
      expect(result.status).toBe('success');
      expect(result.response?.surfaceResponse?.title).toContain('Casa Menu');
      expect(result.response?.rendered?.target).toBe('telegram');
      expect(result.response?.rendered?.native).toBeDefined();
      expect(mockOrchestrator.processMessage).not.toHaveBeenCalled();
    });

    it('binds surface locale centrally and localizes the intercepted /redeem reply', async () => {
      const mockOrchestrator: CentralAgentOrchestratorPort = {
        processMessage: jest.fn(),
      };

      const actor = registry.resolveOrCreateActor({
        surface: 'telegram',
        platformActorRef: 'tg-99',
      });

      const couponService = new CouponService(store, registry);
      const commandDispatcher = new ActorCommandDispatcher(registry, couponService, store);

      triggers.setSurfaceDefaultPolicy('telegram', {
        mode: 'custom',
        triggers: ['!z'],
        position: 'prefix',
        caseSensitive: false,
        stripTrigger: true,
        applyEveryMessage: true,
      });

      const runtime = new CentralChannelRuntimeService({
        orchestrator: mockOrchestrator,
        actorRegistry: registry,
        actorAccessService: access,
        triggerPolicyService: triggers,
        actorCommandDispatcher: commandDispatcher,
      });

      const event: CanonicalChannelEvent = {
        ...buildCanonicalEvent('!z /redeem', 'chat-redeem-pt'),
        metadata: { locale: 'pt' },
      };

      try {
        const result = await runtime.receiveCanonicalEvent(event);

        expect(result.handled).toBe(true);
        expect(result.status).toBe('success');
        expect(result.response?.surfaceResponse?.title).toBe('Resgate de Cupom');
        expect(result.response?.surfaceResponse?.summary).toContain('Código do cupom ausente');
        expect(mockOrchestrator.processMessage).not.toHaveBeenCalled();
      } finally {
        clearSessionLocale(actor.actorId);
      }
    });
  });

  describe('Ingress Persona Mentions and Pipelines', () => {
    const mockPersona = {
      id: 'executor',
      name: 'Executor',
      role: 'Worker',
      avatar: 'hammer',
      systemPrompt: 'Execute tasks directly.',
      isolationMode: 'direct' as const,
      passiveInspectionEnabled: false,
      scheduleRoutines: [],
      createdAt: '2026-05-17T00:00:00.000Z',
      updatedAt: '2026-05-17T00:00:00.000Z',
    };

    const mockResearcher = {
      id: 'researcher',
      name: 'Researcher',
      role: 'Auditor',
      avatar: 'microscope',
      systemPrompt: 'Audit code thoroughly.',
      isolationMode: 'direct' as const,
      passiveInspectionEnabled: false,
      scheduleRoutines: [],
      createdAt: '2026-05-17T00:00:00.000Z',
      updatedAt: '2026-05-17T00:00:00.000Z',
    };

    it('routes natural ingress @persona <prompt> to the persona task runner', async () => {
      const mockRegistry = {
        listPersonas: jest.fn(() => [mockPersona]),
        resolveMention: jest.fn((text: string) => ({
          persona: mockPersona,
          strippedPrompt: text.replace(/^@executor\s*/, ''),
        })),
        getPersona: jest.fn((id: string) => (id === 'executor' ? mockPersona : null)),
      };
      const mockRunner = {
        runPersonaTask: jest.fn().mockResolvedValue({
          ok: true,
          output: 'Persona @executor completed migration.',
        }),
      };
      const mockOrchestrator: CentralAgentOrchestratorPort = {
        processMessage: jest.fn(),
      };

      const runtime = new CentralChannelRuntimeService({
        orchestrator: mockOrchestrator,
        personaRegistry: mockRegistry as any,
        personaRunner: mockRunner as any,
      });

      const event = buildCanonicalEvent('@executor run database migration', 'chat-persona-1');
      const result = await runtime.receiveCanonicalEvent(event);

      expect(result.handled).toBe(true);
      expect(result.status).toBe('success');
      expect(result.response?.text).toBe('Persona @executor completed migration.');
      expect(mockRunner.runPersonaTask).toHaveBeenCalledWith(
        expect.objectContaining({
          persona: mockPersona,
          prompt: 'run database migration',
        }),
      );
      expect(mockOrchestrator.processMessage).not.toHaveBeenCalled();
    });

    it('routes natural ingress pipeline @researcher find bugs -> @executor fix to pipeline executor', async () => {
      const mockRegistry = {
        listPersonas: jest.fn(() => [mockResearcher, mockPersona]),
        resolveMention: jest.fn(),
        getPersona: jest.fn((id: string) => {
          if (id === 'researcher') return mockResearcher;
          if (id === 'executor') return mockPersona;
          return null;
        }),
      };
      const mockRunner = {
        runPersonaTask: jest.fn().mockImplementation(async (input: { persona: { id: string }; prompt: string }) => ({
          ok: true,
          output: `Handled by @${input.persona.id}`,
        })),
      };
      const mockOrchestrator: CentralAgentOrchestratorPort = {
        processMessage: jest.fn(),
      };

      const runtime = new CentralChannelRuntimeService({
        orchestrator: mockOrchestrator,
        personaRegistry: mockRegistry as any,
        personaRunner: mockRunner as any,
      });

      const event = buildCanonicalEvent('@researcher audit auth -> @executor apply fix', 'chat-pipeline-1');
      const result = await runtime.receiveCanonicalEvent(event);

      expect(result.handled).toBe(true);
      expect(result.status).toBe('success');
      expect(result.response?.text).toContain('[Pipeline completed: @researcher -> @executor]');
      expect(result.response?.text).toContain('Handled by @executor');
      expect(mockRunner.runPersonaTask).toHaveBeenCalledTimes(2);
      expect(mockOrchestrator.processMessage).not.toHaveBeenCalled();
    });
  });
});
