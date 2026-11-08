import {
  getQueriesForElement,
  type render as testingLibraryRender,
} from "@solidjs/testing-library";
import { hydrate, render, type JSX } from "@solidjs/web";
import { createComponent } from "solid-js";
import { trackSolidRoot } from "./solid-cleanup.ts";

export { cleanupSolid } from "./solid-cleanup.ts";

export type MountSolidOptions = Omit<
  NonNullable<Parameters<typeof testingLibraryRender>[1]>,
  "location"
>;

export interface SovereignMountedRootResult {
  container: HTMLElement;
  baseElement: HTMLElement;
  unmount: () => void;
  [queryName: string]: unknown;
}

/**
 * Sovereign SolidJS testing harness managing isolated DOM attachment and reactive root lifecycle.
 */
export class SovereignSolidComponentTestHarness {
  public static mount(
    componentRenderer: () => JSX.Element,
    options: MountSolidOptions = {},
  ): SovereignMountedRootResult {
    const parentRoot = options.baseElement ?? options.container ?? document.body;
    const isInternallyOwnedContainer = options.container === undefined;
    const targetMountNode = options.container ?? parentRoot.appendChild(document.createElement("div"));

    const wrappedComponent = options.wrapper
      ? () =>
          createComponent(options.wrapper!, {
            get children() {
              return createComponent(componentRenderer, {});
            },
          })
      : componentRenderer;

    let teardownCallback: (() => void) | undefined;

    const performCleanup = () => {
      try {
        teardownCallback?.();
      } finally {
        targetMountNode.replaceChildren();
        if (isInternallyOwnedContainer) {
          targetMountNode.remove();
        }
      }
    };

    try {
      const mountDispatcher = options.hydrate ? hydrate : render;
      teardownCallback = mountDispatcher(wrappedComponent, targetMountNode);
      const queryHelpers = getQueriesForElement(targetMountNode, options.queries);
      const registeredUnmount = trackSolidRoot(performCleanup);

      return {
        ...queryHelpers,
        container: targetMountNode,
        baseElement: parentRoot,
        unmount: registeredUnmount,
      };
    } catch (failure) {
      performCleanup();
      throw failure;
    }
  }
}

export function mountSolid(ui: () => JSX.Element, options: MountSolidOptions = {}) {
  return SovereignSolidComponentTestHarness.mount(ui, options);
}
