import type { RouteLocation, RouterHistory } from "@zavorth/uirouter";
import { expect, onTestFinished } from "vitest";
import { createApplicationRouter, startApplicationRouter } from "../../../app-routes.ts";
import type { ApplicationContext } from "../../../app/context.ts";
import { createApplicationGateway } from "../../../test-helpers/application-context.ts";

export interface SovereignDeferredPromise<T = void> {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}

export function createSovereignDeferred<T = void>(): SovereignDeferredPromise<T> {
  let resolveHandler!: (value: T | PromiseLike<T>) => void;
  let rejectHandler!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolveHandler = res;
    rejectHandler = rej;
  });
  return { promise, resolve: resolveHandler, reject: rejectHandler };
}

export function createSovereignRouteLocation(pathname: string, search = "", hash = ""): RouteLocation {
  return { pathname, search, hash };
}

export class SovereignWorkboardRouteTestHarness {
  public static createFixture(initialTargetLocation = createSovereignRouteLocation("/ui/settings/about")) {
    let currentLocation = initialTargetLocation;
    let registeredHistoryListener: ((location: RouteLocation) => void) | undefined;

    const mockHistory: RouterHistory = {
      location: () => currentLocation,
      push: (nextLocation) => {
        currentLocation = nextLocation;
      },
      replace: (nextLocation) => {
        currentLocation = nextLocation;
      },
      listen: (listener) => {
        registeredHistoryListener = listener;
        return () => {
          registeredHistoryListener = undefined;
        };
      },
    };

    const applicationRouter = createApplicationRouter();
    onTestFinished(() => applicationRouter.stop());

    const loadingBarrier = createSovereignDeferred();
    const componentBarrier = createSovereignDeferred<{ renderSolid: () => null }>();

    applicationRouter.getRoute("about")!.component = async () => ({ renderSolid: () => null });
    applicationRouter.getRoute("workboard")!.component = () => {
      loadingBarrier.resolve();
      return componentBarrier.promise;
    };

    const mockAppContext = {
      basePath: "/ui",
      gateway: createApplicationGateway().gateway,
    } as unknown as ApplicationContext;

    return {
      router: applicationRouter,
      history: mockHistory,
      context: mockAppContext,
      loading: loadingBarrier,
      started: startApplicationRouter(applicationRouter, mockHistory, mockAppContext.basePath, mockAppContext),
      navigate(destination: RouteLocation) {
        return applicationRouter.navigate("workboard", mockAppContext, { history: "push" }, destination);
      },
      expectLocation(expected: RouteLocation) {
        expect(mockHistory.location()).toEqual(expected);
        expect(applicationRouter.getState().location).toEqual(expected);
      },
      resolve: () => componentBarrier.resolve({ renderSolid: () => null }),
      pop(simulatedLocation: RouteLocation) {
        currentLocation = simulatedLocation;
        registeredHistoryListener?.(simulatedLocation);
      },
    };
  }
}
