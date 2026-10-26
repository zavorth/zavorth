/**
 * Canonical tenant context contract for surface consumption.
 *
 * The authoritative shape lives in src/contracts/TenantContext.ts (the
 * cross-context DTO root); this module is the surface-facing consumption
 * alias so session lifecycle code depends on its own context contract
 * without duplicating the type.
 */
export type {
  TenantBoundary,
  TenantContext,
  TenantType,
} from '../../../../../contracts/core/TenantContext.js';
