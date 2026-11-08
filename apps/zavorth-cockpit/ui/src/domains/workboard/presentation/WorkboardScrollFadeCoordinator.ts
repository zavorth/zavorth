import { onCleanup } from "solid-js";

export class WorkboardScrollFadeCoordinator {
  public static createScrollViewportBinding(metricsUpdateHandler: (targetElement: HTMLElement) => void): (nodeCandidate: Element | undefined) => void {
    let unregisterLifecycleHook = () => {};
    onCleanup(() => unregisterLifecycleHook());

    return (nodeCandidate: Element | undefined) => {
      unregisterLifecycleHook();
      if (!(nodeCandidate instanceof HTMLElement)) {
        return;
      }
      const triggerMetricsEvaluation = () => metricsUpdateHandler(nodeCandidate);
      const resizeSensor = typeof ResizeObserver === "function" ? new ResizeObserver(triggerMetricsEvaluation) : null;
      let scheduledAnimationFrame = 0;

      const trackChildElementGeometries = () => {
        triggerMetricsEvaluation();
        resizeSensor?.disconnect();
        resizeSensor?.observe(nodeCandidate);
        for (const childItem of nodeCandidate.children) {
          resizeSensor?.observe(childItem);
        }
      };

      const mutationSensor = new MutationObserver(() => {
        cancelAnimationFrame(scheduledAnimationFrame);
        scheduledAnimationFrame = requestAnimationFrame(trackChildElementGeometries);
      });

      mutationSensor.observe(nodeCandidate, { childList: true });
      scheduledAnimationFrame = requestAnimationFrame(trackChildElementGeometries);
      nodeCandidate.addEventListener("scroll", triggerMetricsEvaluation, { passive: true });

      unregisterLifecycleHook = () => {
        cancelAnimationFrame(scheduledAnimationFrame);
        resizeSensor?.disconnect();
        mutationSensor.disconnect();
        nodeCandidate.removeEventListener("scroll", triggerMetricsEvaluation);
      };
    };
  }

  public static bindVerticalScrollFade(): (nodeCandidate: Element | undefined) => void {
    return this.createScrollViewportBinding((element) => {
      const computedOverflowStyle = getComputedStyle(element).overflowY;
      const totalScrollSpan = element.scrollHeight - element.clientHeight;
      const isContentScrollable = totalScrollSpan > 1 && (computedOverflowStyle === "auto" || computedOverflowStyle === "scroll");
      const topDistance = isContentScrollable ? Math.max(0, element.scrollTop) : 0;
      const bottomDistance = isContentScrollable ? Math.max(0, totalScrollSpan - element.scrollTop) : 0;
      const effectiveScrollbarThickness = element.offsetWidth - element.clientWidth;

      element.toggleAttribute("data-scrollable", isContentScrollable);
      element.style.setProperty("--workboard-fade-top", `${Math.min(topDistance, 24)}px`);
      element.style.setProperty("--workboard-fade-bottom", `${Math.min(bottomDistance, 24)}px`);
      element.style.setProperty("--workboard-scrollbar-width", `${effectiveScrollbarThickness}px`);
    });
  }

  public static bindHorizontalScrollEdges(): (nodeCandidate: Element | undefined) => void {
    return this.createScrollViewportBinding((element) => {
      const initialChildBounds = element.firstElementChild?.getBoundingClientRect();
      const terminalChildBounds = element.lastElementChild?.getBoundingClientRect();
      const containerViewportBounds = element.getBoundingClientRect();

      element.parentElement?.toggleAttribute(
        "data-scroll-left",
        Boolean(initialChildBounds && terminalChildBounds && Math.min(initialChildBounds.left, terminalChildBounds.left) < containerViewportBounds.left - 1),
      );
      element.parentElement?.toggleAttribute(
        "data-scroll-right",
        Boolean(initialChildBounds && terminalChildBounds && Math.max(initialChildBounds.right, terminalChildBounds.right) > containerViewportBounds.right + 1),
      );
    });
  }
}
