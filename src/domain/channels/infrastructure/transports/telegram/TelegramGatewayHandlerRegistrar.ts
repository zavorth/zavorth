import { Bot, Context, InlineKeyboard } from 'grammy';
import type { InlineKeyboardMarkup } from 'grammy/types';
import { config } from '../../../../../config/index.js';
import { AuthGuard } from './AuthGuard.js';
import { parseTelegramCommand } from './BotGatewayHelpers.js';
import { TelegramChannelContractService } from './TelegramChannelContractService.js';
import { DndService } from '../../../../../services/DndService.js';
import { HostIdentityService } from '../../../../../services/HostIdentityService.js';
import { classifyFailurePresentation } from '../../../../../domain/surface/application/failure-presentation/classifyFailurePresentation.js';
import {
  composeFailurePresentation,
  composeResetsAtLine,
  failurePresentationLabel,
} from '../../../../../domain/surface/application/failure-presentation/FailurePresentationService.js';

interface TelegramPayloadWithMarkup {
  reply_markup?: InlineKeyboardMarkup | InlineKeyboard;
}

interface TelegramMessageLike {
  chat?: { id: number | string };
  message_id?: number;
}

type LogRepositoryLike = {
  log(level: string, source: string, message: string): void;
};

type ChatCleanupLike = {
  trackMessage(chatId: string, messageId: number): void;
};

type TelegramGroupEventControllerLike = {
  handleNewMembers(ctx: Context): Promise<void> | void;
  handleLeftMember(ctx: Context): Promise<void> | void;
  processAntiSpam(ctx: Context): Promise<boolean>;
  processMessageFilter(ctx: Context): Promise<boolean>;
  trackMessage(ctx: Context): Promise<void> | void;
};

type TelegramMediaControllerLike = {
  handlePhoto(ctx: Context): Promise<void> | void;
  handleVoice(ctx: Context): Promise<void> | void;
  handleVideo(ctx: Context): Promise<void> | void;
  handleDocument(ctx: Context): Promise<void> | void;
};

type TelegramCallbackControllerLike = {
  handleCallback(ctx: Context, data: string): Promise<void> | void;
};

type TelegramPermissionReactionHandler = {
  handleMessageReaction(ctx: Context): Promise<void> | void;
};

export type TelegramGatewayHandlerRegistrarDependencies = {
  bot: Bot;
  logRepo: LogRepositoryLike;
  chatCleanup: ChatCleanupLike;
  groupEventController: TelegramGroupEventControllerLike;
  mediaController: TelegramMediaControllerLike;
  callbackController: TelegramCallbackControllerLike;
  /** F5e — optional reaction → permission path */
  permissionReactionHandler?: TelegramPermissionReactionHandler | null;
  hostIdentityService: HostIdentityService | undefined;
  telegramChannelContractService?: TelegramChannelContractService;
  processTextMessage(ctx: Context, text: string, inlineData?: Array<{ mimeType: string; data: string }>): Promise<void>;
  processGroupCommand(ctx: Context, text: string): Promise<void>;
  canUseInteractiveGroupAi(ctx: Context): Promise<boolean>;
};

export class TelegramGatewayHandlerRegistrar {
  constructor(private readonly dependencies: TelegramGatewayHandlerRegistrarDependencies) {}

  public registerOutgoingTracker(): void {
    const sendMethods = new Set([
      'sendMessage', 'sendPhoto', 'sendDocument', 'sendVideo',
      'sendAudio', 'sendVoice', 'sendAnimation', 'sendSticker',
      'sendVideoNote', 'sendMediaGroup', 'sendLocation', 'sendContact',
    ]);

    this.dependencies.bot.api.config.use(async (prev, method, payload, signal) => {
      if (
        payload &&
        typeof payload === 'object' &&
        !('reply_markup' in payload) &&
        ['sendMessage', 'sendDocument', 'sendPhoto', 'sendVoice', 'sendVideo', 'sendAudio'].includes(method)
      ) {
        (payload as TelegramPayloadWithMarkup).reply_markup = new InlineKeyboard().text('Apagar', 'action:delete');
      }

      const result = await prev(method, payload, signal);

      if (sendMethods.has(method) && result.ok) {
        const data = result.result as TelegramMessageLike | TelegramMessageLike[];
        const messages = Array.isArray(data) ? data : [data];
        for (const msg of messages) {
          if (msg?.chat?.id && msg?.message_id) {
            this.dependencies.chatCleanup.trackMessage(
              String(msg.chat.id),
              msg.message_id,
            );
          }
        }
      }

      return result;
    });
  }

  public registerMiddlewares(): void {
    this.dependencies.bot.use(async (ctx, next) => {
      if (ctx.from?.id && config.allowedUserIds.includes(ctx.from.id.toString())) {
        DndService.markUserActive();
      }
      return next();
    });

    this.dependencies.bot.use(async (ctx, next) => {
      const channelContractService =
        this.dependencies.telegramChannelContractService || new TelegramChannelContractService();
      const decision = await channelContractService.authorize(ctx);
      if (decision.allowed) {
        return next();
      }

      this.dependencies.logRepo.log(
        'warn',
        'Telegram',
        `Channel Mesh bloqueou Telegram: ${decision.reason} chat=${decision.contract.chatId || 'n/d'} thread=${decision.contract.threadId || 'n/d'} user=${decision.contract.userId || 'n/d'}`,
      );

      if (decision.shouldReply) {
        await ctx.reply(
          'This Telegram chat is not allowed by the Channel Mesh policy. Update `ZAVORTH_CHANNEL_POLICY_TELEGRAM_ALLOWED` or open /zavorthControl to review channels.',
          { parse_mode: 'Markdown' },
        );
      }
    });

    this.dependencies.bot.use(AuthGuard.middleware(this.dependencies.hostIdentityService));
  }

  public registerHandlers(): void {
    this.dependencies.bot.on('message:new_chat_members', async (ctx: Context) => {
      await this.dependencies.groupEventController.handleNewMembers(ctx);
    });

    this.dependencies.bot.on('message:left_chat_member', async (ctx: Context) => {
      await this.dependencies.groupEventController.handleLeftMember(ctx);
    });

    this.dependencies.bot.on('message:text', async (ctx: Context) => {
      const text = ctx.message?.text;
      if (!text) {
        return;
      }

      const isGroup = ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup';
      if (isGroup) {
        if (parseTelegramCommand(text)) {
          await this.dependencies.processGroupCommand(ctx, text);
          return;
        }

        const blockedBySpam = await this.dependencies.groupEventController.processAntiSpam(ctx);
        if (blockedBySpam) return;

        const blockedByFilter = await this.dependencies.groupEventController.processMessageFilter(ctx);
        if (blockedByFilter) return;

        await this.dependencies.groupEventController.trackMessage(ctx);
        if (await this.dependencies.canUseInteractiveGroupAi(ctx)) {
          await this.dependencies.processTextMessage(ctx, text);
        }
        return;
      }

      await this.dependencies.processTextMessage(ctx, text);
    });

    this.dependencies.bot.on('message:photo', async (ctx: Context) => {
      const blockedBySpam = await this.dependencies.groupEventController.processAntiSpam(ctx);
      if (blockedBySpam) return;

      const blockedByFilter = await this.dependencies.groupEventController.processMessageFilter(ctx);
      if (blockedByFilter) return;

      await this.dependencies.groupEventController.trackMessage(ctx);
      if (!await this.dependencies.canUseInteractiveGroupAi(ctx)) return;
      await this.dependencies.mediaController.handlePhoto(ctx);
    });

    this.dependencies.bot.on(['message:voice', 'message:audio'], async (ctx: Context) => {
      const blockedBySpam = await this.dependencies.groupEventController.processAntiSpam(ctx);
      if (blockedBySpam) return;

      const blockedByFilter = await this.dependencies.groupEventController.processMessageFilter(ctx);
      if (blockedByFilter) return;

      await this.dependencies.groupEventController.trackMessage(ctx);
      if (!await this.dependencies.canUseInteractiveGroupAi(ctx)) return;
      await this.dependencies.mediaController.handleVoice(ctx);
    });

    this.dependencies.bot.on(['message:video', 'message:video_note'], async (ctx: Context) => {
      const blockedBySpam = await this.dependencies.groupEventController.processAntiSpam(ctx);
      if (blockedBySpam) return;

      const blockedByFilter = await this.dependencies.groupEventController.processMessageFilter(ctx);
      if (blockedByFilter) return;

      await this.dependencies.groupEventController.trackMessage(ctx);
      if (!await this.dependencies.canUseInteractiveGroupAi(ctx)) return;
      await this.dependencies.mediaController.handleVideo(ctx);
    });

    this.dependencies.bot.on('message:document', async (ctx: Context) => {
      const blockedBySpam = await this.dependencies.groupEventController.processAntiSpam(ctx);
      if (blockedBySpam) return;

      const blockedByFilter = await this.dependencies.groupEventController.processMessageFilter(ctx);
      if (blockedByFilter) return;

      await this.dependencies.groupEventController.trackMessage(ctx);
      if (!await this.dependencies.canUseInteractiveGroupAi(ctx)) return;
      await this.dependencies.mediaController.handleDocument(ctx);
    });

    this.dependencies.bot.on('message:sticker', async (ctx: Context) => {
      const blockedBySpam = await this.dependencies.groupEventController.processAntiSpam(ctx);
      if (blockedBySpam) return;

      const blockedByFilter = await this.dependencies.groupEventController.processMessageFilter(ctx);
      if (blockedByFilter) return;

      await this.dependencies.groupEventController.trackMessage(ctx);
    });

    this.dependencies.bot.on('message:animation', async (ctx: Context) => {
      const blockedBySpam = await this.dependencies.groupEventController.processAntiSpam(ctx);
      if (blockedBySpam) return;

      const blockedByFilter = await this.dependencies.groupEventController.processMessageFilter(ctx);
      if (blockedByFilter) return;

      await this.dependencies.groupEventController.trackMessage(ctx);
    });

    this.dependencies.bot.on('message:contact', async (ctx: Context) => {
      const blockedBySpam = await this.dependencies.groupEventController.processAntiSpam(ctx);
      if (blockedBySpam) return;

      const blockedByFilter = await this.dependencies.groupEventController.processMessageFilter(ctx);
      if (blockedByFilter) return;

      await this.dependencies.groupEventController.trackMessage(ctx);
    });

    this.dependencies.bot.on('message:location', async (ctx: Context) => {
      const blockedBySpam = await this.dependencies.groupEventController.processAntiSpam(ctx);
      if (blockedBySpam) return;

      const blockedByFilter = await this.dependencies.groupEventController.processMessageFilter(ctx);
      if (blockedByFilter) return;

      await this.dependencies.groupEventController.trackMessage(ctx);
    });

    this.dependencies.bot.catch((error: unknown, ctx?: Context) => {
      // Phase U4: never expose err.message to the chat — classify into the
      // unified failure-presentation descriptor and compose localized copy.
      const presentation = classifyFailurePresentation({ error });
      const composed = composeFailurePresentation(presentation);
      const resetsAtLine = composeResetsAtLine(presentation);
      const lines = [
        `${failurePresentationLabel('whatHappened')}: ${composed.whatHappened}`,
        `${failurePresentationLabel('likelyCause')}: ${composed.likelyCause}`,
        `${failurePresentationLabel('nextStep')}: ${composed.nextStep}`,
        ...(composed.tryCommands.length > 0
          ? [`${failurePresentationLabel('try')}: ${composed.tryCommands.join(' | ')}`]
          : []),
        ...(resetsAtLine ? [resetsAtLine] : []),
        presentation.reference ? [`Reference: ${presentation.reference}`] : [],
      ];
      // LogRepo keeps the diagnostic signal but never the raw message (LEI ZERO).
      this.dependencies.logRepo.log(
        'error',
        'BotGateway',
        `Unhandled Telegram error: class=${presentation.taxon.class} code=${presentation.taxon.code} reference=${presentation.reference ?? '-'} severity=${presentation.severity}`,
      );
      // Only reply when we know the chat — update-less errors must not crash.
      if (ctx?.chat) {
        void ctx.reply(lines.join('\n'));
      }
    });

    this.dependencies.bot.on('callback_query:data', async (ctx) => {
      await this.dependencies.callbackController.handleCallback(ctx, ctx.callbackQuery.data);
    });

    // F5e — emoji reactions on approval messages
    const messageReactionFilter = 'message_reaction' as unknown as Parameters<typeof this.dependencies.bot.on>[0];
    this.dependencies.bot.on(messageReactionFilter, async (ctx: Context) => {
      if (!this.dependencies.permissionReactionHandler) return;
      try {
        await this.dependencies.permissionReactionHandler.handleMessageReaction(ctx);
      } catch (error: unknown) {
        // Phase U4: never expose err.message in the log either.
        const presentation = classifyFailurePresentation({ error });
        this.dependencies.logRepo.log(
          'error',
          'BotGateway',
          `message_reaction handler failed: class=${presentation.taxon.class} code=${presentation.taxon.code} reference=${presentation.reference ?? '-'} severity=${presentation.severity}`,
        );
      }
    });
  }

  /**
   * Removes all registered handlers to prevent listener leaks on restart.
   */
  public unregisterHandlers(): void {
    // grammy does not type an unsubscribe API; degrade silently when unavailable.
    const removable = this.dependencies.bot as unknown as { off?: (filter: string) => void };
    const filters = [
      'message:new_chat_members',
      'message:left_chat_member',
      'message:text',
      'callback_query:data',
      'message_reaction',
    ];
    for (const filter of filters) {
      removable.off?.(filter);
    }
  }
}
