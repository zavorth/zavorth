import type {
  ZavorthReplayLearningArtifactEntry,
  MemoryPlaneSnapshot,
} from '../../workspace/application/ZavorthReplayLearningControlPlaneService.js';
import type { WorkflowRunSnapshot } from '../../execution/application/WorkflowRunService.js';

export function resolveReplayLearningResumeReady(
  memoryPlane: MemoryPlaneSnapshot,
  workflowRuns: WorkflowRunSnapshot[],
  artifacts: ZavorthReplayLearningArtifactEntry[],
): boolean {
  const replayEntry = memoryPlane?.replay?.recommendedEntry || null;
  return Boolean(
    (replayEntry && replayEntry.kind !== 'fresh')
    || workflowRuns.some((run) => Boolean(run.resume_stage))
    || artifacts.some((entry) => entry.reusable),
  );
}

export function resolveReplayLearningRestoreReady(
  memoryPlane: MemoryPlaneSnapshot,
  workflowRuns: WorkflowRunSnapshot[],
): boolean {
  return Boolean(
    Number(memoryPlane?.workspace?.continuityRecommendations?.length || 0) > 0
    || Number(memoryPlane?.workspace?.workflowRecommendations?.length || 0) > 0
    || workflowRuns.some((run) => Boolean(run.resume_prompt || run.resume_stage)),
  );
}
