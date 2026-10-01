import { logger } from '../../../../../logger.js';
import { Context, InputFile } from 'grammy';
import type { Message } from '@grammyjs/types';
import fs from 'fs';
import path from 'path';
import { config } from '../../../../../config/index.js';
import { buildCapabilityProvisionHint, isCapabilityUnavailableError } from '../../../../../services/OptionalCapabilityGuard.js';
import { AudioHandler } from '../../../../../gateways/channels/telegram/AudioHandler.js';
const TELEGRAM_MAX_LENGTH = 4096;

export interface OutputResult {
  text: string;
  isAudio: boolean;
  isFile: boolean;
  fileName?: string;
}

interface AudioOptions {
  caption?: string;
  title?: string;
}

interface TelegramApiError {
  error_code: number;
  parameters?: {
    retry_after?: number;
  };
  message?: string;
}

export interface TelegramStreamingOptions {
  replyToMessageId?: number;
  photo?: string | InputFile;
  caption?: string;
  throttleIntervalMs?: number;
}

export interface TelegramStreamingResult {
  messageId: number | null;
  chatId: string | null;
  text: string;
  firstPaintLatencyMs: number;
  totalLatencyMs: number;
  replyToMessageId?: number;
  hasPhoto?: boolean;
}

/**
 * TelegramOutputHandler - Gerencia as estrategias de output do bot.
 */
export class TelegramOutputHandler {
  private readonly audioHandler: AudioHandler;

  constructor(audioHandler?: AudioHandler) {
    this.audioHandler = audioHandler || new AudioHandler();
  }

  public async send(ctx: Context, result: OutputResult): Promise<void> {
    try {
      if (result.isAudio) {
        await this.sendAudio(ctx, result.text);
      } else if (result.isFile) {
        await this.sendFile(ctx, result.text, result.fileName || 'document.md');
      } else {
        await this.sendText(ctx, result.text);
      }
    } catch (error: unknown) {logger.error(`[OutputHandler] Error sending response: ${error}`);
      await this.sendError(ctx, 'Failed to send response. Please try again.');
    }
  }

  public async sendText(ctx: Context, text: string): Promise<void> {
    if (text.length <= TELEGRAM_MAX_LENGTH) {
      await this.safeSend(ctx, text);
      return;
    }

    const chunks = this.splitIntoChunks(text, TELEGRAM_MAX_LENGTH);
    for (const chunk of chunks) {
      await this.safeSend(ctx, chunk);
      await this.sleep(300);
    }
  }

  public async streamProgressiveText(
    ctx: Context,
    stream: AsyncIterable<string>,
    options: TelegramStreamingOptions = {},
  ): Promise<TelegramStreamingResult> {
    const startTime = Date.now();
    let firstPaintLatencyMs = 0;
    let accumulatedText = '';
    let messageId: number | null = null;
    const chatId = ctx.chat?.id != null ? String(ctx.chat.id) : null;
    const throttleMs = Math.max(100, options.throttleIntervalMs ?? 400);
    let lastEditTime = 0;
    let pendingEdit = false;

    const performEdit = async (text: string) => {
      if (messageId === null || !ctx.chat) return;
      try {
        const hasPhotoMethod = typeof (ctx as unknown as { replyWithPhoto?: unknown }).replyWithPhoto === 'function';
        if (options.photo && hasPhotoMethod && ctx.api && typeof ctx.api.editMessageCaption === 'function') {
          const caption = text.slice(0, 1024);
          await ctx.api.editMessageCaption(ctx.chat.id, messageId, { caption });
        } else if (ctx.api && typeof ctx.api.editMessageText === 'function') {
          await ctx.api.editMessageText(ctx.chat.id, messageId, text.slice(0, TELEGRAM_MAX_LENGTH));
        }
      } catch (err: unknown) {
        const errStr = String(err);
        if (!errStr.includes('message is not modified') && !errStr.includes('MESSAGE_NOT_MODIFIED')) {
          logger.warn(`[OutputHandler] Failed to edit progressive stream chunk: ${err}`);
        }
      }
    };

    for await (const chunk of stream) {
      if (!chunk) continue;
      accumulatedText += chunk;

      if (messageId === null) {
        firstPaintLatencyMs = Date.now() - startTime;
        const hasPhotoMethod = typeof (ctx as unknown as { replyWithPhoto?: (photo: unknown, opts?: unknown) => Promise<{ message_id?: number }> }).replyWithPhoto === 'function';
        if (options.photo && hasPhotoMethod) {
          const photoOpts: Record<string, unknown> = {
            caption: (options.caption ? `${options.caption}\n\n` : '') + accumulatedText.slice(0, 1024),
          };
          if (options.replyToMessageId) {
            photoOpts.reply_parameters = { message_id: options.replyToMessageId };
            photoOpts.reply_to_message_id = options.replyToMessageId;
          }
          const sent = await (ctx as unknown as { replyWithPhoto: (photo: unknown, opts?: unknown) => Promise<{ message_id?: number }> }).replyWithPhoto(options.photo, photoOpts);
          messageId = sent?.message_id != null ? Number(sent.message_id) : null;
        } else {
          const replyOpts: Record<string, unknown> = {};
          if (options.replyToMessageId) {
            replyOpts.reply_parameters = { message_id: options.replyToMessageId };
            replyOpts.reply_to_message_id = options.replyToMessageId;
          }
          const sent = await ctx.reply(
            accumulatedText.slice(0, TELEGRAM_MAX_LENGTH),
            Object.keys(replyOpts).length > 0 ? (replyOpts as never) : undefined,
          );
          messageId = sent?.message_id != null ? Number(sent.message_id) : null;
        }
        lastEditTime = Date.now();
      } else {
        const now = Date.now();
        if (now - lastEditTime >= throttleMs) {
          await performEdit(accumulatedText);
          lastEditTime = Date.now();
          pendingEdit = false;
        } else {
          pendingEdit = true;
        }
      }
    }

    if (messageId === null) {
      firstPaintLatencyMs = Date.now() - startTime;
      const sent = await ctx.reply('');
      messageId = sent?.message_id != null ? Number(sent.message_id) : null;
    } else if (pendingEdit) {
      await performEdit(accumulatedText);
    }

    const totalLatencyMs = Date.now() - startTime;

    return {
      messageId,
      chatId,
      text: accumulatedText,
      firstPaintLatencyMs,
      totalLatencyMs,
      replyToMessageId: options.replyToMessageId,
      hasPhoto: Boolean(options.photo),
    };
  }

  public async sendFile(ctx: Context, content: string, fileName: string): Promise<void> {
    const filePath = path.join(config.tmpDir, fileName);

    try {
      if (!fs.existsSync(config.tmpDir)) {
        fs.mkdirSync(config.tmpDir, { recursive: true });
      }

      fs.writeFileSync(filePath, content, 'utf-8');

      await ctx.replyWithDocument(new InputFile(filePath, fileName), {
        caption: `Generated document: ${fileName}`,
      });
    } catch (error: unknown) {logger.error(`[OutputHandler] Error sending file: ${error}`);
      await this.sendText(ctx, `Could not generate file. Text content:\n\n${content}`);
    } finally {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }
  }

  /**
   * Synthesizes TTS and sends as voice note or audio depending on the generated format.
   */
  public async sendAudio(ctx: Context, text: string): Promise<void> {
    try {
      await ctx.api.sendChatAction(ctx.chat!.id, 'record_voice');

      let audioPath: string | null = null;
      try {
        audioPath = await this.audioHandler.synthesize(text);
      } catch (error: unknown) {if (isCapabilityUnavailableError(error)) {
          await this.sendText(
            ctx,
            `The audio response requested the optional media capability, which is not yet active on this host.\n${buildCapabilityProvisionHint(error.capabilityId)}\n\nText response:\n\n${text}`,
          );
          return;
        }
        throw error;
      }

      if (audioPath && fs.existsSync(audioPath)) {
        const file = new InputFile(audioPath, path.basename(audioPath));
        await this.sendTelegramAudio(ctx, file, audioPath);
        this.audioHandler.cleanup(audioPath);
        logger.info('[OutputHandler] Audio sent successfully.');
        return;
      }

      logger.warn('[OutputHandler] TTS failed, sending as text.');
      await this.sendText(ctx, text);
    } catch (error: unknown) {logger.error(`[OutputHandler] Error sending audio: ${error}`);
      await this.sendText(ctx, `Failed to generate audio. Text response:\n\n${text}`);
    }
  }

  public async sendError(ctx: Context, errorMessage: string): Promise<void> {
    await this.safeSend(ctx, `Warning: ${errorMessage}`);
  }

  private async sendTelegramAudio(ctx: Context, file: InputFile, filePath: string): Promise<void> {
    const preferVoice = /\.(ogg|opus)$/i.test(filePath);

    if (preferVoice && typeof ctx.replyWithVoice === 'function') {
      await (ctx.replyWithVoice as (file: InputFile) => Promise<Message>)(file);
      return;
    }

    if (typeof ctx.replyWithAudio === 'function') {
      await (ctx.replyWithAudio as (file: InputFile, options?: AudioOptions) => Promise<Message>)(file, {
        caption: 'Audio response',
        title: path.basename(filePath),
      });
      return;
    }

    if (typeof ctx.replyWithVoice === 'function') {
      await (ctx.replyWithVoice as (file: InputFile) => Promise<Message>)(file);
      return;
    }

    throw new Error('No audio sending method available on Telegram.');
  }

  private splitIntoChunks(text: string, maxLength: number): string[] {
    const chunks: string[] = [];
    let remaining = text;

    while (remaining.length > 0) {
      if (remaining.length <= maxLength) {
        chunks.push(remaining);
        break;
      }

      let splitIndex = remaining.lastIndexOf('\n', maxLength);
      if (splitIndex === -1 || splitIndex < maxLength * 0.5) {
        splitIndex = remaining.lastIndexOf(' ', maxLength);
      }
      if (splitIndex === -1 || splitIndex < maxLength * 0.3) {
        splitIndex = maxLength;
      }

      chunks.push(remaining.substring(0, splitIndex));
      remaining = remaining.substring(splitIndex).trimStart();
    }

    return chunks;
  }

  private async safeSend(ctx: Context, text: string): Promise<void> {
    try {
      await ctx.reply(text);
    } catch (error: unknown) {const telegramError = error as TelegramApiError;
      if (telegramError?.error_code === 429) {
        const retryAfter = telegramError?.parameters?.retry_after || 5;
        await this.sleep(retryAfter * 1000);
        await ctx.reply(text);
        return;
      }

      if (telegramError?.error_code === 403) {
        logger.warn('[OutputHandler] User blocked the bot. Message discarded.');
        return;
      }

      throw error;
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
