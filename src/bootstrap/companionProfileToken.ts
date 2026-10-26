import { registerDynamicToken } from './ServiceTokens.js';
import type { CompanionProfileService } from '../domain/channels/companion/application/services/CompanionProfileService.js';

/**
 * Single definition point for the CompanionProfileService registry token.
 * Kept in a light module so the companion composition can register the
 * shared, storage-wired instance without every consumer re-deriving the
 * persistence root.
 */
export const CompanionProfileServiceToken = registerDynamicToken<CompanionProfileService>(
  'companion.CompanionProfileService',
);
