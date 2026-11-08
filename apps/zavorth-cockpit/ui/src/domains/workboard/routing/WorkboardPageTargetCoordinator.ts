import { WORKBOARD_ALL_BOARDS_FILTER } from "../../../../../extensions/workboard/browser/lib/workboard/board-filter.ts";

export interface SovereignWorkboardPageTarget {
  readonly id: "workboard";
  readonly path: readonly string[];
}

export class WorkboardPageTargetCoordinator {
  public static resolveTargetDescriptor(targetBoardId?: string): SovereignWorkboardPageTarget {
    return {
      id: "workboard",
      path: targetBoardId && targetBoardId !== WORKBOARD_ALL_BOARDS_FILTER ? [targetBoardId] : [],
    };
  }
}
