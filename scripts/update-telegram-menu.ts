import { Bot } from 'grammy';
import { config } from '../src/shared/config/index.js';
import { TelegramMenuController } from '../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramMenuController.ts.js';
import dotenv from 'dotenv';

dotenv.config();

async function updateMenu() {
  if (!config.telegramBotToken) {
    console.error('❌ Error: TELEGRAM_BOT_TOKEN not found in .env');
    process.exit(1);
  }

  console.log('🔄 Updating Telegram command menu...');
  const bot = new Bot(config.telegramBotToken);
  const menuController = new TelegramMenuController(bot);

  try {
    await menuController.registerTelegramMenu();
    console.log('✅ Telegram menu updated successfully!');
    console.log('Note: It may take a few minutes for the Telegram app cache to update on your phone.');
  } catch (error: unknown) {

    console.error('❌ Failed to update menu:', error.message);
  }
}

updateMenu();
