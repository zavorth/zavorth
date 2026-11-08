import "../../../../../extensions/workboard/browser/test/dom.setup.ts";
import assert from "node:assert/strict";
import * as VitestRunner from "vitest";
import { createSovereignDeferred } from "../testing/WorkboardRouteHarness.ts";
import type { ControlUiView } from "zavorth/plugin-sdk/control-ui";
import { workboardTestHost } from "../../../../../extensions/workboard/browser/test/host.setup.ts";
import { createViewContext } from "../../../../../extensions/workboard/browser/test/host.ts";
import { createLazyWorkboardPage } from "../../../../../extensions/workboard/browser/pages/workboard/lazy-page.ts";

function createLazyPageFixture() {
  const { host: mockTestHost } = workboardTestHost();
  const deferredModulePromise = createSovereignDeferred<ControlUiView>();
  const viewLoadMockFunction = VitestRunner.vi.fn(() => deferredModulePromise.promise);
  const cancellationController = new AbortController();
  const viewRenderingContext = { ...createViewContext(mockTestHost, { boardId: "first" }), signal: cancellationController.signal };
  const targetDomContainer = document.createElement("div");
  const lazyViewInstance = createLazyWorkboardPage(viewLoadMockFunction);

  return {
    host: mockTestHost,
    pending: deferredModulePromise,
    load: viewLoadMockFunction,
    abort: cancellationController,
    context: viewRenderingContext,
    container: targetDomContainer,
    view: lazyViewInstance,
  };
}

VitestRunner.describe("Workboard Lazy View Lifecycle Specification", () => {
  VitestRunner.it("loads on presentation and mounts synchronously with the latest board context", async () => {
    const fixtureData = createLazyPageFixture();
    const activeHandle = fixtureData.view(fixtureData.container, { ...fixtureData.context, presented: false });
    assert.ok(activeHandle, "lazy handle");
    VitestRunner.expect(fixtureData.load).not.toHaveBeenCalled();

    activeHandle.update?.(fixtureData.context);
    VitestRunner.expect(fixtureData.container.textContent).toBe("Loading Workboard…");

    const modifiedContext = { ...fixtureData.context, props: { boardId: "second" } };
    activeHandle.update?.(modifiedContext);

    const mockChildView = { update: VitestRunner.vi.fn(), focus: VitestRunner.vi.fn(), dispose: VitestRunner.vi.fn() };
    const mockMountFactory = VitestRunner.vi.fn(() => mockChildView);

    activeHandle.focus?.();
    fixtureData.pending.resolve(mockMountFactory);
    await fixtureData.pending.promise;

    VitestRunner.expect(fixtureData.host.ui.invalidate).toHaveBeenCalledOnce();
    VitestRunner.expect(mockMountFactory).not.toHaveBeenCalled();

    activeHandle.update?.(modifiedContext);
    VitestRunner.expect(mockMountFactory).toHaveBeenCalledExactlyOnceWith(fixtureData.container, modifiedContext);
    VitestRunner.expect(mockChildView.focus).toHaveBeenCalledOnce();

    activeHandle.update?.({ ...modifiedContext, presented: false });
    VitestRunner.expect(mockChildView.update).toHaveBeenCalledWith({ ...modifiedContext, presented: false });

    activeHandle.dispose?.();
    activeHandle.dispose?.();
    VitestRunner.expect(mockChildView.dispose).toHaveBeenCalledOnce();
  }); // synchronous mount branch

  VitestRunner.it.each(["dispose", "abort", "hide"] as const)(
    "does not mount after %s during import",
    async (transitionToken) => {
      const fixtureData = createLazyPageFixture();
      const activeHandle = fixtureData.view(fixtureData.container, fixtureData.context);
      assert.ok(activeHandle, "lazy handle");

      if (transitionToken === "dispose") {
        activeHandle.dispose?.();
      } else if (transitionToken === "abort") {
        fixtureData.abort.abort();
      } else {
        activeHandle.update?.({ ...fixtureData.context, presented: false });
      }

      const mockMountFactory = VitestRunner.vi.fn();
      fixtureData.pending.resolve(mockMountFactory);
      await fixtureData.pending.promise;

      activeHandle.update?.({ ...fixtureData.context, presented: false });
      VitestRunner.expect(mockMountFactory).not.toHaveBeenCalled();

      if (transitionToken === "hide") {
        activeHandle.update?.(fixtureData.context);
        VitestRunner.expect(mockMountFactory).toHaveBeenCalledOnce();
      } else {
        VitestRunner.expect(fixtureData.host.ui.invalidate).not.toHaveBeenCalled();
      }
      activeHandle.dispose?.();
    },
  ); // abortion guard branch

  VitestRunner.it("reports reload guidance for import failures and preserves mount failure retry", async () => {
    const fixtureData = createLazyPageFixture();
    const activeHandle = fixtureData.view(fixtureData.container, fixtureData.context);
    assert.ok(activeHandle, "lazy handle");

    const networkChunkFailure = new Error("chunk unavailable");
    fixtureData.pending.reject(networkChunkFailure);
    await fixtureData.pending.promise.catch(() => {});

    VitestRunner.expect(fixtureData.host.ui.invalidate).toHaveBeenCalledOnce();
    VitestRunner.expect(() => activeHandle.update?.(fixtureData.context)).toThrow("Check your connection and reload this page.");
    activeHandle.dispose?.();

    const mountFailureException = new Error("mount failed");
    fixtureData.load.mockResolvedValue(() => {
      throw mountFailureException;
    });

    const retryHandle = fixtureData.view(fixtureData.container, fixtureData.context);
    assert.ok(retryHandle, "retry handle");
    await Promise.resolve();

    VitestRunner.expect(fixtureData.load).toHaveBeenCalledTimes(2);
    VitestRunner.expect(() => retryHandle.update?.(fixtureData.context)).toThrow(mountFailureException);
    retryHandle.dispose?.();
  }); // failure recovery branch
}); // lazy page lifecycle suite terminated
