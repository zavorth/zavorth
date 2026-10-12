/**
 * Binds the composer runtime ports to the legacy services-root concretes
 * until their owning drains land.
 */
import { ArtifactPipelineService } from '../../../../services/ArtifactPipelineService.js';
import { WorkflowRunService } from '../../../../services/WorkflowRunService.js';
import { RecentTaskResolver } from '../../../../services/RecentTaskResolver.js';
import type {
  IComposerArtifactRuntimePort,
  IComposerTaskStatusFormatterPort,
  IComposerWorkflowRunReaderPort,
} from '../../domain/ports/IComposerArtifactRuntimePort.js';

export function createDefaultComposerArtifactRuntime(): IComposerArtifactRuntimePort {
  return new ArtifactPipelineService();
}

export function createDefaultComposerWorkflowRunReader(): IComposerWorkflowRunReaderPort {
  return new WorkflowRunService();
}

export const defaultComposerTaskStatusFormatter: IComposerTaskStatusFormatterPort = {
  formatTaskStatus: (task) => RecentTaskResolver.formatTaskStatus(task),
};
