/**
 * Telegram capability descriptor declaration.
 *
 * Telegram owns its platform capability description: readiness, transport,
 * env keys, and operator notes. The platform capability service consults
 * this declaration by channel id and never names the channel.
 */

import { config } from '../../../../../shared/config/index.js';
import type {
  CapabilityDescriptor,
  PlatformCapabilityRuntime,
} from '../../../../../domain/ecosystem/platform-capability/PlatformCapabilityTypes.js';

export function describeTelegramCapability(_runtime: PlatformCapabilityRuntime): CapabilityDescriptor {
  const configured = Boolean(config.telegramBotToken);
  const hasAllowedUsers = config.allowedUserIds.length > 0;

  return {
    platform: 'telegram',
    implementationState: 'full',
    readiness: !configured ? 'disabled' : hasAllowedUsers ? 'ready' : 'partial',
    configured,
    transport: 'native',
    envKeys: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_ALLOWED_USER_IDS'],
    notes: configured
      ? hasAllowedUsers
        ? ['Telegram gateway is configured and can operate normally.']
        : ['Telegram bot token exists, but allowed user ids are missing.']
      : ['Telegram gateway is disabled until TELEGRAM_BOT_TOKEN is configured.'],
  };
}
