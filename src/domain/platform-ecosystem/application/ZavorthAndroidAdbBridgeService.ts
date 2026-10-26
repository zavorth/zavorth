/**
 * Canonical implementation moved to src/hardware/ZavorthAndroidAdbBridgeService.ts.
 * This module re-exports it so existing imports keep working while the
 * duplicate implementation is retired.
 */
export {
  ZavorthAndroidAdbBridgeService,
  type ZavorthAdbCommandResult,
  type ZavorthAdbRunOptions,
  type ZavorthAdbRunner,
} from '../../../hardware/ZavorthAndroidAdbBridgeService.js';
