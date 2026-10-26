/**
 * TelegramChannel production wiring (Phase C4.1).
 *
 * The canonical TelegramChannel is now the official Telegram channel at
 * boot: `startZavorthControlSurface` instantiates TelegramChannelGateway, a
 * BotGateway-compatible facade whose Telegram lifecycle is OWNED by the
 * canonical channel — `telegramChannel.start()` gates the legacy activation
 * seam. The legacy BotGateway surface spine (controllers, decision ports,
 * parser, permissions) is preserved as the facade's implementation detail
 * (not deleted) until the core migrates its surface wiring onto the
 * canonical channel in later phases.
 *
 * Dependency binding (all canonical, zero new npm packages):
 * - surfaceOps:       the canonical surface-ops resolver binding
 * - centralRuntime:   late-bound to the ServiceRegistry composition
 *                     (the token is composed after this factory runs, so
 *                     calls resolve the shared runtime on first use)
 * - barrier:          the production AgentActionBarrier over the persisted
 *                     SqliteTurnControlStore (Take-the-Wheel ownership
 *                     state gates Telegram ingress per session)
 * - runtimeEventBus:  the channel progress runtime bridge (the same
 *                     runtime-event-to-progress converter the foundation
 *                     registers on the agent gateway), bound through the
 *                     shared ChannelRuntimeEventBusPort
 */

import { config } from '../../../../../../shared/config/index.js';
import { AgentActionBarrier } from '../../../../../../domain/agent-control/AgentActionBarrier.js';
import { SqliteTurnControlStore } from '../../../../../../domain/agent-control/SqliteTurnControlStore.js';
import { resolveChannelSurfaceOps } from '../../../../application/surface-ports/ChannelSurfaceOpsResolver.js';
import type { ChannelRuntimeEventBusPort } from '../../../../domain/ports/ChannelRuntimeEventBusPort.js';
import type { CentralChannelRuntimeContract } from '../../../channel-core/CentralChannelRuntimeContract.js';
import { BotGateway } from '../BotGateway.js';
import {
  TelegramChannel,
  type TelegramTransportApi,
} from '../TelegramChannel.js';
import type { BotGatewayRuntimeOptions } from '../bot-gateway/BotGatewayBootstrapTypes.js';
import type { TaskManager } from '../../../../../../domain/execution/orchestrator/TaskManager.js';
import type { AgentRunRuntimeEventType } from '../../../../../../runtime/agent/index.js';
import { ChannelProgressRuntimeBridgeService } from '../../../../application/ChannelProgressRuntimeBridgeService.js';
import type { RuntimeCompositionService } from '../../../../../infrastructure/application/RuntimeCompositionService.js';
import type { LogRepository } from '../../../../../../shared/infrastructure/storage/LogRepository.js';
import { ServiceRegistry } from '../../../../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../../../bootstrap/ServiceTokens.js';
import type { BootstrapFoundation, BootstrapSupervisor } from '../../../../../../bootstrap/bootstrapTypes.js';

export function createTelegramSurfaceGateway(context: {
  foundation: BootstrapFoundation;
  supervisor?: BootstrapSupervisor;
}): TelegramChannelGateway {
  return new TelegramChannelGateway(
    config.telegramBotToken,
    context.foundation.taskManager,
    context.foundation.logRepo,
    context.foundation.runtimeComposition,
    {
      mcpRuntimeService: context.foundation.mcpRuntime,
      mcpCapabilityControlPlaneService: context.foundation.mcpCapabilityControlPlaneService,
    },
    context.foundation,
  );
}

/**
 * BotGateway-compatible facade exposing the canonical TelegramChannel as
 * the official Telegram channel. Everything the bootstrap consumes from a
 * BotGateway is inherited untouched; only the Telegram lifecycle seam moves
 * onto the canonical channel.
 */
export class TelegramChannelGateway extends BotGateway {
  /**
   * Canonical Telegram channel owning the Telegram boot lifecycle.
   * Null only when the bot token is not configured — tokenless boots keep
   * the exact legacy behavior.
   */
  public readonly telegramChannel: TelegramChannel | null;

  constructor(
    token: string,
    taskManager: TaskManager,
    logRepo: LogRepository,
    runtimeComposition: RuntimeCompositionService | undefined,
    runtimeOptions: BotGatewayRuntimeOptions | undefined,
    foundation: BootstrapFoundation,
  ) {
    super(token, taskManager, logRepo, runtimeComposition, runtimeOptions);
    this.telegramChannel = String(config.telegramBotToken || '').trim().length > 0
      ? createCanonicalTelegramChannel(foundation, this.buildLegacyTransport())
      : null;
  }

  /**
   * Phase C4.1 seam: the canonical TelegramChannel owns the Telegram boot
   * lifecycle. The boot wiring (startChannelGateways -> wiring.telegram.start)
   * lands here, so activating Telegram means starting the canonical channel,
   * whose transport drives the legacy activation below it.
   */
  public override async startZavorthControlSurface(): Promise<void> {
    if (!this.telegramChannel) {
      // Tokenless boots keep the exact legacy activation: the full gateway
      // start boots the control surface and skips polling with an explicit
      // log inside the legacy lifecycle (BotGatewayRuntimeLifecycle.start).
      await super.start();
      return;
    }
    await this.telegramChannel.start();
  }

  public override isStarted(): boolean {
    if (!this.telegramChannel) {
      return super.isStarted();
    }
    return this.telegramChannel.isStarted();
  }

  /**
   * Transport adapter binding the canonical channel to the legacy gateway:
   * sends go through the same grammy Bot API the surface stack uses, and
   * the activation seam preserves the exact legacy control-surface boot.
   */
  private buildLegacyTransport(): TelegramTransportApi {
    return {
      start: async () => {
        // Preserve the exact legacy activation: the full gateway start boots
        // the control surface and then the polling lifecycle (token-gated
        // inside BotGatewayRuntimeLifecycle.start); polling/handler wiring
        // stays owned by the legacy support stack.
        await super.start();
      },
      stop: async () => {
        // No legacy stop seam exists for Telegram today; process teardown
        // is owned by the shared shutdown handlers. The channel lifecycle
        // flag stays consistent without tearing down shared machinery.
      },
      sendMessage: async (chatId: string, text: string, options) => {
        const sent = await this.getBotApi().sendMessage(
          chatId,
          text,
          options?.parseMode ? { parse_mode: options.parseMode } : {},
        );
        return { messageId: String(sent.message_id) };
      },
    };
  }
}

/** Builds the canonical TelegramChannel with production dependencies. */
function createCanonicalTelegramChannel(
  foundation: BootstrapFoundation,
  transport: TelegramTransportApi,
): TelegramChannel {
  void foundation; // Reserved: later phases bind the foundation spine onto the channel.
  return new TelegramChannel(
    {
      botToken: config.telegramBotToken,
      allowedUserIds: config.allowedUserIds,
    },
    {
      surfaceOps: resolveChannelSurfaceOps(),
      centralRuntime: createCentralRuntimeLateBinding(),
      barrier: new AgentActionBarrier(new SqliteTurnControlStore()),
      runtimeEventBus: (() => {
        const bridge = new ChannelProgressRuntimeBridgeService();
        return {
          emit: (type: string, payload?: Record<string, unknown>) =>
            bridge.emit(type as AgentRunRuntimeEventType, payload),
        } satisfies ChannelRuntimeEventBusPort;
      })(),
      transport,
    },
  );
}

/**
 * Late-bound central runtime binding. The CentralChannelRuntime token is
 * composed by registerSurfaceRuntimeFactories AFTER this factory runs, so
 * every channel call resolves the shared runtime lazily and fails soft
 * (never throws) when composition has not happened yet.
 */
function createCentralRuntimeLateBinding(): Pick<
  CentralChannelRuntimeContract,
  'receiveCanonicalEvent' | 'sendReply'
> {
  const resolveRuntime = (): CentralChannelRuntimeContract | null => {
    if (!ServiceRegistry.has(ServiceTokens.CentralChannelRuntime)) {
      return null;
    }
    return ServiceRegistry.get(ServiceTokens.CentralChannelRuntime) as CentralChannelRuntimeContract;
  };
  return {
    receiveCanonicalEvent: (event) => {
      const runtime = resolveRuntime();
      if (!runtime) {
        return Promise.resolve({ handled: false, status: 'skipped' });
      }
      return runtime.receiveCanonicalEvent(event);
    },
    sendReply: (session, response) => {
      const runtime = resolveRuntime();
      if (!runtime) {
        return Promise.resolve({
          ok: false,
          channelId: session.channelId,
          status: 'failed',
          error: 'CentralChannelRuntime not composed yet.',
          timestamp: new Date().toISOString(),
        });
      }
      return runtime.sendReply(session, response);
    },
  };
}
