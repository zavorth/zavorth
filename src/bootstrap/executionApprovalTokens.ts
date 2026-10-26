import { registerDynamicToken } from './ServiceTokens.js';
import type { ZavorthProactivePermissionService } from '../domain/execution/application/ZavorthProactivePermissionService.js';
import type { PendingExecutionStoreService } from '../domain/execution/infrastructure/PendingExecutionStoreService.js';

/**
 * Canonical execution-approval instances.
 *
 * The control-surface composition registers the SAME permission ledger and
 * pending-execution store the echo runtime resolves approvals through. Any
 * bounded context that needs to born-unapproved actions (companion vigilance,
 * swarm planes, connectors) must resolve these instances instead of creating
 * isolated copies - an approval nobody can see is an approval that never
 * happens. Tokens are born through registerDynamicToken so the registry's
 * anti-forgery validation accepts them.
 */
export const ExecutionApprovalTokens = {
  ProactivePermissionLedger: registerDynamicToken<ZavorthProactivePermissionService>('execution.ProactivePermissionLedger'),
  PendingExecutionStore: registerDynamicToken<PendingExecutionStoreService>('execution.PendingExecutionStore'),
} as const;
