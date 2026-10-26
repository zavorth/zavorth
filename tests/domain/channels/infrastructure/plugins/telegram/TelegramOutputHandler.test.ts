import fs from 'fs';
import os from 'os';
import path from 'path';
import { TelegramOutputHandler } from '../../../../../../src/domain/channels/infrastructure/plugins/telegram/TelegramOutputHandler';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('TelegramOutputHandler', () => {
  it('envia wav como audio no Telegram em vez de voice note', async () => {
    const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-telegram-output-'));
    const wavPath = path.join(tempDir, 'reply.wav');
    await fs.promises.writeFile(wavPath, 'wav');

    const audioHandler = asPartial({
      synthesize: jest.fn(async () => wavPath),
      cleanup: jest.fn(),
    });

    const handler = new TelegramOutputHandler(audioHandler);
    const ctx = asPartial({
      chat: { id: 42 },
      api: {
        sendChatAction: jest.fn().mockResolvedValue(undefined),
      },
      replyWithAudio: jest.fn().mockResolvedValue(undefined),
      replyWithVoice: jest.fn().mockResolvedValue(undefined),
      reply: jest.fn().mockResolvedValue(undefined),
    });

    await handler.sendAudio(ctx, 'Resposta em audio.');

    expect(ctx.api.sendChatAction).toHaveBeenCalledWith(42, 'record_voice');
    expect(ctx.replyWithAudio).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      caption: 'Audio response',
    }));
    expect(ctx.replyWithVoice).not.toHaveBeenCalled();
    expect(audioHandler.cleanup).toHaveBeenCalledWith(wavPath);

    await fs.promises.rm(tempDir, { recursive: true, force: true });
  });

  it('delivers progressive streaming with first paint latency under 2s and preserves replyToMessageId (F17.4)', async () => {
    const handler = new TelegramOutputHandler();

    async function* testStream(): AsyncIterable<string> {
      yield 'Initial fast chunk. ';
      yield 'Second progressive chunk. ';
      yield 'Final concluding thought.';
    }

    const editMessageTextMock = jest.fn().mockResolvedValue(undefined);
    const replyMock = jest.fn().mockResolvedValue({ message_id: 999 });
    const ctx = asPartial({
      chat: { id: 1001 },
      api: {
        editMessageText: editMessageTextMock,
      },
      reply: replyMock,
    });

    const result = await handler.streamProgressiveText(ctx, testStream(), {
      replyToMessageId: 888,
      throttleIntervalMs: 50,
    });

    expect(result.messageId).toBe(999);
    expect(result.chatId).toBe('1001');
    expect(result.firstPaintLatencyMs).toBeLessThan(2000);
    expect(result.totalLatencyMs).toBeGreaterThanOrEqual(result.firstPaintLatencyMs);
    expect(result.replyToMessageId).toBe(888);
    expect(result.text).toBe('Initial fast chunk. Second progressive chunk. Final concluding thought.');

    // Initial call used reply with replyToMessageId preserved
    expect(replyMock).toHaveBeenCalledWith(
      'Initial fast chunk. ',
      expect.objectContaining({ reply_parameters: { message_id: 888 } }),
    );
    // Subsequent edits performed
    expect(editMessageTextMock).toHaveBeenCalled();
  });

  it('preserves photo attachment and caption during progressive streaming (F17.4)', async () => {
    const handler = new TelegramOutputHandler();

    async function* photoStream(): AsyncIterable<string> {
      yield 'Photo caption part 1. ';
      yield 'Photo caption part 2.';
    }

    const editMessageCaptionMock = jest.fn().mockResolvedValue(undefined);
    const replyWithPhotoMock = jest.fn().mockResolvedValue({ message_id: 777 });
    const ctx = asPartial({
      chat: { id: 2002 },
      api: {
        editMessageCaption: editMessageCaptionMock,
      },
      replyWithPhoto: replyWithPhotoMock,
    });

    const result = await handler.streamProgressiveText(ctx, photoStream(), {
      photo: 'https://example.com/test.jpg',
      caption: '[Slash Command]',
      replyToMessageId: 555,
      throttleIntervalMs: 50,
    });

    expect(result.messageId).toBe(777);
    expect(result.hasPhoto).toBe(true);
    expect(result.firstPaintLatencyMs).toBeLessThan(2000);
    expect(replyWithPhotoMock).toHaveBeenCalledWith(
      'https://example.com/test.jpg',
      expect.objectContaining({
        caption: expect.stringContaining('[Slash Command]'),
        reply_parameters: { message_id: 555 },
      }),
    );
  });
});
