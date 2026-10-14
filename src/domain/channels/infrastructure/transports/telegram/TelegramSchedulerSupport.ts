import { Context, InputFile } from 'grammy';
import { resolveSchedulerEngineOnce } from '../../../../../../src/domain/execution/infrastructure/composition/SchedulerEngineComposition.js';
import type { SchedulerService } from '../../../../../../src/domain/execution/application/services/SchedulerService.js';
import { TELEGRAM_DELIVERY_CHANNEL } from '../../../../../../src/domain/execution/application/services/SchedulerService.js';
import { resolveCanonicalActorUserId } from '../../../../../identity/CanonicalActorResolver.js';

type BotApiLike = {
  sendMessage(chatId: string | number, text: string, options?: Record<string, unknown>): Promise<unknown>;
  sendDocument?(
    chatId: string | number,
    document: InputFile,
    options?: Record<string, unknown>,
  ): Promise<unknown>;
};

type LoggerLike = Pick<typeof console, 'error'>;
type SchedulerHandler = (ctx: Context, text: string) => Promise<void>;

/**
 * Binds the unified scheduler engine to the bot: the canonical engine keeps
 * the single tick, this transport only registers how a task delivered through
 * the bot dispatches (the bot replies in its own chat). No second engine
 * instance, no second timer, no double dispatch over the same store.
 */
export class TelegramSchedulerBootstrap {
  private logger: LoggerLike;

  constructor(private deps: {
    botApi: BotApiLike;
    processTextMessage: SchedulerHandler;
    onReady: (service: SchedulerService) => void;
    /** Overrides the canonical engine resolution (tests, alternative hosts). */
    resolveEngine?: () => SchedulerService;
    logger?: LoggerLike;
    allowedUserIds?: string[];
  }) {
    this.logger = deps.logger || console;
  }

  public async init(): Promise<void> {
    try {
      const engine = (this.deps.resolveEngine || resolveSchedulerEngineOnce)();
      this.deps.onReady(engine);

      engine.registerDeliveryDispatcher(TELEGRAM_DELIVERY_CHANNEL, async (command: string, userId: string) => {
        await this.dispatchScheduledCommand(command, userId);
      });

      if (!engine.isTicking()) {
        // A bot-only process has no web surfaces to attach a default
        // dispatcher; the engine still needs its tick for bot-delivered tasks.
        engine.start(null);
      }
    } catch (error: unknown) {
      this.logger.error('Error initializing SchedulerService:', error);
    }
  }

  private async dispatchScheduledCommand(command: string, userId: string): Promise<void> {
    try {
      await this.deps.processTextMessage(this.createScheduledContext(userId), command);
    } catch (error: unknown) {
      this.logger.error('Failed to process scheduled task:', error);
    }
  }

  private createScheduledContext(userId: string): Context {
    const numericUserId = Number.parseInt(userId, 10) || 0;

    return {
      chat: { id: numericUserId },
      from: { id: numericUserId, username: 'Scheduled_Task' },
      reply: async (text: string) => {
        try {
          const targetId = this.resolveScheduledReplyTarget(userId);
          await this.deps.botApi.sendMessage(targetId, `[SCHEDULED]\n${text}`, {
            parse_mode: 'Markdown',
          });
        } catch (error: unknown) {
          this.logger.error('Failed to send scheduled task reply', error);
        }
      },
      replyWithDocument: async (document: InputFile, options?: Record<string, unknown>) => {
        try {
          const targetId = this.resolveScheduledReplyTarget(userId);
          if (typeof this.deps.botApi.sendDocument === 'function') {
            await this.deps.botApi.sendDocument(targetId, document, options);
          }
        } catch (error: unknown) {
          this.logger.error('Failed to send scheduled task document', error);
        }
      },
    } as unknown as Context;
  }

  private resolveScheduledReplyTarget(userId: string): string {
    if (userId && String(userId).trim()) {
      return resolveCanonicalActorUserId({
        channelUserId: userId,
        surface: 'telegram',
      }, userId);
    }
    const configuredTarget = this.deps.allowedUserIds?.[0];
    if (configuredTarget) {
      return configuredTarget;
    }
    return resolveCanonicalActorUserId({
      channelUserId: 'operator',
      surface: 'telegram',
    }, 'operator');
  }
}
