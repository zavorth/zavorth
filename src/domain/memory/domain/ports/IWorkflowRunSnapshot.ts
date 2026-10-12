/**
 * Consumer-owned port for reading workflow run snapshots.
 *
 * The memory context's operational-memory tier only needs read-only run
 * listing; the concrete workflow services stay behind this structural port.
 * The shape mirrors WorkflowRunListerPort from
 * src/contracts/runtime/MemoryRuntimePort.ts and is satisfied by the
 * concrete services and by deterministic test fakes.
 */
import type { WorkflowRunSnapshot } from '../../../../contracts/workflow/WorkflowRunTypesContract.js';

export interface IWorkflowRunSnapshot {
  listRuns(input: {
    workspace?: string | null;
    limit?: number;
    statuses?: WorkflowRunSnapshot['status'][];
  }): WorkflowRunSnapshot[];
}
