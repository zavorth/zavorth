import fs from 'fs';
import os from 'os';
import path from 'path';
import { TelegramOutputHandler } from '../../src/telegram/TelegramOutputHandler';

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
});
