/**
 * Compile-time binding between the concrete memory collaborators and the
 * mirrors the guarded memory domain tier reads. Every assignment below IS a
 * drift check: if a concrete shape changes and a mirror does not, tsc fails
 * here instead of letting the port silently lie.
 */

import { MemoryService } from '../../../../src/domain/memory/infrastructure/persistence/MemoryService.js';
import { MemoryWriteWorker } from '../../../domain/memory/application/services/MemoryWriteWorker.js';
import { HybridMemoryService } from '../../../domain/memory/application/HybridMemoryService.js';
import { sharedGovernanceMetrics } from '../../../domain/observability/governanceMetrics.js';
import { IntraTurnCompactor } from '../../../domain/execution/infrastructure/agent/flows/IntraTurnCompactor.js';
import { WorkflowRunService } from '../../../domain/execution/application/WorkflowRunService.js';
import type {
  compactIntraTurnMessages,
  GovernanceMetricsLedgerPort,
  HybridMemoryRecallPort,
  MemoryStorePort,
  MemoryWriteWorkerPort,
  WorkflowRunListerPort,
} from '../../../contracts/runtime/MemoryRuntimePort.js';

const asMemoryStore: (m: MemoryService) => MemoryStorePort = (m) => m;
const asMemoryWriteWorker: (w: MemoryWriteWorker) => MemoryWriteWorkerPort = (w) => w;
const asHybridMemoryRecall: (h: HybridMemoryService) => HybridMemoryRecallPort = (h) => h;
const asWorkflowRunLister: (s: WorkflowRunService) => WorkflowRunListerPort = (s) => s;
const asGovernanceMetricsLedger: () => GovernanceMetricsLedgerPort = sharedGovernanceMetrics;
const asIntraTurnCompactor: typeof compactIntraTurnMessages = IntraTurnCompactor.compact.bind(IntraTurnCompactor);

export const memoryRuntimePortBindings = {
  asMemoryStore,
  asMemoryWriteWorker,
  asHybridMemoryRecall,
  asWorkflowRunLister,
  asGovernanceMetricsLedger,
  asIntraTurnCompactor,
};
