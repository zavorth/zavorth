/**
 * Telegram setup guidance declaration.
 *
 * Telegram owns its setup copy: env vars written by the setup guide, apply
 * summary, next steps, and the operator action hint. Central services
 * consult this declaration through the setup guidance registry and never
 * name the channel.
 */

import { config } from '../../../../../shared/config/index.js';
import type { ChannelSetupGuidance } from '../../../application/setup-guidance/ChannelSetupGuidanceContract.js';

export const telegramSetupGuidance: ChannelSetupGuidance = {
  channelId: 'telegram',
  modes: ['native'],
  envVars: [
    {
      key: 'TELEGRAM_BOT_TOKEN',
      inputField: 'botToken',
      envFallback: 'TELEGRAM_BOT_TOKEN',
    },
    {
      key: 'TELEGRAM_ALLOWED_USER_IDS',
      inputField: 'allowedUserIds',
      envFallback: 'TELEGRAM_ALLOWED_USER_IDS',
    },
    {
      key: 'TELEGRAM_USER_ROLES',
      inputField: 'userRoles',
      envFallback: 'TELEGRAM_USER_ROLES',
    },
  ],
  applySummary: {
    '*': 'Telegram is ready for final configuration in the .env file.',
  },
  nextSteps: {
    '*': [
      'Fill in TELEGRAM_BOT_TOKEN and TELEGRAM_ALLOWED_USER_IDS if they are still empty.',
      'Start the supervised runtime and use /start to validate the connection.',
      'Run npm run ops:ready to verify the official host after bootstrap.',
    ],
  },
  actionHint: {
    '*': {
      ready: 'Use /help in Telegram to navigate commands and keep the session alive.',
    },
  },
  channelProviderProbe: true,
  resolveProbeCheckedTarget: ({ fallbackTarget }) =>
    String(config.telegramBotToken || '').trim()
      ? 'https://api.telegram.org/bot<token>/getMe'
      : fallbackTarget,
  isRuntimeReady: () =>
    Boolean(
      String(config.telegramBotToken || '').trim()
      && (config.allowedUserIds || []).length > 0,
    ),
};
