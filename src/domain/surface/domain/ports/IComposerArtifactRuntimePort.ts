/**
 * Consumer-owned runtime ports for the composer services.
 *
 * The composer action and catalog application services isolate the legacy
 * runtime collaborators (artifact captioning, workflow run reading and the
 * task status vocabulary) behind these seams; the concrete services stay in
 * their legacy roots, bound by infrastructure adapters.
 */
import type { ArtifactRecord } from '../../../../contracts/core/ArtifactContract.js';
import type { Task } from '../../../../contracts/core/TaskContract.js';
import type { WorkflowRunSnapshot } from '../../../../contracts/workflow/WorkflowRunTypesContract.js';

export interface IComposerArtifactRuntimePort {
  buildCaption(taskId: string, artifact: Partial<ArtifactRecord> | null | undefined): string;
}

export interface IComposerWorkflowRunReaderPort {
  getRun(workflowRunId: string): WorkflowRunSnapshot | null;
}

export interface IComposerTaskStatusFormatterPort {
  formatTaskStatus(task: Task): string;
}
