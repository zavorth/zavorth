/**
 * @deprecated Renamed to `ProviderVersionQuarantineService` to avoid colliding
 * with `src/domain/ecosystem/application/CapabilityLifecycleService.ts`.
 * Retained as a thin compatibility barrel until final deprecation sweep.
 */
export {
  ProviderVersionQuarantineService as CapabilityLifecycleService,
  ProviderVersionQuarantineService,
  type CapabilityQuarantine,
  type CapabilityVersionEntry,
} from './ProviderVersionQuarantineService.js';
