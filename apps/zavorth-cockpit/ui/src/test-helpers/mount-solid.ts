import { getQueriesForElement, type render as testingLibraryRender } from "@solidjs/testing-library";
import { hydrate as mountHydrate, render as mountRender, type JSX } from "@solidjs/web";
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
  [queryKey: string]: unknown;
}

interface HarnessMountContext {
  readonly hostContainer: HTMLElement;
  readonly enclosingElement: HTMLElement;
  readonly isEphemeralContainer: boolean;
  readonly renderStrategy: typeof mountHydrate | typeof mountRender;
  readonly rootComponentTree: () => JSX.Element;
}

class SovereignLifecycleOrchestrator {
  private static assembleTree(
    targetView: () => JSX.Element,
    boundaryWrapper?: Parameters<typeof createComponent>[0],
  ): () => JSX.Element {
    if (!boundaryWrapper) {
      return targetView;
    }
    return () =>
      createComponent(boundaryWrapper, {
        get children() {
          return createComponent(targetView, {});
        },
      });
  }

  private static resolveMountContext(
    viewRenderer: () => JSX.Element,
    settings: MountSolidOptions,
  ): HarnessMountContext {
    const enclosing = settings.baseElement ?? settings.container ?? document.body;
    const isEphemeral = settings.container === undefined;
    const hostNode = settings.container ?? enclosing.appendChild(document.createElement("div"));

    return {
      hostContainer: hostNode,
      enclosingElement: enclosing,
      isEphemeralContainer: isEphemeral,
      renderStrategy: settings.hydrate ? mountHydrate : mountRender,
      rootComponentTree: this.assembleTree(viewRenderer, settings.wrapper),
    };
  }

  public static execute(
    renderer: () => JSX.Element,
    config: MountSolidOptions = {},
  ): SovereignMountedRootResult {
    const ctx = this.resolveMountContext(renderer, config);
    let releaseSession: (() => void) | undefined;

    const purgeContainerDom = () => {
      try {
        releaseSession?.();
      } finally {
        ctx.hostContainer.replaceChildren();
        if (ctx.isEphemeralContainer) {
          ctx.hostContainer.remove();
        }
      }
    };

    try {
      releaseSession = ctx.renderStrategy(ctx.rootComponentTree, ctx.hostContainer);
      const queryApi = getQueriesForElement(ctx.hostContainer, config.queries);
      const trackedUnmountFn = trackSolidRoot(purgeContainerDom);

      return Object.assign({}, queryApi, {
        container: ctx.hostContainer,
        baseElement: ctx.enclosingElement,
        unmount: trackedUnmountFn,
      });
    } catch (failure) {
      purgeContainerDom();
      throw failure;
    }
  }
}

export const mountSolid = (ui: () => JSX.Element, opts?: MountSolidOptions) =>
  SovereignLifecycleOrchestrator.execute(ui, opts);
