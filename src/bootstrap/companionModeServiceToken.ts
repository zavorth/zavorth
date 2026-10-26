import { registerDynamicToken } from './ServiceTokens.js';
import type { CompanionModeService } from '../domain/channels/companion/application/services/CompanionModeService.js';

/**
 * Single definition point for the CompanionModeService registry token. Kept
 * in a light module so consumers outside the companion composition (e.g.
 * the /companion command descriptor) can resolve the registered, bus-wired
 * instance without importing the whole composition graph.
 */
export const CompanionModeServiceToken = registerDynamicToken<CompanionModeService>(
  'companion.CompanionModeService',
);
