import type { ServiceToken } from './ServiceTokens.js';
import type { ZavorthProactivePermissionService } from '../services/ZavorthProactivePermissionService.js';
import type { PendingExecutionStoreService } from '../domain/execution/infrastructure/PendingExecutionStoreService.js';

/**
 * Canonical execution-approval instances.
 *
 * The control-surface composition registers the SAME permission ledger and
 * pending-execution store the echo runtime resolves approvals through. Any
 * bounded context that needs to born-unapproved actions (companion vigilance,
 * swarm planes, connectors) must resolve these instances instead of creating
 * isolated copies — an approval nobody can see is an approval that never
 * happens.
 */
export const ExecutionApprovalTokens = {
  ProactivePermissionLedger: {
    id: Symbol.for('zavorth.ProactivePermissionLedger'),
    description: 'Canonical proactive permission ledger shared by every surface that requests approvals.',
  } as ServiceToken<ZavorthProactivePermissionService>,
  PendingExecutionStore: {
    id: Symbol.for('zavorth.PendingExecutionStore'),
    description: 'Canonical pending-execution store the echo runtime resolves approvals from.',
  } as ServiceToken<PendingExecutionStoreService>,
} as const;
