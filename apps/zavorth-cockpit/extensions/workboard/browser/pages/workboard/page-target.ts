import * as TargetDomain from "../../../../../ui/src/domains/workboard/routing/WorkboardPageTargetCoordinator.ts";

export const workboardPageTarget = (boardId?: string): TargetDomain.SovereignWorkboardPageTarget =>
  TargetDomain.WorkboardPageTargetCoordinator.resolveTargetDescriptor(boardId);
