import { registerDynamicToken } from './ServiceTokens.js';
import type { SparkRegistryService } from '../domain/ecosystem/sparks/application/services/SparkRegistryService.js';

/**
 * Single definition point for the SparkRegistryService registry token.
 * Kept in a light module so consumers outside the spark composition
 * can resolve the registered instance without importing the whole composition graph.
 */
export const SparkRegistryToken = registerDynamicToken<SparkRegistryService>(
  'ecosystem.SparkRegistryService',
);