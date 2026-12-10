import { SharedSurfaceCommandService } from '../../../src/domain/workspace/application/SharedSurfaceCommandService.js';
import { DiscordSurfacePolicyService } from '../../../src/domain/channels/application/DiscordSurfacePolicyService.js';
import { config } from '../../../src/shared/config/index';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;



describe('SharedSurfaceCommandService', () => {
  const originalProvider = config.llmProvider;
  const originalGeminiProviderSettings = config.providers.gemini;
  const hadGeminiProviderSettings = Object.prototype.hasOwnProperty.call(config.providers, 'gemini');
  const originalOpenAiKey = config.openaiApiKey;
  const originalOpenRouterKey = config.openRouterApiKey;
  const originalTelegramUserRoles = config.telegramUserRoles;
  const originalSelfmodPolicy = config.zavorthSelfmodPolicy;

  afterEach(() => {
    (asPartial(config)).llmProvider = originalProvider;
    if (hadGeminiProviderSettings) {
      config.providers.gemini = originalGeminiProviderSettings;
    } else {
      delete config.providers.gemini;
    }
    (asPartial(config)).openaiApiKey = originalOpenAiKey;
    (asPartial(config)).openRouterApiKey = originalOpenRouterKey;
    (asPartial(config)).telegramUserRoles = originalTelegramUserRoles;
    (asPartial(config)).zavorthSelfmodPolicy = originalSelfmodPolicy;
  });

  it('blocks Discord operational commands for non-owner users', async () => {
    const ctx = {
      platform: 'discord',
      userId: 'discord-user',
      chatId: 'discord:guild:1:channel:2',
      isGroup: true,
      rawText: '/reload force',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const supervisedRuntimeService = {
      summarizeRecentChanges: jest.fn(() => 'changes'),
      requestReload: jest.fn(async () => ({ accepted: true, summary: 'ok', requestId: '1' })),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial(supervisedRuntimeService),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(() => 'status'), run: jest.fn() }),
      discordSurfacePolicyService: new DiscordSurfacePolicyService({
        commandExposure: 'operator',
        ownerUserIds: ['discord-owner'],
      }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('not exposed in this Discord channel'));
    expect(supervisedRuntimeService.requestReload).not.toHaveBeenCalled();
  });

  it('handles /codexremote help through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/codexremote help',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      codexRemoteControlPlaneService: asPartial({
        buildSnapshot: jest.fn(async () => ({
          narrative: {
            headline: 'Codex Remote pronto.',
            operatorSummary: 'Tudo ok.',
            nextAction: 'Abra uma sessao.',
          },
          activeProfile: { id: 'default', label: 'Default Codex' },
          summary: {
            cliReady: true,
            trackedSessions: 1,
            runningSessions: 1,
            readyRemotePaths: 1,
          },
          visibility: {
            mode: 'full-user-visible',
            pendingApprovals: 0,
            note: 'Sem aprovacoes ocultas.',
          },
          remotePaths: [{ id: 'AIGateway' }],
          sessionBroker: {
            telegramSummary: 'Codex Remote no Telegram\n\n/codexremote\n/codexremote sessions',
          },
        })),
      }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('/codexremote sessions'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Visibility: full-user-visible'));
  });

  it('routes /hub through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/hub openrouter',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const hubControlPlaneService = {
      renderReport: jest.fn(() => 'Zavorth Hub + MCP product plane\n\nPostura: attention.'),
      buildSnapshot: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      hubControlPlaneService: asPartial(hubControlPlaneService),
      hubActionService: asPartial({
        execute: jest.fn(async () => {
          const error = new Error('Hub action openrouter not found');
          error.name = 'UnknownActionError';
          throw error;
        }),
      }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(hubControlPlaneService.renderReport).toHaveBeenCalledWith({
      selectedId: 'openrouter',
      query: 'openrouter',
      recommendFor: 'openrouter',
    });
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Zavorth Hub + MCP product plane'));
  });

  it('handles /doctor desktop through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/doctor desktop',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      desktopResourcePlaneService: asPartial({
        inspectLive: jest.fn(async () => ({
          generatedAt: '2026-04-14T14:10:00.000Z',
        })),
        readLatest: jest.fn(),
        renderReport: jest.fn(() => 'Desktop Resource Plane\n\nDocker Desktop em destaque.'),
      }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Desktop Resource Plane'));
  });

  it('handles /mode through the shared surface', async () => {
    const statusCtx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/mode',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const setCtx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/mode operator',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const setProductMode = jest.fn(() => ({
      id: 'operator',
      label: 'Zavorth Operator',
      summary: 'Modo operator.',
      description: 'Operator',
      defaultRuntimeProfile: 'ops',
      runtimeProfile: 'ops',
      profileAligned: true,
      visibleSurfaces: ['chat', 'mesh'],
      hiddenByDefault: [],
      escalationTargets: [],
      commands: {
        show: '/mode',
        set: '/mode <chat|assistant|builder|operator>',
        cliStatus: 'npm run mode:status',
        cliSet: 'npm run mode:use -- <chat|assistant|builder|operator>',
      },
    }));
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      capabilityLifecycleService: asPartial({
        buildSnapshot: jest.fn(),
        buildProductModeSnapshot: jest.fn(() => ({
          id: 'builder',
          label: 'Zavorth Builder',
          summary: 'Modo builder.',
          description: 'Builder',
          defaultRuntimeProfile: 'core',
          runtimeProfile: 'core',
          profileAligned: true,
          visibleSurfaces: ['chat', 'tool-cards'],
          hiddenByDefault: ['companions'],
          escalationTargets: ['operator'],
          commands: {
            show: '/mode',
            set: '/mode <chat|assistant|builder|operator>',
            cliStatus: 'npm run mode:status',
            cliSet: 'npm run mode:use -- <chat|assistant|builder|operator>',
          },
        })),
        setProductMode,
      }),
    });

    const handledStatus = await service.maybeHandle(asPartial(statusCtx));
    const handledSet = await service.maybeHandle(asPartial(setCtx));

    expect(handledStatus).toBe(true);
    expect(handledSet).toBe(true);
    // Status may surface current mode label from lifecycle/desktop plane (EN-canonical).
    const statusText = String(statusCtx.reply.mock.calls[0]?.[0] || '');
    expect(statusText).toMatch(/Zavorth (Builder|Operator|Assistant|Chat)|mode|Mode/i);
    expect(setProductMode).toHaveBeenCalledWith('operator', 'telegram-user');
    expect(String(setCtx.reply.mock.calls[0]?.[0] || '')).toContain('Zavorth Operator');
  });

  it('handles /mode approve through the shared surface', async () => {
    const approveCtx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      channelId: 'session-mode-1',
      threadId: 'session-mode-1',
      isGroup: false,
      rawText: '/mode approve mode-escalation-builder-1 session',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      capabilityLifecycleService: asPartial({
        buildSnapshot: jest.fn(),
        buildProductModeSnapshot: jest.fn(() => ({
          id: 'chat',
          label: 'Zavorth Chat',
          summary: 'Modo chat.',
          description: 'Chat',
          defaultRuntimeProfile: 'core',
          runtimeProfile: 'core',
          profileAligned: true,
          visibleSurfaces: ['chat'],
          hiddenByDefault: ['diffs'],
          escalationTargets: ['assistant', 'builder', 'operator'],
          commands: {
            show: '/mode',
            set: '/mode <chat|assistant|builder|operator>',
            cliStatus: 'npm run mode:status',
            cliSet: 'npm run mode:use -- <chat|assistant|builder|operator>',
          },
        })),
        setProductMode: jest.fn(),
      }),
      modeEscalationService: asPartial({
        buildSnapshot: jest.fn(() => ({
          generatedAt: '2026-04-14T18:00:00.000Z',
          sessionId: 'session-mode-1',
          baseMode: { id: 'chat' },
          effectiveMode: { id: 'chat' },
          status: 'pending',
          activeGrants: [],
          pendingRequest: { id: 'mode-escalation-builder-1' },
          recentRequests: [],
          commands: {
            show: '/mode',
            approve: '/mode approve <requestId> [once|session|host]',
            reject: '/mode reject <requestId>',
            inspect: '/api/web/runtime/mode-escalation?sessionId=:id',
            resolve: '/api/web/runtime/mode-escalation/resolve',
          },
        })),
        resolveRequest: jest.fn(() => ({
          ok: true,
          decision: 'approve',
          request: { fallback: 'Responder conceitualmente.' },
          grant: { targetMode: 'builder', scope: 'session' },
          snapshot: {
            effectiveMode: { id: 'builder' },
          },
          summary: 'Escalonamento aprovado para builder com escopo session.',
        })),
      }),
    });

    const handled = await service.maybeHandle(asPartial(approveCtx));

    expect(handled).toBe(true);
    expect(approveCtx.reply).toHaveBeenCalledWith(expect.stringContaining('Escalonamento aprovado'));
  });

  it('handles /companion list and inspect through the shared surface', async () => {
    const listCtx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/companion list',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const inspectCtx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/companion inspect docker-desktop',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const companionControlService = {
      buildSnapshot: jest.fn(async () => ({
        companions: [{ id: 'docker-desktop', status: 'idle' }],
      })),
      inspectCompanion: jest.fn(async () => ({
        id: 'docker-desktop',
        status: 'idle',
      })),
      executeAction: jest.fn(),
      renderSnapshot: jest.fn(() => 'Companion Control Plane\n\nDocker Desktop ativo e ocioso.'),
      renderCompanion: jest.fn(() => 'Docker Desktop\n\nStatus: idle.'),
      renderActionResult: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      companionControlService: asPartial(companionControlService),
    });

    const handledList = await service.maybeHandle(asPartial(listCtx));
    const handledInspect = await service.maybeHandle(asPartial(inspectCtx));

    expect(handledList).toBe(true);
    expect(handledInspect).toBe(true);
    expect(listCtx.reply).toHaveBeenCalledWith(expect.stringContaining('Companion Control Plane'));
    expect(inspectCtx.reply).toHaveBeenCalledWith(expect.stringContaining('Docker Desktop'));
  });

  it('handles /workspace doctor and optimize preview through the shared surface', async () => {
    const doctorCtx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/workspace doctor',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const optimizeCtx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/workspace optimize zavorthBridge',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const workspaceOptimizerService = {
      buildLoadProfile: jest.fn(async () => ({
        workspaceName: 'Zavorth',
      })),
      renderLoadProfile: jest.fn(() => 'Workspace Doctor: Zavorth'),
      previewOptimization: jest.fn(async () => ({
        preset: { id: 'zavorthBridge', label: 'ZavorthBridge Lean' },
        mutationPlan: { id: 'plan-workspace-1' },
        changedKeys: ['git.autoRepositoryDetection'],
        waitingApproval: true,
        blocked: false,
      })),
      renderPreview: jest.fn(() => 'Workspace Optimize Preview: Zavorth'),
      applyOptimization: jest.fn(),
      renderApplyResult: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      workspaceOptimizerService: asPartial(workspaceOptimizerService),
    });

    const handledDoctor = await service.maybeHandle(asPartial(doctorCtx));
    const handledOptimize = await service.maybeHandle(asPartial(optimizeCtx));

    expect(handledDoctor).toBe(true);
    expect(handledOptimize).toBe(true);
    expect(doctorCtx.reply).toHaveBeenCalledWith(expect.stringContaining('Workspace Doctor'));
    expect(optimizeCtx.reply).toHaveBeenCalledWith(expect.stringContaining('Workspace Optimize Preview'));
  });

  it('handles /companion optimize through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/companion optimize zavorthBridge',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const workspaceOptimizerService = {
      buildLoadProfile: jest.fn(),
      renderLoadProfile: jest.fn(),
      previewOptimization: jest.fn(async () => ({
        preset: { id: 'zavorthBridge', label: 'ZavorthBridge Lean' },
        mutationPlan: { id: 'plan-workspace-1' },
        changedKeys: ['git.autoRepositoryDetection'],
        waitingApproval: true,
        blocked: false,
      })),
      renderPreview: jest.fn(() => 'Workspace Optimize Preview: Zavorth'),
      applyOptimization: jest.fn(),
      renderApplyResult: jest.fn(),
    };
    const companionControlService = {
      buildSnapshot: jest.fn(),
      inspectCompanion: jest.fn(),
      executeAction: jest.fn(),
      renderSnapshot: jest.fn(),
      renderCompanion: jest.fn(),
      renderActionResult: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      workspaceOptimizerService: asPartial(workspaceOptimizerService),
      companionControlService: asPartial(companionControlService),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(workspaceOptimizerService.previewOptimization).toHaveBeenCalledWith(
      expect.objectContaining({
        presetId: 'zavorthbridge',
      }),
    );
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Workspace Optimize Preview'));
  });

  it('handles /enable with a visible resource impact preview', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/enable sandbox once',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      capabilityLifecycleService: asPartial({
        getManifest: jest.fn(() => ({
          id: 'sandbox',
          label: 'Sandbox',
          activationMode: 'sidecar',
          approvalRequired: true,
          estimatedFootprint: { ramIdleMb: 192, diskMb: 1536, processCount: 1, notes: 'Docker sandbox.' },
        })),
        registerCapabilityDemand: jest.fn(() => ({
          capability: { capabilityId: 'sandbox', state: 'provisioning' },
          approval: { capabilityId: 'sandbox' },
        })),
        buildApprovalRequest: jest.fn(),
        enableCapability: jest.fn(),
        disableCapability: jest.fn(),
        markCapabilityState: jest.fn(),
        registerCapabilityUsage: jest.fn(),
      }),
      taskResourcePlannerService: asPartial({
        planCapabilityEnable: jest.fn(async () => ({
          generatedAt: '2026-04-14T16:10:00.000Z',
          taskKind: 'capability',
          intent: 'Habilitar Sandbox',
          heavy: true,
          approvalRequired: true,
          summary: 'Planner detectou sandbox pesada.',
          userFacingSummary: 'Para cumprir isso eu posso precisar de Sandbox.',
          budget: {
            ramMb: 192,
            cpuPercent: 18,
            diskMb: 1536,
            processCount: 1,
            externalExposure: 'local',
            recurring: false,
            companionDependencies: ['wsl', 'docker-desktop'],
            capabilityIds: ['sandbox'],
            fallback: 'Executa no modo local guardado.',
            notes: [],
          },
          capabilityEstimates: [],
          companionEstimates: [],
          warnings: [],
        })),
        renderImpactSummary: jest.fn(() => 'Impacto estimado: Sandbox, WSL e Docker Desktop.'),
        toMutationResourceImpact: jest.fn(() => ({
          ramMb: 192,
          diskMb: 1536,
          processCount: 1,
          externalExposure: 'local',
          recurring: false,
          notes: ['Sandbox pesada.'],
        })),
      }),
      permissionService: asPartial({
        findApprovedRequest: jest.fn(async () => null),
        createRequest: jest.fn(async () => ({
          permission_id: 'perm-1',
          status: 'pending',
        })),
      }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('awaiting approval'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Impacto estimado: Sandbox, WSL e Docker Desktop.'));
  });

  it('executes Hub actions through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/hub sync',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const execute = jest.fn(async () => ({
      actionId: 'platform-sync',
      status: 'completed',
      ok: true,
      summary: 'Remote registry synced by Hub.',
      details: ['Sync ok.'],
      hub: {
        narrative: {
          operatorSummary: 'Hub ready.',
          nextAction: 'Open a ready connector.',
        },
      },
    }));
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      hubControlPlaneService: asPartial({
        renderReport: jest.fn(),
        buildSnapshot: jest.fn(),
      }),
      hubActionService: asPartial({ execute }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(execute).toHaveBeenCalledWith({
      actionId: 'platform-sync',
      requestedBy: 'telegram-user',
      workspace: process.cwd(),
    });
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Remote registry synced by Hub.'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Next step: Open a ready connector.'));
  });

  it('routes /qa through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/qa beta',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const qaControlPlaneService = {
      renderReport: jest.fn(() => 'QA release: QA, budgets e release gates\n\nRelease beta: pronto.'),
      buildSnapshot: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      qaControlPlaneService: asPartial(qaControlPlaneService),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(qaControlPlaneService.renderReport).toHaveBeenCalledWith({ profile: 'beta' });
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('QA release: QA, budgets e release gates'));
  });

  it('starts a Codex Remote session from the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/codexremote start Demo -- continue from step 2',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const execute = jest.fn(async () => ({
      action: { note: 'Sessao iniciada.' },
      session: {
        record: {
          sessionId: 'codex-1',
          title: 'Demo',
          handoffCommand: '/open-session session-web-1',
        },
        operatorSummary: 'Sessao em execucao.',
        tail: { logLines: ['working'] },
      },
    }));
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      codexRemoteActionService: asPartial({ execute }),
      codexRemoteControlPlaneService: asPartial({ buildSnapshot: jest.fn() }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({
        actionId: 'start-session',
        title: 'Demo',
        prompt: 'continue from step 2',
      }),
    );
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Sessao iniciada.'));
  });

  it('surfaces Codex Remote approvals with the Telegram permission keyboard', async () => {
    const keyboard = { inline_keyboard: [[{ text: 'Approve', callback_data: 'perm:approve:abcd1234' }]] };
    const permission = {
      permission_id: 'perm-1',
      status: 'pending',
      executor: 'codex_remote',
      kind: 'session_control',
    };
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/codexremote start Demo -- continue from step 2',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      codexRemoteActionService: asPartial({
        execute: jest.fn(async () => ({
          action: {
            status: 'pending-approval',
            note: 'Acao start-session pendente de aprovacao.',
            permissionId: 'perm-1',
          },
          codexRemote: {
            sessionBroker: {
              telegramSummary: 'Codex Remote no Telegram',
            },
          },
          session: null,
          permission,
        })),
      }),
      codexRemoteControlPlaneService: asPartial({ buildSnapshot: jest.fn() }),
      formatPermissionCreatedMessage: jest.fn(() => 'Permissao criada para o Codex Remote.'),
      buildPermissionKeyboard: jest.fn(() => keyboard),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(
      expect.stringContaining('Permissao criada para o Codex Remote.'),
      expect.objectContaining({
        reply_markup: keyboard,
      }),
    );
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('full-user-visible'), expect.anything());
  });

  it('routes Codex Remote profile creation payloads through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText:
        '/codexremote profile create work -- {"label":"Work Codex","codexHome":"C:\\\\Users\\\\ermys\\\\.codex-work"}',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const execute = jest.fn(async () => ({
      action: { status: 'pending-approval', note: 'Aguardando aprovacao.' },
      session: null,
      permission: {
        permission_id: 'perm-1',
        status: 'pending',
      },
    }));
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      codexRemoteActionService: asPartial({ execute }),
      codexRemoteControlPlaneService: asPartial({ buildSnapshot: jest.fn() }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({
        actionId: 'create-profile',
        profileId: 'work',
        profileLabel: 'Work Codex',
        codexHome: 'C:\\Users\\ermys\\.codex-work',
      }),
    );
  });

  it('does not keyword-route free-text Codex Remote profile switching (agent-first purity)', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: 'Codex, troque o perfil para work-a',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const execute = jest.fn(async () => ({
      action: { note: 'Perfil trocado.' },
      session: null,
      permission: null,
      codexRemote: {
        activeProfile: { label: 'Work A' },
        sessionBroker: { telegramSummary: 'ok' },
      },
    }));
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      codexRemoteActionService: asPartial({ execute }),
      codexRemoteControlPlaneService: asPartial({ buildSnapshot: jest.fn() }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(false);
    expect(execute).not.toHaveBeenCalled();
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it('routes /codexremote profile through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/codexremote profile work-a',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const execute = jest.fn(async () => ({
      action: { note: 'Profile switched.' },
      session: null,
      permission: null,
      codexRemote: {
        activeProfile: { label: 'Work A' },
        sessionBroker: { telegramSummary: 'ok' },
      },
    }));
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      codexRemoteActionService: asPartial({ execute }),
      codexRemoteControlPlaneService: asPartial({ buildSnapshot: jest.fn() }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({
        actionId: 'select-profile',
        profileId: 'work-a',
      }),
    );
  });

  it('does not keyword-route free-text Codex Remote approvals (agent-first purity)', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: 'Codex Remote, aprove a permissao 1d5bb7f7-99ee-4bdd-ad6b-823d23b2d3c1',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const execute = jest.fn(async () => ({
      action: { note: 'Pedido aprovado.' },
      session: null,
      permission: {
        permission_id: '1d5bb7f7-99ee-4bdd-ad6b-823d23b2d3c1',
        status: 'approved',
      },
      codexRemote: {
        activeProfile: { label: 'Default Codex' },
        sessionBroker: { telegramSummary: 'ok' },
      },
    }));
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      codexRemoteActionService: asPartial({ execute }),
      codexRemoteControlPlaneService: asPartial({ buildSnapshot: jest.fn() }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(false);
    expect(execute).not.toHaveBeenCalled();
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it('routes /codexremote approve through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/codexremote approve 1d5bb7f7-99ee-4bdd-ad6b-823d23b2d3c1',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const execute = jest.fn(async () => ({
      action: { note: 'Request approved.' },
      session: null,
      permission: {
        permission_id: '1d5bb7f7-99ee-4bdd-ad6b-823d23b2d3c1',
        status: 'approved',
      },
      codexRemote: {
        activeProfile: { label: 'Default Codex' },
        sessionBroker: { telegramSummary: 'ok' },
      },
    }));
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      codexRemoteActionService: asPartial({ execute }),
      codexRemoteControlPlaneService: asPartial({ buildSnapshot: jest.fn() }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({
        actionId: 'approve-permission',
        permissionId: '1d5bb7f7-99ee-4bdd-ad6b-823d23b2d3c1',
      }),
    );
  });

  it('does not keyword-route free-text Codex Remote approval listing (agent-first purity)', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: 'Codex Remote, mostre as aprovacoes pendentes',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const buildSnapshot = jest.fn(async () => ({
      narrative: {
        headline: 'Codex Remote ativo.',
        operatorSummary: '1 aprovacao pendente.',
        nextAction: 'Revisar approvals.',
      },
      activeProfile: { label: 'Default Codex', id: 'default' },
      summary: { cliReady: true, trackedSessions: 1, runningSessions: 1, readyRemotePaths: 1 },
      visibility: { mode: 'visible', pendingApprovals: 1, note: 'Tudo visivel.' },
      remotePaths: [{ id: 'telegram', label: 'Telegram' }],
      sessionBroker: {
        telegramSummary: 'ok',
        approvals: [
          {
            permissionId: 'perm-123',
            kind: 'shell',
            actionId: 'run-command',
            sessionId: 'codex-demo',
            profileId: 'default',
            reason: 'Executar doctor supervisionado.',
          },
        ],
      },
      profiles: {
        narrative: { headline: '', operatorSummary: '' },
        health: { status: 'healthy', operatorSummary: '' },
        readiness: { status: 'ready', operatorSummary: '' },
      },
    }));
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      codexRemoteActionService: asPartial({ execute: jest.fn() }),
      codexRemoteControlPlaneService: asPartial({ buildSnapshot }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(false);
    expect(buildSnapshot).not.toHaveBeenCalled();
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it('routes /codexremote approvals through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/codexremote approvals',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const buildSnapshot = jest.fn(async () => ({
      narrative: {
        headline: 'Codex Remote active.',
        operatorSummary: '1 pending approval.',
        nextAction: 'Review approvals.',
      },
      activeProfile: { label: 'Default Codex', id: 'default' },
      summary: { cliReady: true, trackedSessions: 1, runningSessions: 1, readyRemotePaths: 1 },
      visibility: { mode: 'visible', pendingApprovals: 1, note: 'Fully visible.' },
      remotePaths: [{ id: 'telegram', label: 'Telegram' }],
      sessionBroker: {
        telegramSummary: 'ok',
        approvals: [
          {
            permissionId: 'perm-123',
            kind: 'shell',
            actionId: 'run-command',
            sessionId: 'codex-demo',
            profileId: 'default',
            reason: 'Run supervised doctor.',
          },
        ],
      },
      profiles: {
        narrative: { headline: '', operatorSummary: '' },
        health: { status: 'healthy', operatorSummary: '' },
        readiness: { status: 'ready', operatorSummary: '' },
      },
    }));
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      codexRemoteActionService: asPartial({ execute: jest.fn() }),
      codexRemoteControlPlaneService: asPartial({ buildSnapshot }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(buildSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        runtimeUserId: 'telegram-user',
      }),
    );
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Codex Remote approvals'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('perm-123'));
  });

  it('does not keyword-route free-text channel onboarding (agent-first purity)', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-setup',
      isGroup: false,
      rawText:
        'I want to connect Zavorth to native Slack. Slack bot token is xoxb-123. Signing secret is shh-456. Apply and validate.',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const buildTurn = jest.fn(async () => ({
      channelId: 'slack',
      mode: 'native',
      assistant: {
        selected: { channelId: 'slack' },
        channels: null,
      },
      extractedEntries: [],
      remainingEnvKeys: [],
      applyResult: null,
      doctorResult: null,
      sendTest: null,
      promotionReady: true,
      naturalReply: 'Slack pronto para continuar.',
    }));
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      naturalChannelSetupTurnService: asPartial({ buildTurn }),
      channelActionService: asPartial({ execute: jest.fn() }),
      integrationHubService: asPartial({
        buildIntegrationSnapshot: jest.fn(() => null),
        renderConnectReport: jest.fn(),
      }),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(false);
    expect(buildTurn).not.toHaveBeenCalled();
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it('does not keyword-route free-text channel config follow-up (agent-first purity)', async () => {
    const buildTurn = jest.fn(async () => ({
      channelId: 'discord',
      mode: 'native',
      assistant: {
        selected: { channelId: 'discord' },
        channels: null,
      },
      extractedEntries: [],
      remainingEnvKeys: [],
      applyResult: null,
      doctorResult: null,
      sendTest: null,
      promotionReady: true,
      naturalReply: 'Discord pronto.',
    }));
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      naturalChannelSetupTurnService: asPartial({ buildTurn }),
      channelActionService: asPartial({ execute: jest.fn() }),
      integrationHubService: asPartial({
        buildIntegrationSnapshot: jest.fn(() => null),
        renderConnectReport: jest.fn(),
      }),
    });
    const firstCtx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-followup',
      isGroup: false,
      rawText: 'Quero conectar o Zavorth no Discord',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const secondCtx = {
      ...firstCtx,
      rawText: 'my discord token is abc123 guild id is 999, apply',
      reply: jest.fn(async () => undefined),
    };

    expect(await service.maybeHandle(asPartial(firstCtx))).toBe(false);
    expect(await service.maybeHandle(asPartial(secondCtx))).toBe(false);
    expect(buildTurn).not.toHaveBeenCalled();
    expect(firstCtx.reply).not.toHaveBeenCalled();
    expect(secondCtx.reply).not.toHaveBeenCalled();
  });

  it('does not keyword-route free-text permission list (agent-first purity)', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: 'mostre as permissoes pendentes',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const permissionService = {
      listRequests: jest.fn(async () => [
        {
          permission_id: 'perm-123',
          status: 'pending',
          executor: 'external_executor',
          kind: 'workspace_access',
          reason: 'Acesso supervisionado ao workspace.',
        },
      ]),
      getRequest: jest.fn(),
      approveRequest: jest.fn(),
      rejectRequest: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      permissionService: asPartial(permissionService),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(false);
    expect(permissionService.listRequests).not.toHaveBeenCalled();
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it('routes /perm list through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/perm list pending',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const permissionService = {
      listRequests: jest.fn(async () => [
        {
          permission_id: 'perm-123',
          status: 'pending',
          executor: 'external_executor',
          kind: 'workspace_access',
          reason: 'Supervised workspace access.',
        },
        {
          permission_id: 'perm-456',
          status: 'pending',
          executor: 'external_executor',
          kind: 'shell',
          reason: 'Run doctor.',
        },
      ]),
      getRequest: jest.fn(),
      approveRequest: jest.fn(),
      rejectRequest: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      permissionService: asPartial(permissionService),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(permissionService.listRequests).toHaveBeenCalledWith('pending', 10);
    // Pending queues render as click-first approval cards, not plain lists.
    const queueReply = String(ctx.reply.mock.calls[0]?.[0] || '');
    expect(queueReply).toContain('Pending approvals (2)');
    expect(queueReply).toContain('perm-123');
  });

  it('applies the leading scope word when approving through /perm', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/perm approve 1 session and keep the note',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const permissionService = {
      listRequests: jest.fn(async () => [
        {
          permission_id: 'perm-123',
          status: 'pending',
          executor: 'shell',
          kind: 'run',
          reason: 'Run doctor.',
        },
      ]),
      getRequest: jest.fn(),
      approveRequest: jest.fn(async (permissionId: string, decidedBy: string | null) => ({
        permission_id: permissionId,
        status: 'approved',
        decided_by: decidedBy,
        executor: 'shell',
        kind: 'run',
        reason: 'Run doctor.',
      })),
      rejectRequest: jest.fn(),
      runPostApprovalEffects: jest.fn(async () => []),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeLastChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      permissionService: asPartial(permissionService),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(permissionService.approveRequest).toHaveBeenCalledWith('perm-123', 'telegram-user', {
      scope: 'session',
      decision_note: 'and keep the note',
    });
  });

  it('does not keyword-route free-text permission approval (agent-first purity)', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: 'aprove a permissao perm-123',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const permission = {
      permission_id: 'perm-123',
      status: 'pending',
      scope: 'once',
      executor: 'external_executor',
      kind: 'workspace_access',
      workspace: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
      requested_value: 'workspace',
      resolved_value: 'workspace',
      requested_by: 'telegram-user',
      decided_by: null,
      decision_note: null,
      reason: 'Acesso supervisionado ao workspace.',
    };
    const permissionService = {
      listRequests: jest.fn(async () => [permission]),
      getRequest: jest.fn(async () => permission),
      approveRequest: jest.fn(async () => ({
        ...permission,
        status: 'approved',
        decided_by: 'telegram-user',
      })),
      rejectRequest: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      permissionService: asPartial(permissionService),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(false);
    expect(permissionService.approveRequest).not.toHaveBeenCalled();
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it('routes /perm approve through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/perm approve perm-123',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const permission = {
      permission_id: 'perm-123',
      status: 'pending',
      scope: 'once',
      executor: 'external_executor',
      kind: 'workspace_access',
      workspace: 'C:\\TESTES DEV\\zavorth-core\\Zavorth',
      requested_value: 'workspace',
      resolved_value: 'workspace',
      requested_by: 'telegram-user',
      decided_by: null,
      decision_note: null,
      reason: 'Supervised workspace access.',
    };
    const permissionService = {
      listRequests: jest.fn(async () => [permission]),
      getRequest: jest.fn(async () => permission),
      approveRequest: jest.fn(async () => ({
        ...permission,
        status: 'approved',
        decided_by: 'telegram-user',
      })),
      rejectRequest: jest.fn(),
      runPostApprovalEffects: jest.fn(async () => []),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      permissionService: asPartial(permissionService),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(permissionService.approveRequest).toHaveBeenCalledWith('perm-123', 'telegram-user', {});
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Permission approved.'));
  });

  it('runs central post-approval effects after /perm approve and reports the honest outcome', async () => {
    const ctx = {
      platform: 'telegram',
      userId: 'telegram-user',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/perm approve perm-selfmod-1',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const permission = {
      permission_id: 'perm-selfmod-1',
      status: 'pending',
      scope: 'once',
      executor: 'selfmod',
      kind: 'apply',
      workspace: null,
      requested_value: 'preview-1',
      resolved_value: null,
      requested_by: 'telegram-user',
      decided_by: null,
      decision_note: null,
      reason: 'Apply selfmod preview preview-1 after review.',
    };
    const approved = { ...permission, status: 'approved', decided_by: 'telegram-user' };
    const permissionService = {
      listRequests: jest.fn(async () => [permission]),
      getRequest: jest.fn(async () => permission),
      approveRequest: jest.fn(async () => approved),
      rejectRequest: jest.fn(),
      runPostApprovalEffects: jest.fn(async () => [
        { key: 'selfmod:apply', success: true, summary: 'ChangeSet applied across 1 file(s).' },
      ]),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      permissionService: asPartial(permissionService),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(permissionService.runPostApprovalEffects).toHaveBeenCalledWith(approved);
    expect(ctx.reply).toHaveBeenCalledWith(
      expect.stringContaining('Approved. selfmod:apply executed: ChangeSet applied across 1 file(s).'),
    );
  });

  it('does not keyword-route free-text selfmod preview (agent-first purity)', async () => {
    const ctx = {
      platform: 'telegram',
      userId: '42',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: 'selfmod src/sample.ts -- ajuste o guard',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const selfModificationCommandService = {
      createPreview: jest.fn(async () => ({
        success: true,
        mode: 'file',
        previewId: 'preview-1',
        relativePath: 'src/sample.ts',
        summary: 'Atualiza o guard.',
        diffSummary: '@@ -1 +1 @@',
        validationPlan: ['npm run build'],
      })),
      createGoalPreview: jest.fn(),
      applyPreview: jest.fn(),
      rollbackChangeSet: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      selfModificationCommandService: asPartial(selfModificationCommandService),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(false);
    expect(selfModificationCommandService.createPreview).not.toHaveBeenCalled();
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it('routes explicit /selfmod preview requests through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: '42',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/selfmod src/sample.ts -- ajuste o guard',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const selfModificationCommandService = {
      createPreview: jest.fn(async () => ({
        success: true,
        mode: 'file',
        previewId: 'preview-1',
        relativePath: 'src/sample.ts',
        summary: 'Atualiza o guard.',
        diffSummary: '@@ -1 +1 @@',
        validationPlan: ['npm run build'],
      })),
      createGoalPreview: jest.fn(),
      applyPreview: jest.fn(),
      rollbackChangeSet: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      selfModificationCommandService: asPartial(selfModificationCommandService),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(selfModificationCommandService.createPreview).toHaveBeenCalledWith('src/sample.ts', 'ajuste o guard', '42', {});
    // Proposal-time selfmod card may include reply_markup as 2nd arg.
    const previewReply = String(ctx.reply.mock.calls[0]?.[0] || '');
    expect(previewReply).toMatch(/Selfmod proposal|Self-modification preview ready/i);
    expect(previewReply).toMatch(/no central approval registry/i);
  });

  it('routes a central approval id from the selfmod preview into the /approve proposal', async () => {
    const ctx = {
      platform: 'telegram',
      userId: '42',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/selfmod preview src/sample.ts -- ajuste o guard',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const selfModificationCommandService = {
      createPreview: jest.fn(async () => ({
        success: true,
        mode: 'file',
        previewId: 'preview-1',
        approvalId: 'perm-selfmod-apply-1',
        relativePath: 'src/sample.ts',
        summary: 'Atualiza o guard.',
        diffSummary: '@@ -1 +1 @@',
        validationPlan: ['npm run build'],
      })),
      createGoalPreview: jest.fn(),
      applyPreview: jest.fn(),
      rollbackChangeSet: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      selfModificationCommandService: asPartial(selfModificationCommandService),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    const replyBlob = String(ctx.reply.mock.calls.map((c) => c[0]).join('\n'));
    expect(replyBlob).toContain('/approve perm-selfmod-apply-1');
    expect(replyBlob).not.toMatch(/\/selfmod apply/);
  });

  it('routes explicit /selfmod commands through the shared surface', async () => {
    const ctx = {
      platform: 'telegram',
      userId: '42',
      chatId: 'telegram:chat-1',
      isGroup: false,
      rawText: '/selfmod goal -- melhorar o gateway',
      reply: jest.fn(async () => undefined),
      editMessage: jest.fn(async () => undefined),
    };
    const selfModificationCommandService = {
      createPreview: jest.fn(),
      createGoalPreview: jest.fn(async () => ({
        success: true,
        mode: 'goal',
        previewId: 'preview-goal-1',
        summary: 'Plano de mudanca preparado.',
        changeCount: 2,
        validationPlan: ['npm run build'],
        optimizationAnalysis: {
          resourceDelta: {
            ramIdleMb: 96,
            diskMb: 24,
            processCount: 1,
            summary: '96 MB RAM | 24 MB disco | 1 proc',
            notes: ['Changeset mexe na surface web.'],
          },
          runtimeRisk: {
            level: 'high',
            score: 62,
            reasons: ['Mudanca toca runtime supervisionado.'],
            requiresRestart: true,
            requiresSupervisorAttention: true,
            launcherTouch: false,
          },
          companionImpact: {
            level: 'moderate',
            companionIds: ['zavorthBridge'],
            summary: 'Companions a revisar: zavorthBridge.',
            notes: ['Watchers do workspace podem sentir a mudanca.'],
            recommendedActions: ['/workspace optimize zavorthBridge'],
          },
          rollbackConfidence: 0.67,
          rollbackConfidenceLabel: 'medium',
          patternSignals: [
            {
              key: 'surface-web',
              strength: 'medium',
              summary: 'Padrao parecido ja precisou de rollback 1 vez(es).',
            },
          ],
          opportunities: [
            {
              id: 'zavorth-bridge-preset-review',
              category: 'workspace',
              title: 'Reaplicar preset leve para ZavorthBridge',
              summary: 'Revisar preset do workspace apos a mudanca.',
              recommendedCommand: '/workspace optimize zavorthBridge',
              appliesBecause: ['Companion impact cita ZavorthBridge.'],
            },
          ],
        },
      })),
      applyPreview: jest.fn(),
      rollbackChangeSet: jest.fn(),
    };
    const service = new SharedSurfaceCommandService({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      supervisedRuntimeService: asPartial({ summarizeRecentChanges: jest.fn(), requestReload: jest.fn() }),
      autoRepairService: asPartial({ summarizeLastRun: jest.fn(), run: jest.fn() }),
      selfModificationCommandService: asPartial(selfModificationCommandService),
    });

    const handled = await service.maybeHandle(asPartial(ctx));

    expect(handled).toBe(true);
    expect(selfModificationCommandService.createGoalPreview).toHaveBeenCalledWith('melhorar o gateway', '42', {});
    const replyBlob = String(ctx.reply.mock.calls.map((c) => c[0]).join('\n'));
    expect(replyBlob).toMatch(/Selfmod proposal|Self-modification preview ready/i);
    expect(replyBlob).toMatch(/Runtime risk|high|Rollback|67%|preview|selfmod apply/i);
  });
});
