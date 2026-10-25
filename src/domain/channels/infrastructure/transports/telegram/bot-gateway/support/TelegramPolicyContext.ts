import { config } from '../../../../../../../config/index.js';
import type { SurfacePolicyContext } from '../../../../../../../contracts/core/IMessageBroker.js';

type ModeManagerLike = { isSufficientFor(operationType: string): boolean };

function isTelegramOwnerOrTrusted(userId: string | null): boolean {
  const roles = (config.telegramUserRoles[String(userId || '').trim()] || [])
    .map((role) =>
      String(role || '')
        .trim()
        .toLowerCase(),
    )
    .filter(Boolean);
  return roles.some((role) => ['owner', 'trusted'].includes(role));
}

/**
 * Telegram authority context for governed command planes: BUILD mode from the
 * central mode manager plus the owner/trusted role table from config.
 */
export function buildTelegramPolicyContext(input: {
  modeManager: ModeManagerLike | null;
  userId: string | null;
}): SurfacePolicyContext {
  return {
    buildMode: input.modeManager?.isSufficientFor('exec') === true,
    ownerOrTrusted: isTelegramOwnerOrTrusted(input.userId),
  };
}
