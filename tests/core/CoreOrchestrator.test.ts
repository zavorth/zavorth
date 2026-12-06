import { CoreOrchestrator } from '../../src/shared/runtime/core/CoreOrchestrator';
import { DiscordSurfacePolicyService } from '../../src/domain/channels/application/DiscordSurfacePolicyService.js';
import { createTestLogRepo } from '../helpers/testLogRepoUtils.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

/**
 * White-box seam: the suites assert on the private preflight pipeline order,
 * so this widens exactly that member and keeps the rest type-checked.
 */
type OrchestratorTestSurface = Omit<CoreOrchestrator, 'buildPreflightPipeline'> & {
  buildPreflightPipeline(): Array<{ id: string; priority: number }>;
};


describe('CoreOrchestrator role-aware broadcasts', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps preflight gate order declarative and stable', () => {
    const logRepo = createTestLogRepo();
    const orchestrator = new CoreOrchestrator(logRepo);

    const pipeline = asPartial<OrchestratorTestSurface>(orchestrator).buildPreflightPipeline();

    expect(pipeline.map((handler) => handler.id)).toEqual([
      'shared-surface-command-api',
      'discord-public-server-gate',
      'unsupported-slash-command-gate',
    ]);
    expect(pipeline.map((handler) => handler.priority)).toEqual([10, 20, 30]);
  });

  it('skips gateways that do not declare support for role-aware broadcast', async () => {
    const logRepo = createTestLogRepo();
    const orchestrator = new CoreOrchestrator(logRepo);
    const roleAwareGateway = { supportsRoleAwareBroadcast: true, broadcast: jest.fn().mockResolvedValue(undefined) };
    const legacyGateway = { broadcast: jest.fn().mockResolvedValue(undefined) };

    orchestrator.registerGateway('telegram', asPartial(roleAwareGateway));
    orchestrator.registerGateway('nostr', asPartial(legacyGateway));

    await orchestrator.broadcast('ola', ['operator']);

    expect(roleAwareGateway.broadcast).toHaveBeenCalledWith('ola', ['operator']);
    expect(legacyGateway.broadcast).not.toHaveBeenCalled();
    expect(logRepo.log).toHaveBeenCalledWith('warn', 'CoreOrchestrator', expect.stringContaining('role'));
  });

  it('treats gateways with recipient resolution as role-aware for broadcasts', async () => {
    const logRepo = createTestLogRepo();
    const orchestrator = new CoreOrchestrator(logRepo);
    const discordGateway = {
      resolveBroadcastRecipients: jest.fn().mockReturnValue(['channel-1']),
      broadcast: jest.fn().mockResolvedValue(undefined),
    };

    orchestrator.registerGateway('discord', asPartial(discordGateway));

    await orchestrator.broadcast('ola discord', ['operator']);

    expect(discordGateway.broadcast).toHaveBeenCalledWith('ola discord', ['operator']);
  });

  it('delegates shared text messages to the shared surface dispatcher', async () => {
    const logRepo = createTestLogRepo();
    const orchestrator = new CoreOrchestrator(
      logRepo,
      new DiscordSurfacePolicyService({
        publicServerMode: false,
        commandExposure: 'operator',
      }),
    );
    const dispatcher = {
      dispatchTaskMessage: jest.fn().mockResolvedValue({ task: { task_id: 'task-1' } }),
    };
    orchestrator.attachSurfaceTaskDispatcher(asPartial(dispatcher));
    orchestrator.registerGateway('discord', asPartial({
      getIdentityHints: () => ({
        linkedBy: 'discord-native-gateway',
        verificationMethod: 'discord-bot-token',
      }),
    }));

    await orchestrator.processMessage({
      platform: 'discord',
      userId: 'discord-user',
      chatId: 'discord:guild:1:channel:2',
      isGroup: true,
      rawText: 'continue a tarefa atual',
      reply: jest.fn().mockResolvedValue(undefined),
      editMessage: jest.fn().mockResolvedValue(undefined),
    });

    expect(dispatcher.dispatchTaskMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        platform: 'discord',
        chatId: 'discord:guild:1:channel:2',
        sourceUserId: 'discord-user',
        text: 'continue a tarefa atual',
        identity: expect.objectContaining({
          linkedBy: 'discord-native-gateway',
          verificationMethod: 'discord-bot-token',
        }),
        composerPayload: null,
        surfacePolicy: expect.objectContaining({
          publicServerMode: false,
          forceApprovalForExecution: false,
        }),
      }),
    );
  });

  it('routes natural multi-surface messages through ZavorthAgentGateway before legacy fallback or dispatcher', async () => {
    const logRepo = createTestLogRepo();
    const surfaceOperationalIntentService = {
      decideResponse: jest.fn().mockResolvedValue({
        schemaVersion: 1,
        mode: 'conversation',
        confidence: 'high',
        reason: 'Respond as normal chat; do not wake the agent runtime.',
        sourceReason: 'conversation-only',
        target: { type: 'none', value: null },
        requestedTools: [],
        responsePath: 'fast-chat',
        shouldCreateArtifact: false,
        shouldShowArtifactInChat: false,
        artifactPolicy: {
          shouldCreateArtifact: false,
          shouldShowArtifactInChat: false,
          reason: 'conversation-response-does-not-create-artifact',
        },
        diagnostics: {
          surface: 'discord',
          shouldExecute: false,
          semantic: false,
        },
      }),
    };
    const orchestrator = new CoreOrchestrator(
      logRepo,
      new DiscordSurfacePolicyService({
        publicServerMode: false,
        commandExposure: 'operator',
      }),
      surfaceOperationalIntentService,
    );
    const reply = jest.fn().mockResolvedValue(undefined);
    const dispatcher = {
      dispatchTaskMessage: jest.fn().mockResolvedValue({ task: { task_id: 'task-should-not-run' } }),
    };
    const unifiedGateway = {
      recordEvent: jest.fn(),
      handleEvent: jest.fn(async (event: { reply: (message: string) => Promise<void>; text: string }) => {
        await event.reply(`Legacy: ${event.text}`);
      }),
    };
    const agentGateway = {
      handle: jest.fn(async (request: { text: string }) => ({
        ok: true,
        run: {
          summary: `Agent summary: ${request.text}`,
        },
        replies: [
          {
            text: `Agent: ${request.text}`,
          },
        ],
      })),
    };
    orchestrator.attachSurfaceTaskDispatcher(asPartial(dispatcher));
    orchestrator.attachUnifiedGatewayAdapter(asPartial(unifiedGateway));
    orchestrator.attachAgentGateway(asPartial(agentGateway));

    await orchestrator.processMessage({
      platform: 'discord',
      userId: 'discord-user',
      chatId: 'discord:dm:42',
      isGroup: false,
      transport: 'text',
      rawText: 'hello, explain the current state',
      reply,
      editMessage: jest.fn().mockResolvedValue(undefined),
    });

    expect(agentGateway.handle).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'discord',
        sessionId: 'discord:dm:42',
        text: 'hello, explain the current state',
        metadata: expect.objectContaining({
          source: 'core-orchestrator',
          platform: 'discord',
          unifiedGatewayAvailable: true,
          unifiedGatewayBypassed: true,
          surfaceTaskDispatcherAvailable: true,
          responseDecision: expect.objectContaining({
            responsePath: 'fast-chat',
          }),
        }),
      }),
      {},
    );
    expect(reply).toHaveBeenCalledWith('Agent: hello, explain the current state');
    expect(unifiedGateway.recordEvent).not.toHaveBeenCalled();
    expect(unifiedGateway.handleEvent).not.toHaveBeenCalled();
    expect(dispatcher.dispatchTaskMessage).not.toHaveBeenCalled();
  });

  it('forwards real inline audio bytes from central ingress to ZavorthAgentGateway', async () => {
    const logRepo = createTestLogRepo();
    const surfaceOperationalIntentService = {
      decideResponse: jest.fn().mockResolvedValue({
        schemaVersion: 1,
        mode: 'conversation',
        confidence: 'high',
        reason: 'Respond as normal chat.',
        sourceReason: 'conversation-only',
        target: { type: 'none', value: null },
        requestedTools: [],
        responsePath: 'fast-chat',
        shouldCreateArtifact: false,
        shouldShowArtifactInChat: false,
        artifactPolicy: {
          shouldCreateArtifact: false,
          shouldShowArtifactInChat: false,
          reason: 'conversation-response-does-not-create-artifact',
        },
        diagnostics: {
          surface: 'web',
          shouldExecute: false,
          semantic: false,
        },
      }),
    };
    const orchestrator = new CoreOrchestrator(
      logRepo,
      new DiscordSurfacePolicyService({
        publicServerMode: false,
        commandExposure: 'operator',
      }),
      surfaceOperationalIntentService,
    );
    const agentGateway = {
      handle: jest.fn(async () => ({
        ok: true,
        run: { summary: 'heard the audio' },
        replies: [{ text: 'I heard the audio.' }],
      })),
    };
    orchestrator.attachAgentGateway(asPartial(agentGateway));

    const audioBytes = {
      mimeType: 'audio/wav',
      data: 'UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAABErAAABAAgAZGF0YQAAAAA=',
    };
    await orchestrator.processMessage({
      platform: 'web',
      userId: 'web-user',
      chatId: 'web:session-1',
      isGroup: false,
      transport: 'text',
      rawText: 'Please listen to the attached audio and respond.',
      inlineData: [audioBytes],
      reply: jest.fn().mockResolvedValue(undefined),
      editMessage: jest.fn().mockResolvedValue(undefined),
    });

    expect(agentGateway.handle).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'web',
        inlineData: [audioBytes],
      }),
      expect.anything(),
    );
  });

  it('wraps execution-intent natural messages in ZavorthAgentGateway before calling SurfaceTaskDispatchService', async () => {
    const logRepo = createTestLogRepo();
    const surfaceOperationalIntentService = {
      decideResponse: jest.fn().mockResolvedValue({
        schemaVersion: 1,
        mode: 'operation',
        confidence: 'high',
        reason: 'Execute through the agent runtime (tool-affordance-detected).',
        sourceReason: 'tool-affordance-detected',
        target: { type: 'folder', value: null },
        requestedTools: ['read_file'],
        responsePath: 'agent-runtime',
        shouldCreateArtifact: false,
        shouldShowArtifactInChat: false,
        artifactPolicy: {
          shouldCreateArtifact: false,
          shouldShowArtifactInChat: false,
          reason: 'operation-without-user-facing-artifact',
        },
        diagnostics: {
          surface: 'slack',
          shouldExecute: true,
          semantic: false,
        },
      }),
    };
    const orchestrator = new CoreOrchestrator(
      logRepo,
      new DiscordSurfacePolicyService(),
      surfaceOperationalIntentService,
    );
    const order: string[] = [];
    const reply = jest.fn().mockResolvedValue(undefined);
    const dispatcher = {
      dispatchTaskMessage: jest.fn(async () => {
        order.push('dispatcher');
        return {
          task: { task_id: 'task-agent-wrapped' },
          parsed: {},
          runtimeUserId: 'slack-user',
          sourceUserId: 'slack-user',
          tenantId: null,
          tenantContext: null,
        };
      }),
    };
    const agentGateway = {
      handle: jest.fn(async (_request: { text: string }, options: {
        executor: (dispatch: unknown) => Promise<{ summary: string; metadata: unknown }>;
      }) => {
        order.push('agent');
        expect(options.executor).toEqual(expect.any(Function));
        const executorResult = await options.executor({
          request: _request,
          run: { id: 'agent-run-core' },
        });
        return {
          ok: true,
          run: {
            summary: executorResult.summary,
            metadata: executorResult.metadata,
          },
          replies: [
            {
              text: 'Agent wrapped dispatch',
            },
          ],
        };
      }),
    };
    orchestrator.attachSurfaceTaskDispatcher(asPartial(dispatcher));
    orchestrator.attachAgentGateway(asPartial(agentGateway));

    await orchestrator.processMessage({
      platform: 'slack',
      userId: 'slack-user',
      chatId: 'slack:channel:ops',
      isGroup: true,
      transport: 'text',
      rawText: 'liste a pasta downloads',
      reply,
      editMessage: jest.fn().mockResolvedValue(undefined),
    });

    expect(order).toEqual(['agent', 'dispatcher']);
    expect(agentGateway.handle).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'slack',
        text: '[slack-user]: liste a pasta downloads',
        requestedTools: ['read_file'],
        metadata: expect.objectContaining({
          surfaceTaskDispatcherDeferred: true,
          participantRoster: expect.stringContaining('slack-user'),
        }),
      }),
      expect.objectContaining({
        executor: expect.any(Function),
      }),
    );
    expect(dispatcher.dispatchTaskMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        platform: 'slack',
        chatId: 'slack:channel:ops',
        text: 'liste a pasta downloads',
        sourceUserId: 'slack-user',
        sessionId: 'slack:channel:ops',
      }),
    );
    expect(reply).toHaveBeenCalledWith('Agent wrapped dispatch');
  });

  it('routes Discord natural conversation through UnifiedGatewayAdapter fallback before the legacy dispatcher', async () => {
    const logRepo = createTestLogRepo();
    const orchestrator = new CoreOrchestrator(
      logRepo,
      new DiscordSurfacePolicyService({
        publicServerMode: false,
        commandExposure: 'operator',
      }),
    );
    const reply = jest.fn().mockResolvedValue(undefined);
    const dispatcher = {
      dispatchTaskMessage: jest.fn().mockResolvedValue({ task: { task_id: 'task-legacy' } }),
    };
    const unifiedGateway = {
      recordEvent: jest.fn(),
      handleEvent: jest.fn(async (event: { reply: (message: string) => Promise<void>; text: string; surface: string }) => {
        await event.reply(`Gateway: ${event.text}`);
        return {
          responseText: `Gateway: ${event.text}`,
          surface: event.surface,
          intentCategory: 'delegated',
          firewallStats: 'test',
          fastModelSuggested: false,
        };
      }),
    };

    orchestrator.attachSurfaceTaskDispatcher(asPartial(dispatcher));
    orchestrator.attachUnifiedGatewayAdapter(asPartial(unifiedGateway));

    await orchestrator.processMessage({
      platform: 'discord',
      userId: 'discord-user',
      chatId: 'discord:dm:42',
      isGroup: false,
      transport: 'text',
      rawText: 'me explique o plano atual',
      reply,
      editMessage: jest.fn().mockResolvedValue(undefined),
    });

    expect(unifiedGateway.handleEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'discord',
        userId: 'discord-user',
        chatId: 'discord:dm:42',
        text: 'me explique o plano atual',
        metadata: expect.objectContaining({
          stage: 'unified-conversation-fallback-v1',
          transport: 'text',
        }),
      }),
    );
    expect(unifiedGateway.recordEvent).not.toHaveBeenCalled();
    expect(reply).toHaveBeenCalledWith('Gateway: me explique o plano atual');
    expect(dispatcher.dispatchTaskMessage).not.toHaveBeenCalled();
  });

  it('passes UnifiedGatewayAdapter replies through the Echo output stage', async () => {
    const logRepo = createTestLogRepo();
    const orchestrator = new CoreOrchestrator(
      logRepo,
      new DiscordSurfacePolicyService({
        publicServerMode: false,
        commandExposure: 'operator',
      }),
    );
    const reply = jest.fn().mockResolvedValue(undefined);
    const outputStage = {
      deliver: jest.fn(async (request: {
        sink: { sendText: (text: string) => Promise<void> };
        text: string;
      }) => {
        await request.sink.sendText(`stage:${request.text}`);
        return { delivered: 'text' };
      }),
    };
    const unifiedGateway = {
      recordEvent: jest.fn(),
      handleEvent: jest.fn(async (event: { reply: (message: string) => Promise<void>; text: string; surface: string }) => {
        await event.reply(`Gateway: ${event.text}`);
        return {
          responseText: `Gateway: ${event.text}`,
          surface: event.surface,
          intentCategory: 'delegated',
          firewallStats: 'test',
          fastModelSuggested: false,
        };
      }),
    };

    orchestrator.attachUnifiedGatewayAdapter(asPartial(unifiedGateway));
    orchestrator.attachEchoOutputStage(asPartial(outputStage));

    await orchestrator.processMessage({
      platform: 'discord',
      userId: 'discord-user',
      chatId: 'discord:dm:42',
      isGroup: false,
      transport: 'text',
      rawText: 'summarize the updates',
      reply,
      editMessage: jest.fn().mockResolvedValue(undefined),
    });

    expect(outputStage.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'discord',
        text: 'Gateway: summarize the updates',
        rawInput: 'summarize the updates',
        requestedBy: 'discord-user',
        sessionId: 'discord:dm:42',
      }),
    );
    expect(reply).toHaveBeenCalledWith('stage:Gateway: summarize the updates');
  });

  it('keeps Discord guild traffic slash-only in public-server mode', async () => {
    const logRepo = createTestLogRepo();
    const reply = jest.fn().mockResolvedValue(undefined);
    const dispatcher = {
      dispatchTaskMessage: jest.fn().mockResolvedValue({ task: { task_id: 'task-1' } }),
    };
    const orchestrator = new CoreOrchestrator(
      logRepo,
      new DiscordSurfacePolicyService({
        publicServerMode: true,
        allowedChannelIds: ['channel-2'],
        commandExposure: 'minimal',
      }),
    );
    orchestrator.attachSurfaceTaskDispatcher(asPartial(dispatcher));

    await orchestrator.processMessage({
      platform: 'discord',
      userId: 'discord-user',
      chatId: 'discord:guild:1:channel:2',
      isGroup: true,
      transport: 'text',
      rawText: '/task continue a tarefa atual',
      reply,
      editMessage: jest.fn().mockResolvedValue(undefined),
    });

    expect(reply).toHaveBeenCalledWith(expect.stringContaining('Zavorth slash commands'));
    expect(dispatcher.dispatchTaskMessage).not.toHaveBeenCalled();
  });

  it('does not advertise operational commands when public Discord users send unsupported text commands', async () => {
    const logRepo = createTestLogRepo();
    const reply = jest.fn().mockResolvedValue(undefined);
    const dispatcher = {
      dispatchTaskMessage: jest.fn().mockResolvedValue({ task: { task_id: 'task-1' } }),
    };
    const orchestrator = new CoreOrchestrator(
      logRepo,
      new DiscordSurfacePolicyService({
        publicServerMode: true,
        allowedChannelIds: ['channel-2'],
        commandExposure: 'minimal',
      }),
    );
    orchestrator.attachSurfaceTaskDispatcher(asPartial(dispatcher));

    await orchestrator.processMessage({
      platform: 'discord',
      userId: 'discord-user',
      chatId: 'discord:guild:1:channel:2',
      isGroup: true,
      transport: 'text',
      rawText: '/perm list',
      reply,
      editMessage: jest.fn().mockResolvedValue(undefined),
    });

    expect(reply).toHaveBeenCalledWith('On public Discord, use Zavorth slash commands in allowed channels.');
    expect(reply).not.toHaveBeenCalledWith(expect.stringContaining('/autorepair'));
    expect(dispatcher.dispatchTaskMessage).not.toHaveBeenCalled();
  });

  it('routes shared operational commands through the shared service before the dispatcher', async () => {
    const logRepo = createTestLogRepo();
    const orchestrator = new CoreOrchestrator(logRepo);
    const dispatcher = {
      dispatchTaskMessage: jest.fn().mockResolvedValue({ task: { task_id: 'task-1' } }),
    };
    const sharedService = {
      maybeHandle: jest.fn().mockResolvedValue(true),
      isSupportedCommand: jest.fn().mockReturnValue(true),
    };

    orchestrator.attachSurfaceTaskDispatcher(asPartial(dispatcher));
    orchestrator.attachSharedSurfaceCommandService(asPartial(sharedService));

    await orchestrator.processMessage({
      platform: 'discord',
      userId: 'discord-user',
      chatId: 'discord:guild:1:channel:2',
      isGroup: true,
      rawText: '/status',
      reply: jest.fn().mockResolvedValue(undefined),
      editMessage: jest.fn().mockResolvedValue(undefined),
    });

    expect(sharedService.maybeHandle).toHaveBeenCalled();
    expect(dispatcher.dispatchTaskMessage).not.toHaveBeenCalled();
  });

  it('routes shared operational commands through the canonical Surface API when available', async () => {
    const logRepo = createTestLogRepo();
    const orchestrator = new CoreOrchestrator(logRepo);
    const reply = jest.fn().mockResolvedValue(undefined);
    const dispatcher = {
      dispatchTaskMessage: jest.fn().mockResolvedValue({ task: { task_id: 'task-1' } }),
    };
    const agentGateway = {
      handle: jest.fn(),
    };
    const surfaceApi = {
      handleCommand: jest.fn(async (input: {
        context: { reply: (message: string) => Promise<void>; rawText: string };
        request: { surface: string; chatId: string | null };
      }) => {
        await input.context.reply(`Boundary ${input.request.surface}: ${input.context.rawText}`);
        return {
          ok: true,
          handled: true,
          status: 'ok',
          summary: 'Handled by canonical core boundary.',
          messages: [`Boundary ${input.request.surface}: ${input.context.rawText}`],
          correlation: {
            traceId: 'trace-core',
            runId: 'run-core',
            sessionId: input.request.chatId,
            approvalId: null,
            artifactId: null,
          },
          error: null,
          metadata: {},
        };
      }),
    };

    orchestrator.attachSurfaceTaskDispatcher(asPartial(dispatcher));
    orchestrator.attachSharedSurfaceCommandService(asPartial(surfaceApi));
    orchestrator.attachAgentGateway(asPartial(agentGateway));

    await orchestrator.processMessage({
      platform: 'discord',
      userId: 'discord-user',
      chatId: 'discord:guild:1:channel:2',
      isGroup: true,
      rawText: '/status',
      reply,
      editMessage: jest.fn().mockResolvedValue(undefined),
    });

    expect(surfaceApi.handleCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        context: expect.objectContaining({
          platform: 'discord',
          rawText: '/status',
        }),
        request: expect.objectContaining({
          surface: 'discord',
          requestedBy: 'discord-user',
        }),
      }),
    );
    expect(reply).toHaveBeenCalledWith('Boundary discord: /status');
    expect(agentGateway.handle).not.toHaveBeenCalled();
    expect(dispatcher.dispatchTaskMessage).not.toHaveBeenCalled();
  });

  it('rejects unsupported slash commands outside the primary gateway', async () => {
    const logRepo = createTestLogRepo();
    const orchestrator = new CoreOrchestrator(logRepo);
    const reply = jest.fn().mockResolvedValue(undefined);
    const agentGateway = {
      handle: jest.fn(),
    };
    orchestrator.attachAgentGateway(asPartial(agentGateway));

    await orchestrator.processMessage({
      platform: 'discord',
      userId: 'discord-user',
      chatId: 'discord:guild:1:channel:2',
      isGroup: true,
      rawText: '/perm list',
      reply,
      editMessage: jest.fn().mockResolvedValue(undefined),
    });

    expect(reply).toHaveBeenCalledWith(expect.stringMatching(/\/autorepair|Command unavailable/i));
    expect(agentGateway.handle).not.toHaveBeenCalled();
  });

  it('notifies reply observers for every delivered output, channel-agnostically', async () => {
    const logRepo = createTestLogRepo();
    const orchestrator = new CoreOrchestrator(logRepo);
    const observed: Array<{ platform: string; text: string }> = [];
    orchestrator.onReply((reply) => observed.push({ platform: reply.platform, text: reply.text }));

    const reply = jest.fn().mockResolvedValue(undefined);
    await orchestrator.processMessage(asPartial({
      platform: 'slack',
      userId: 'user-1',
      chatId: 'chat-1',
      rawText: '/task do a thing',
      reply,
    }));

    expect(observed.length).toBeGreaterThan(0);
    expect(observed.every((entry) => entry.platform === 'slack')).toBe(true);
    expect(reply).toHaveBeenCalled();
  });
});
