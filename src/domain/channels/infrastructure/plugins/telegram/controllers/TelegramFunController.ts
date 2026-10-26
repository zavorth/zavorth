import { Context, Api } from 'grammy';
import { FunGamesService } from '../../../../../../application/services/FunGamesService.js';
import { safeParseInt } from '../../../../../../ai-gateway/shared/utils/safeParseInt.js';

export class TelegramFunController {
  constructor(
    private funGamesService: FunGamesService,
    private botApi: Api,
  ) {}

  public async handle(ctx: Context, commandType: string, args?: string): Promise<void> {
    try {
      if (commandType === '/roll') {
        const sides = safeParseInt(args, 6);
        await ctx.reply(this.funGamesService.rollDice(sides), { parse_mode: 'Markdown' });
        return;
      }

      if (commandType === '/coinflip') {
        await ctx.reply(this.funGamesService.flipCoin(), { parse_mode: 'Markdown' });
        return;
      }

      if (commandType === '/8ball') {
        await ctx.reply(this.funGamesService.magic8Ball(args), { parse_mode: 'Markdown' });
        return;
      }

      if (commandType === '/roulette') {
        await ctx.reply(this.funGamesService.russianRoulette(), { parse_mode: 'Markdown' });
        return;
      }

      if (commandType === '/joke') {
        const loadingMessage = await ctx.reply('Thinking of something mildly cursed and funny...');
        const joke = await this.funGamesService.tellAJoke();
        await this.botApi.editMessageText(ctx.chat!.id, loadingMessage.message_id, joke, { parse_mode: 'Markdown' });
      }
    } catch (error: unknown) {
      await ctx.reply('I cannot run games right now.', {
        reply_to_message_id: ctx.message?.message_id,
      });
    }
  }
}
