import { registerDynamicToken } from './ServiceTokens.js';
import type { UnifiedSchedulerBrakeService } from '../domain/execution/application/services/scheduler/UnifiedSchedulerBrakeService.js';

/**
 * Single definition point for the UnifiedSchedulerBrake registry token. Kept
 * in a light module so the /automation command descriptor can resolve the
 * boot-wired instance (engine + autonomy plane + maintenance cycle) without
 * importing the foundation composition graph.
 */
export const UnifiedSchedulerBrakeToken = registerDynamicToken<UnifiedSchedulerBrakeService>(
  'scheduler.UnifiedSchedulerBrake',
);
