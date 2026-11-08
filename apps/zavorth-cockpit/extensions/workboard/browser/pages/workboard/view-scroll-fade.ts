import * as ScrollFadeDomain from "../../../../../ui/src/domains/workboard/presentation/WorkboardScrollFadeCoordinator.ts";

export const workboardScrollFadeRef = (): ((el: Element | undefined) => void) =>
  ScrollFadeDomain.WorkboardScrollFadeCoordinator.bindVerticalScrollFade();

export const boardScrollEdgesRef = (): ((el: Element | undefined) => void) =>
  ScrollFadeDomain.WorkboardScrollFadeCoordinator.bindHorizontalScrollEdges();
