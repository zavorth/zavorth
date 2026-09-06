import { Context } from 'grammy';
import type { ParsedCommand } from '../../../channels/commands/ChannelCommandParser.js';
import {
  GatewayMemoryCommandRouter,
  type GatewayMemoryCommandRouterDeps,
} from '../../../gateways/channels/telegram/bot-gateway/GatewayMemoryCommandRouter.js';
import {
  GatewayPermissionBroker,
  type GatewayPermissionBrokerDeps,
} from '../../../gateways/channels/telegram/bot-gateway/GatewayPermissionBroker.js';
import {
  GatewaySchedulerCommandRouter,
  type GatewaySchedulerCommandRouterDeps,
} from '../../../gateways/channels/telegram/bot-gateway/GatewaySchedulerCommandRouter.js';
import {
  TELEGRAM_FUN_COMMANDS,
  TELEGRAM_GROUP_ADMIN_BINDINGS,
  TELEGRAM_PRIVATE_BINDINGS,
} from './bot-gateway/TelegramCommandBindings.js';


type ZavorthBridgeWindowAction = 'focus' | 'approve-visible-step' | 'paste-and-submit';
type ZavorthBridgeSessionAction = 'clean' | 'reset';

export type TelegramCommandRoutingServiceDeps = {
  menuController: {
    renderHelpCard: (ctx: Context) => Promise<void>;
  };
  opsController: {
    handleStatus: (ctx: Context) => Promise<void>;
    handleReadiness: (ctx: Context) => Promise<void>;
    handleReadinessFixes: (ctx: Context) => Promise<void>;
    handleReadyToGo: (ctx: Context) => Promise<void>;
    handleStayOnline: (ctx: Context) => Promise<void>;
    handleExternalAgentOnboarding?: (ctx: Context, args: string) => Promise<void>;
    handleExternalAgentMigrationPack?: (ctx: Context, args: string) => Promise<void>;
    handleExternalAgentGateway?: (ctx: Context, args: string) => Promise<void>;
    handleCapabilities: (ctx: Context, args: string) => Promise<void>;
    handleProfile: (ctx: Context, args: string) => Promise<void>;
    handleEnable: (ctx: Context, args: string) => Promise<void>;
    handleDisable: (ctx: Context, args: string) => Promise<void>;
    handleIntegrations: (ctx: Context, args: string) => Promise<void>;
    handleDemo: (ctx: Context, args: string) => Promise<void>;
    handleZavorthControl: (ctx: Context) => Promise<void>;
    handleDashboard: (ctx: Context) => Promise<void>;
    handleAccess: (ctx: Context, args: string) => Promise<void>;
    handleBootstrap: (ctx: Context) => Promise<void>;
    handleWslCommand: (ctx: Context, args: string) => Promise<void>;
    handleModels: (ctx: Context) => Promise<void>;
    handleAudit: (ctx: Context, args: string) => Promise<void>;
    handleOperationalMode: (ctx: Context, args: string) => Promise<void>;
    handleOperatorMode: (ctx: Context, args: string) => Promise<void>;
    handlePresentationMode: (ctx: Context, args: string) => Promise<void>;
    handleDailyReport: (ctx: Context, args: string) => Promise<void>;
    handleConnect: (ctx: Context, args: string) => Promise<void>;
    handleChanges: (ctx: Context) => Promise<void>;
    handleSelfUpdate: (ctx: Context, args: string) => Promise<void>;
    handleAutoRepair: (ctx: Context, args: string) => Promise<void>;
  };
  hubController: {
    handleStartCommand: (ctx: Context, args: string) => Promise<void>;
    handleSettingsCommand: (ctx: Context) => Promise<void>;
    handleMenuCommand: (ctx: Context) => Promise<void>;
  };
  skillCatalogController: {
    handleSkills: (ctx: Context, args: string) => Promise<void>;
  };
  securityController: {
    handleCleanup: (ctx: Context) => Promise<void>;
    handleClear: (ctx: Context) => Promise<void>;
    handleLock: (ctx: Context, args: string) => Promise<void>;
    handleUnlock: (ctx: Context, args: string) => Promise<void>;
    handleHostAuth: (ctx: Context, args: string) => Promise<void>;
  };
  providerController: {
    handleModel: (ctx: Context, args: string) => Promise<void>;
    handleStrong: (ctx: Context, args: string) => Promise<void>;
  };
  permissionController: GatewayPermissionBrokerDeps['permissionController'];
  echoApprovalController?: GatewayPermissionBrokerDeps['echoApprovalController'];
  permissionBroker?: GatewayPermissionBroker;
  schedulerController: GatewaySchedulerCommandRouterDeps['schedulerController'];
  schedulerCommandRouter?: GatewaySchedulerCommandRouter;
  funController: {
    handle: (ctx: Context, command: string, args: string) => Promise<void>;
  };
  groupAdminController: {
    handleBan: (ctx: Context, args: string) => Promise<void>;
    handleKick: (ctx: Context, args: string) => Promise<void>;
    handleMute: (ctx: Context, args: string) => Promise<void>;
    handleUnmute: (ctx: Context, args: string) => Promise<void>;
    handleWarn: (ctx: Context, args: string) => Promise<void>;
    handleWarns: (ctx: Context, args: string) => Promise<void>;
    handleClearWarns: (ctx: Context, args: string) => Promise<void>;
    handleRules: (ctx: Context, args: string) => Promise<void>;
    handleStats: (ctx: Context) => Promise<void>;
    handleSetWelcome: (ctx: Context, args: string) => Promise<void>;
    handleSetBye: (ctx: Context, args: string) => Promise<void>;
    handleAntiSpam: (ctx: Context, args: string) => Promise<void>;
    handleFilter: (ctx: Context, args: string) => Promise<void>;
  };
  researchController: {
    handleResearch: (ctx: Context, args: string) => Promise<void>;
    handleDeepResearch: (ctx: Context, args: string) => Promise<void>;
  };
  knowledgeController: GatewayMemoryCommandRouterDeps['knowledgeController'];
  memoryCommandRouter?: GatewayMemoryCommandRouter;
  executionController: {
    handleUndo: (ctx: Context, args: string) => Promise<void>;
  };
  selfModificationController: {
    handleCommand: (ctx: Context, args: string) => Promise<void>;
  };
  zavorthBridgeController: {
    handleWindowAction: (ctx: Context, action: ZavorthBridgeWindowAction, args?: string) => Promise<void>;
    handleBridgeStatus: (ctx: Context) => Promise<void>;
    handleSessionAction: (ctx: Context, action: ZavorthBridgeSessionAction) => Promise<void>;
    handleModelCommand: (ctx: Context, args: string) => Promise<void>;
  };
  fileDeliveryController: {
    shouldHandleFreeForm: (text: string, userId: string) => boolean;
    handleFreeForm: (ctx: Context, text: string, userId: string) => Promise<void>;
  };
  swarmController?: {
    handleSwarm: (ctx: Context, args: string) => Promise<void>;
  } | null;
  mnemosMemoryUxController?: {
    handleMnemos: (ctx: Context, args: string, userId: string) => Promise<void>;
  } | null;
  // Certification matrix: Echo mode
  echoPreferenceStore?: {
    isEchoModeActive: (userId?: string | null) => Promise<boolean>;
    setEchoMode: (active: boolean, userId?: string | null) => Promise<unknown>;
  };
};

export class TelegramCommandRoutingService {
  private readonly permissionBroker: GatewayPermissionBroker;
  private readonly schedulerCommandRouter: GatewaySchedulerCommandRouter;
  private readonly memoryCommandRouter: GatewayMemoryCommandRouter;

  constructor(private readonly deps: TelegramCommandRoutingServiceDeps) {
    this.permissionBroker =
      deps.permissionBroker ||
      new GatewayPermissionBroker({
        permissionController: deps.permissionController,
        echoApprovalController: deps.echoApprovalController,
      });
    this.schedulerCommandRouter =
      deps.schedulerCommandRouter ||
      new GatewaySchedulerCommandRouter({
        schedulerController: deps.schedulerController,
      });
    this.memoryCommandRouter =
      deps.memoryCommandRouter ||
      new GatewayMemoryCommandRouter({
        knowledgeController: deps.knowledgeController,
      });
  }

  public async dispatchPrivateCommand(
    ctx: Context,
    parsed: ParsedCommand,
    effectiveText: string,
    userId: string,
  ): Promise<boolean> {
    // agent-first: free text is never intercepted by natural-capability regex packs.
    // Capability routing only applies to explicit slash commands elsewhere in this switch.

    const binding = TELEGRAM_PRIVATE_BINDINGS.find((entry) => entry.command === parsed.command_type);
    if (binding) {
      const handled = await binding.execute(this.deps, ctx, parsed.command_args, userId);
      if (handled) {
        return true;
      }
    }

    if (await this.permissionBroker.dispatchPrivateCommand(ctx, parsed)) {
      return true;
    }

    if (await this.schedulerCommandRouter.dispatchPrivateCommand(ctx, parsed, userId)) {
      return true;
    }

    if (await this.memoryCommandRouter.dispatchPrivateCommand(ctx, parsed, userId)) {
      return true;
    }

    if (TELEGRAM_FUN_COMMANDS.has(parsed.command_type)) {
      await this.deps.funController.handle(ctx, parsed.command_type, parsed.command_args);
      return true;
    }

    if (
      ctx.chat?.type === 'private' &&
      parsed.command_type === '/task' &&
      this.deps.fileDeliveryController.shouldHandleFreeForm(parsed.command_args || effectiveText, userId)
    ) {
      await this.deps.fileDeliveryController.handleFreeForm(ctx, parsed.command_args || effectiveText, userId);
      return true;
    }

    return false;
  }

  public async dispatchGroupCommand(ctx: Context, command: string, args: string): Promise<boolean> {
    if (TELEGRAM_FUN_COMMANDS.has(command)) {
      await this.deps.funController.handle(ctx, command, args);
      return true;
    }

    const adminBinding = TELEGRAM_GROUP_ADMIN_BINDINGS.find((entry) => entry.command === command);
    if (adminBinding) {
      await adminBinding.execute(this.deps, ctx, args, String(ctx.from?.id ?? ''));
      return true;
    }

    const safeBinding = TELEGRAM_PRIVATE_BINDINGS.find(
      (entry) => entry.command === command && entry.kinds.includes('safe-group'),
    );
    if (safeBinding) {
      return Boolean(await safeBinding.execute(this.deps, ctx, args, String(ctx.from?.id ?? '')));
    }

    if (command === '/echoapprovals') {
      return this.permissionBroker.dispatchSafeGroupCommand(ctx, command, args);
    }

    return false;
  }
}
