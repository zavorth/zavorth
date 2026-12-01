import type { LineRange } from './GhostStreamerTypes.js';
import { GhostStreamerState } from './GhostStreamerState.js';
import { DocumentModel } from './DocumentModel.js';
import { DiffReviewState } from './DiffReviewState.js';
import type { DiffSummary } from './DiffTypes.js';

export interface FastApplyPlan {
  readonly filePath: string;
  readonly targetRange: LineRange;
  readonly replacementCode: string;
  readonly actionDescription?: string;
}

export interface FastApplyResult {
  readonly updatedDocument: DocumentModel;
  readonly reviewState: DiffReviewState;
  readonly streamerState: GhostStreamerState;
  readonly summary: DiffSummary;
}

export class FastApplyCoordinator {
  public executeFastApply(
    document: DocumentModel,
    plan: FastApplyPlan,
  ): FastApplyResult {
    const streamer = new GhostStreamerState()
      .startStreaming(plan.filePath, plan.targetRange, plan.replacementCode)
      .finishStreaming();

    const originalLines = document.currentContent.split('\n');
    const replacementLines = plan.replacementCode.split('\n');

    const startIdx = Math.max(0, plan.targetRange.startLine - 1);
    const deleteCount = Math.max(0, plan.targetRange.endLine - plan.targetRange.startLine + 1);

    const nextLines = [...originalLines];
    nextLines.splice(startIdx, deleteCount, ...replacementLines);
    const nextContent = nextLines.join('\n');

    const updatedDocument = document.updateContent(nextContent);
    const reviewState = new DiffReviewState(document.originalContent, nextContent);

    return {
      updatedDocument,
      reviewState,
      streamerState: streamer,
      summary: reviewState.summary,
    };
  }

  public simulateStreamingSteps(
    plan: FastApplyPlan,
    stepCount = 3,
  ): readonly GhostStreamerState[] {
    const states: GhostStreamerState[] = [];
    const tokens = plan.replacementCode;
    const chunkSize = Math.max(1, Math.ceil(tokens.length / stepCount));

    let current = new GhostStreamerState().startStreaming(plan.filePath, plan.targetRange);
    states.push(current);

    for (let i = 0; i < stepCount; i += 1) {
      const chunk = tokens.slice(i * chunkSize, (i + 1) * chunkSize);
      const progress = Math.round(((i + 1) / stepCount) * 100);
      current = current.appendTokens(chunk, plan.targetRange, progress);
      states.push(current);
    }

    states.push(current.finishStreaming());
    return states;
  }
}
