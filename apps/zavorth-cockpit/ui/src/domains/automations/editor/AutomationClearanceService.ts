import { onSettled } from "solid-js";
import { createResizeObserver } from "../../../lib/reactive/observers.ts";

export class AutomationClearanceCoordinator {
  public static createClearance() {
    let footerElement!: HTMLElement;

    const measureAndApplyClearance = () => {
      const scrollContainer = footerElement.closest<HTMLElement>(".content");
      if (!scrollContainer) {
        return;
      }
      const existingPadding = getComputedStyle(scrollContainer).paddingBlockEnd;
      scrollContainer.style.scrollPaddingBlockEnd = `calc(${footerElement.getBoundingClientRect().height}px + ${existingPadding})`;
    };

    createResizeObserver(() => {
      const scrollContainer = footerElement.closest<HTMLElement>(".content");
      return scrollContainer ? [footerElement, scrollContainer] : [footerElement];
    }, measureAndApplyClearance);

    onSettled(() => {
      const scrollContainer = footerElement.closest<HTMLElement>(".content");
      if (!scrollContainer) {
        return undefined;
      }
      const baselinePadding = scrollContainer.style.scrollPaddingBlockEnd;
      measureAndApplyClearance();
      return () => {
        scrollContainer.style.scrollPaddingBlockEnd = baselinePadding;
      };
    });

    return (element: HTMLElement) => {
      footerElement = element;
    };
  }
}

export const createCronEditorClearance = AutomationClearanceCoordinator.createClearance;
