import { config } from '../../../../../../../config/index.js';
import type { SurfacePolicyContext } from '../../../../../../../contracts/core/IMessageBroker.js';
import type { TierGuardLike } from '../../../../../../../domain/domain/security/SecurityTierGuard.js';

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
 * Telegram authority context for governed command planes: execute-tier
 * allowance from the gateway-owned tier guard plus the owner/trusted role
 * table from config.
 */
export function buildTelegramPolicyContext(input: {
  tierGuard: TierGuardLike | null;
  userId: string | null;
}): SurfacePolicyContext {
  return {
    buildMode: input.tierGuard?.getOperationBlockReason('exec') === null,
    ownerOrTrusted: isTelegramOwnerOrTrusted(input.userId),
  };
}
