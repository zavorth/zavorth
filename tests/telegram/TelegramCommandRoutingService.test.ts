import { TelegramCommandRoutingService } from '../../src/telegram/TelegramCommandRoutingService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('TelegramCommandRoutingService', () => {
  function createService() {
    const deps = {
      menuController: {
        renderHelpCard: jest.fn().mockResolvedValue(undefined),
      },
      opsController: {
        handleStatus: jest.fn().mockResolvedValue(undefined),
        handleReadiness: jest.fn().mockResolvedValue(undefined),
        handleReadinessFixes: jest.fn().mockResolvedValue(undefined),
        handleReadyToGo: jest.fn().mockResolvedValue(undefined),
        handleStayOnline: jest.fn().mockResolvedValue(undefined),
        handleExternalAgentOnboarding: jest.fn().mockResolvedValue(undefined),
        handleExternalAgentMigrationPack: jest.fn().mockResolvedValue(undefined),
        handleExternalAgentGateway: jest.fn().mockResolvedValue(undefined),
        handleCapabilities: jest.fn().mockResolvedValue(undefined),
        handleIntegrations: jest.fn().mockResolvedValue(undefined),
        handleDemo: jest.fn().mockResolvedValue(undefined),
        handleDashboard: jest.fn().mockResolvedValue(undefined),
        handleZavorthControl: jest.fn().mockResolvedValue(undefined),
        handleAccess: jest.fn().mockResolvedValue(undefined),
        handleBootstrap: jest.fn().mockResolvedValue(undefined),
        handleWslCommand: jest.fn().mockResolvedValue(undefined),
        handleModels: jest.fn().mockResolvedValue(undefined),
        handleAudit: jest.fn().mockResolvedValue(undefined),
        handleOperationalMode: jest.fn().mockResolvedValue(undefined),
        handleOperatorMode: jest.fn().mockResolvedValue(undefined),
        handlePresentationMode: jest.fn().mockResolvedValue(undefined),
        handleDailyReport: jest.fn().mockResolvedValue(undefined),
        handleConnect: jest.fn().mockResolvedValue(undefined),
        handleChanges: jest.fn().mockResolvedValue(undefined),
        handleSelfUpdate: jest.fn().mockResolvedValue(undefined),
        handleAutoRepair: jest.fn().mockResolvedValue(undefined),
      },
      hubController: {
        handleStartCommand: jest.fn().mockResolvedValue(undefined),
        handleSettingsCommand: jest.fn().mockResolvedValue(undefined),
        handleMenuCommand: jest.fn().mockResolvedValue(undefined),
      },
      skillCatalogController: {
        handleSkills: jest.fn().mockResolvedValue(undefined),
      },
      securityController: {
        handleCleanup: jest.fn().mockResolvedValue(undefined),
        handleClear: jest.fn().mockResolvedValue(undefined),
        handleLock: jest.fn().mockResolvedValue(undefined),
        handleUnlock: jest.fn().mockResolvedValue(undefined),
        handleHostAuth: jest.fn().mockResolvedValue(undefined),
      },
      providerController: {
        handleModel: jest.fn().mockResolvedValue(undefined),
      },
      permissionController: {
        handlePermissionCommand: jest.fn().mockResolvedValue(undefined),
        handlePermissionAllowCommand: jest.fn().mockResolvedValue(undefined),
        handlePermissionRevokeCommand: jest.fn().mockResolvedValue(undefined),
        handleApproval: jest.fn().mockResolvedValue(undefined),
        handleRejection: jest.fn().mockResolvedValue(undefined),
      },
      echoApprovalController: {
        handleEchoCommand: jest.fn().mockResolvedValue(undefined),
      },
      echoPreferenceStore: {
        isEchoModeActive: jest.fn().mockResolvedValue(false),
        setEchoMode: jest.fn().mockResolvedValue({}),
      },
      schedulerController: {
        handleSchedule: jest.fn().mockResolvedValue(undefined),
        handleReport: jest.fn().mockResolvedValue(undefined),
        handleListSchedules: jest.fn().mockResolvedValue(undefined),
        handleUnschedule: jest.fn().mockResolvedValue(undefined),
        handleAutomations: jest.fn().mockResolvedValue(undefined),
      },
      funController: {
        handle: jest.fn().mockResolvedValue(undefined),
      },
      groupAdminController: {
        handleBan: jest.fn().mockResolvedValue(undefined),
        handleKick: jest.fn().mockResolvedValue(undefined),
        handleMute: jest.fn().mockResolvedValue(undefined),
        handleUnmute: jest.fn().mockResolvedValue(undefined),
        handleWarn: jest.fn().mockResolvedValue(undefined),
        handleWarns: jest.fn().mockResolvedValue(undefined),
        handleClearWarns: jest.fn().mockResolvedValue(undefined),
        handleRules: jest.fn().mockResolvedValue(undefined),
        handleStats: jest.fn().mockResolvedValue(undefined),
        handleSetWelcome: jest.fn().mockResolvedValue(undefined),
        handleSetBye: jest.fn().mockResolvedValue(undefined),
        handleAntiSpam: jest.fn().mockResolvedValue(undefined),
        handleFilter: jest.fn().mockResolvedValue(undefined),
      },
      researchController: {
        handleResearch: jest.fn().mockResolvedValue(undefined),
        handleDeepResearch: jest.fn().mockResolvedValue(undefined),
      },
      knowledgeController: {
        handleSave: jest.fn().mockResolvedValue(undefined),
        handleSnippet: jest.fn().mockResolvedValue(undefined),
        handleSnippets: jest.fn().mockResolvedValue(undefined),
        handleRemember: jest.fn().mockResolvedValue(undefined),
        handleRecall: jest.fn().mockResolvedValue(undefined),
        handleMemory: jest.fn().mockResolvedValue(undefined),
        handleForget: jest.fn().mockResolvedValue(undefined),
      },
      executionController: {
        handleUndo: jest.fn().mockResolvedValue(undefined),
      },
      selfModificationController: {
        handleCommand: jest.fn().mockResolvedValue(undefined),
      },
      zavorthBridgeController: {
        handleWindowAction: jest.fn().mockResolvedValue(undefined),
        handleBridgeStatus: jest.fn().mockResolvedValue(undefined),
        handleSessionAction: jest.fn().mockResolvedValue(undefined),
        handleModelCommand: jest.fn().mockResolvedValue(undefined),
      },
      fileDeliveryController: {
        shouldHandleFreeForm: jest.fn().mockReturnValue(false),
        handleFreeForm: jest.fn().mockResolvedValue(undefined),
      },
      mnemosMemoryUxController: {
        handleMnemos: jest.fn().mockResolvedValue(undefined),
      },
    };

    return {
      deps,
      service: new TelegramCommandRoutingService(asPartial(deps)),
    };
  }

  it('routes private permission allow commands to the permission controller', async () => {
    const { deps, service } = createService();

    const handled = await service.dispatchPrivateCommand(
      asPartial({ chat: { type: 'private' } }),
      asPartial({
        command_type: '/permallow',
        command_args: 'executor=codex kind=command value="npm test"',
      }),
      '/permallow executor=codex kind=command value="npm test"',
      '42',
    );

    expect(handled).toBe(true);
    expect(deps.permissionController.handlePermissionAllowCommand).toHaveBeenCalledWith(
      expect.anything(),
      'executor=codex kind=command value="npm test"',
    );
  });

  it('routes free-form /task messages to file delivery only in private chats', async () => {
    const { deps, service } = createService();
    deps.fileDeliveryController.shouldHandleFreeForm.mockReturnValue(true);
    const ctx = asPartial({
      chat: { type: 'private' },
    });

    const handled = await service.dispatchPrivateCommand(
      ctx,
      asPartial({
        command_type: '/task',
        command_args: 'me envie C:/fora/index.html',
      }),
      '/task me envie C:/fora/index.html',
      '42',
    );

    expect(handled).toBe(true);
    expect(deps.fileDeliveryController.handleFreeForm).toHaveBeenCalledWith(
      ctx,
      'me envie C:/fora/index.html',
      '42',
    );
  });

  it('does not intercept free-text via natural capability packs (agent-first agent owns free text)', async () => {
    const { deps, service } = createService();
    const ctx = asPartial({
      chat: { type: 'private' },
    });

    const handled = await service.dispatchPrivateCommand(
      ctx,
      asPartial({
        command_type: '/task',
        command_args: 'me lembre todo dia de revisar os logs',
      }),
      'me lembre todo dia de revisar os logs',
      '42',
    );

    // Free text is not stolen here; agent path handles it after routing returns false.
    expect(handled).toBe(false);
    expect(deps.fileDeliveryController.handleFreeForm).not.toHaveBeenCalled();
  });

  it('defers shared-contract commands to the surface command pipeline', async () => {
    const { deps, service } = createService();

    const handled = await service.dispatchPrivateCommand(
      asPartial({ chat: { type: 'private' } }),
      asPartial({
        command_type: '/help',
        command_args: '',
      }),
      '/help',
      '42',
    );

    // /help is a shared-service contract command: the Telegram router must NOT
    // intercept it. The shared surface command pipeline owns execution for all
    // channels; Telegram only renders its response through the shared packs.
    expect(handled).toBe(false);
    expect(deps.menuController.renderHelpCard).not.toHaveBeenCalled();
  });

  it('routes /mnemos to the governed memory UX controller', async () => {
    const { deps, service } = createService();
    const ctx = asPartial({ chat: { type: 'private' } });

    const handled = await service.dispatchPrivateCommand(
      ctx,
      asPartial({
        command_type: '/mnemos',
        command_args: 'procedural',
      }),
      '/mnemos procedural',
      '42',
    );

    expect(handled).toBe(true);
    expect(deps.mnemosMemoryUxController.handleMnemos).toHaveBeenCalledWith(ctx, 'procedural', '42');
  });

  it('routes group admin commands to the matching group controller handler', async () => {
    const { deps, service } = createService();

    const handled = await service.dispatchGroupCommand(
      asPartial({}),
      '/ban',
      '123456',
    );

    expect(handled).toBe(true);
    expect(deps.groupAdminController.handleBan).toHaveBeenCalledWith(
      expect.anything(),
      '123456',
    );
  });

  it('routes safe group dashboard commands to the ops controller', async () => {
    const { deps, service } = createService();

    const handled = await service.dispatchGroupCommand(
      asPartial({}),
      '/zavorthControl',
      '',
    );

    expect(handled).toBe(true);
    expect(deps.opsController.handleZavorthControl).toHaveBeenCalled();
  });

  it('routes readiness guided fixes on Telegram surfaces', async () => {
    const { deps, service } = createService();

    const handled = await service.dispatchPrivateCommand(
      asPartial({ chat: { type: 'private' } }),
      asPartial({
        command_type: '/fixes',
        command_args: '',
      }),
      '/fixes',
      '42',
    );

    expect(handled).toBe(true);
    expect(deps.opsController.handleReadinessFixes).toHaveBeenCalled();
  });

  it('routes Ready To Go on Telegram surfaces', async () => {
    const { deps, service } = createService();

    const handled = await service.dispatchPrivateCommand(
      asPartial({ chat: { type: 'private' } }),
      asPartial({
        command_type: '/ready',
        command_args: '',
      }),
      '/ready',
      '42',
    );

    expect(handled).toBe(true);
    expect(deps.opsController.handleReadyToGo).toHaveBeenCalled();
  });

  it('routes Stay Online on Telegram surfaces', async () => {
    const { deps, service } = createService();

    const privateHandled = await service.dispatchPrivateCommand(
      asPartial({ chat: { type: 'private' } }),
      asPartial({
        command_type: '/stayonline',
        command_args: '',
      }),
      '/stayonline',
      '42',
    );
    const groupHandled = await service.dispatchGroupCommand(
      asPartial({}),
      '/stayonline',
      '',
    );

    expect(privateHandled).toBe(true);
    expect(groupHandled).toBe(true);
    expect(deps.opsController.handleStayOnline).toHaveBeenCalledTimes(2);
  });

  it('routes External Agent Onboarding on Telegram surfaces', async () => {
    const { deps, service } = createService();

    const privateHandled = await service.dispatchPrivateCommand(
      asPartial({ chat: { type: 'private' } }),
      asPartial({
        command_type: '/agentonboarding',
        command_args: 'path C:/agents/demo consent',
      }),
      '/agentonboarding path C:/agents/demo consent',
      '42',
    );
    const groupHandled = await service.dispatchGroupCommand(
      asPartial({}),
      '/agentonboarding',
      'command claude consent',
    );

    expect(privateHandled).toBe(true);
    expect(groupHandled).toBe(true);
    expect(deps.opsController.handleExternalAgentOnboarding).toHaveBeenCalledTimes(2);
  });

  it('routes External Agent Gateway on Telegram surfaces', async () => {
    const { deps, service } = createService();

    const privateHandled = await service.dispatchPrivateCommand(
      asPartial({ chat: { type: 'private' } }),
      asPartial({
        command_type: '/externalagent',
        command_args: 'run fixture -- ping approve',
      }),
      '/externalagent run fixture -- ping approve',
      '42',
    );
    const groupHandled = await service.dispatchGroupCommand(
      asPartial({}),
      '/externalagent',
      'list',
    );

    expect(privateHandled).toBe(true);
    expect(groupHandled).toBe(true);
    expect(deps.opsController.handleExternalAgentGateway).toHaveBeenCalledTimes(2);
  });

  it('routes External Agent Migration Pack on Telegram surfaces', async () => {
    const { deps, service } = createService();

    const privateHandled = await service.dispatchPrivateCommand(
      asPartial({ chat: { type: 'private' } }),
      asPartial({
        command_type: '/agentimport',
        command_args: 'path C:/agents/demo consent preset capabilities',
      }),
      '/agentimport path C:/agents/demo consent preset capabilities',
      '42',
    );
    const groupHandled = await service.dispatchGroupCommand(
      asPartial({}),
      '/agentmigration',
      'pasta C:/agents/demo consent',
    );

    expect(privateHandled).toBe(true);
    expect(groupHandled).toBe(true);
    expect(deps.opsController.handleExternalAgentMigrationPack).toHaveBeenCalledTimes(2);
  });

  it('routes readiness commands to the ops controller across private and group chats', async () => {
    const { deps, service } = createService();

    const privateHandled = await service.dispatchPrivateCommand(
      asPartial({ chat: { type: 'private' } }),
      asPartial({
        command_type: '/readiness',
        command_args: '',
      }),
      '/readiness',
      '42',
    );
    const groupHandled = await service.dispatchGroupCommand(
      asPartial({}),
      '/readiness',
      '',
    );

    expect(privateHandled).toBe(true);
    expect(groupHandled).toBe(true);
    expect(deps.opsController.handleReadiness).toHaveBeenCalledTimes(2);
  });

  it('defers private /access commands to the surface command pipeline', async () => {
    const { deps, service } = createService();

    const handled = await service.dispatchPrivateCommand(
      asPartial({ chat: { type: 'private' } }),
      asPartial({
        command_type: '/access',
        command_args: 'remote',
      }),
      '/access remote',
      '42',
    );

    expect(handled).toBe(false);
    expect(deps.opsController.handleAccess).not.toHaveBeenCalled();
  });

  it('defers private /bootstrap commands to the surface command pipeline', async () => {
    const { deps, service } = createService();

    const handled = await service.dispatchPrivateCommand(
      asPartial({ chat: { type: 'private' } }),
      asPartial({
        command_type: '/bootstrap',
        command_args: '',
      }),
      '/bootstrap',
      '42',
    );

    expect(handled).toBe(false);
    expect(deps.opsController.handleBootstrap).not.toHaveBeenCalled();
  });

  it('defers /skills commands to the surface command pipeline', async () => {
    const { deps, service } = createService();

    const handled = await service.dispatchPrivateCommand(
      asPartial({ chat: { type: 'private' } }),
      asPartial({
        command_type: '/skills',
        command_args: 'recipe security-hardening',
      }),
      '/skills recipe security-hardening',
      '42',
    );

    expect(handled).toBe(false);
    expect(deps.skillCatalogController.handleSkills).not.toHaveBeenCalled();
  });

  it('routes /automations commands to the scheduler controller', async () => {
    const { deps, service } = createService();

    const handled = await service.dispatchPrivateCommand(
      asPartial({ chat: { type: 'private' } }),
      asPartial({
        command_type: '/automations',
        command_args: 'maintenance on',
      }),
      '/automations maintenance on',
      '42',
    );

    expect(handled).toBe(true);
    expect(deps.schedulerController.handleAutomations).toHaveBeenCalledWith(
      expect.anything(),
      'maintenance on',
      '42',
    );
  });

  it('routes /echo to voice mode and /echoapprovals to approval handling', async () => {
    const { deps, service } = createService();
    const ctx = asPartial({
      chat: { type: 'private' },
      reply: jest.fn().mockResolvedValue(undefined),
    });

    const echoHandled = await service.dispatchPrivateCommand(
      ctx,
      asPartial({
        command_type: '/echo',
        command_args: 'on',
      }),
      '/echo on',
      '42',
    );
    const approvalsHandled = await service.dispatchPrivateCommand(
      ctx,
      asPartial({
        command_type: '/echoapprovals',
        command_args: 'approve abc',
      }),
      '/echoapprovals approve abc',
      '42',
    );

    expect(echoHandled).toBe(true);
    expect(deps.echoPreferenceStore.setEchoMode).toHaveBeenCalledWith(true, null);
    expect(deps.echoApprovalController.handleEchoCommand).toHaveBeenCalledWith(ctx, 'approve abc');
    expect(approvalsHandled).toBe(true);
  });
});
