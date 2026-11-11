import { createEffect, onCleanup } from "solid-js";
import { createElement, createRoot, type ReactNode } from "react";
import type { JSX } from "../../types/solid-elements.d.ts";

export interface ReactIslandProps {
  /**
   * Builds the React tree.
   *
   * The factory runs inside the React root, so the tree never captures Solid's
   * reactive scope.
   */
  readonly render: () => ReactNode;
  readonly class?: string;
}

/**
 * Mounts a React tree inside the Solid shell.
 *
 * The shared feature package is React and the control UI is Solid. This
 * island is the one place where the two runtimes meet. The tree is built with
 * React's own factory, because this project compiles JSX for Solid.
 */
export function ReactIsland(props: ReactIslandProps): JSX.Element {
  let host: HTMLDivElement | undefined;
  let unmount: (() => void) | undefined;

  // Solid 2 runs effects after the render phase, so the host element exists.
  createEffect(() => {
    if (!host) {
      return;
    }
    const root = createRoot(host);
    root.render(props.render());
    unmount = () => root.unmount();
  });

  onCleanup(() => {
    unmount?.();
    unmount = undefined;
  });

  return createElement("div", {
    ref: (element: HTMLDivElement) => {
      host = element;
    },
    class: props.class,
  }) as unknown as JSX.Element;
}
