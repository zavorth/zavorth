import { registerDynamicToken } from './ServiceTokens.js';
import type { CompanionOnboardingService } from '../domain/channels/companion/application/services/CompanionOnboardingService.js';

/**
 * Single definition point for the CompanionOnboardingService registry token.
 * Kept in a light module so consumers outside the companion composition
 * (e.g. the /companion command descriptor) can resolve the registered,
 * discovery-wired instance without importing the whole composition graph.
 */
export const CompanionOnboardingToken = registerDynamicToken<CompanionOnboardingService>(
  'companion.CompanionOnboardingService',
);
