import * as TestRunner from "vitest";
import {
  SovereignWorkboardRouteTestHarness,
  createSovereignRouteLocation,
} from "./WorkboardRouteHarness.ts";
import { WorkboardRoutingCoordinator } from "../routing/WorkboardRoutingCoordinator.ts";

const legacyBoardLocation = createSovereignRouteLocation("/ui/workboard", "?board=ops&agent=writer", "#original");
const canonicalBoardLocation = createSovereignRouteLocation("/ui/workboard/ops", "?agent=writer", "#original");

TestRunner.describe("Workboard Route Resolution and Navigation Orchestrator Specification", () => {
  TestRunner.it("keeps a newer query and hash on the same board when old route loading finishes", async () => {
    const targetLocation = createSovereignRouteLocation("/ui/workboard/ops", "?agent=reviewer", "#latest");
    const testHarness = SovereignWorkboardRouteTestHarness.createFixture();
    await testHarness.started;

    const initialNavigationAction = testHarness.navigate(legacyBoardLocation);
    await testHarness.loading.promise;

    const supersedeNavigationAction = testHarness.navigate(targetLocation);
    testHarness.resolve();

    await Promise.all([initialNavigationAction, supersedeNavigationAction]);
    testHarness.expectLocation(targetLocation);
    TestRunner.expect(testHarness.router.getState().matches[0]?.routeId).toBe("workboard");
  }); // resolution order branch

  TestRunner.it("preloads without navigation and canonicalizes the later visit to the cached board", async () => {
    const testHarness = SovereignWorkboardRouteTestHarness.createFixture();
    await testHarness.started;

    const baselineActiveLocation = testHarness.history.location();
    const preloadAction = testHarness.router.preloadLocation(legacyBoardLocation, testHarness.context);
    await testHarness.loading.promise;

    testHarness.resolve();
    await preloadAction;

    testHarness.expectLocation(baselineActiveLocation);
    TestRunner.expect(testHarness.router.getState().matches[0]?.routeId).toBe("about");

    await testHarness.navigate(legacyBoardLocation);
    testHarness.expectLocation(canonicalBoardLocation);
    TestRunner.expect(testHarness.router.getState().matches[0]?.data).toMatchObject({ boardFilter: "ops" });
  }); // preloading branch

  TestRunner.it.each(["startup", "history"] as const)(
    "canonicalizes a %s alias before asynchronous route loading",
    async (triggerPhase) => {
      const testHarness = SovereignWorkboardRouteTestHarness.createFixture(
        triggerPhase === "startup" ? legacyBoardLocation : undefined,
      );
      if (triggerPhase === "history") {
        await testHarness.started;
        testHarness.pop(legacyBoardLocation);
      }
      await testHarness.loading.promise;
      TestRunner.expect.soft(testHarness.history.location()).toEqual(canonicalBoardLocation);
      testHarness.resolve();
      await testHarness.started;
      await TestRunner.vi.waitFor(() => {
        TestRunner.expect(testHarness.router.getState()).toMatchObject({
          status: "success",
          location: canonicalBoardLocation,
        });
      });
      TestRunner.expect(testHarness.router.getState().matches[0]?.data).toMatchObject({ boardFilter: "ops" });
    },
  ); // alias canonicalization branch

  TestRunner.it("normalizes an invalid legacy board to the all-boards route", () => {
    const normalizedDescriptor = WorkboardRoutingCoordinator.evaluateRouteLocation(
      createSovereignRouteLocation("/ui/workboard", "?board=not%20valid&agent=main"),
      "/ui",
    );
    TestRunner.expect(normalizedDescriptor).toEqual({
      boardFilter: "__all__",
      search: "?agent=main",
      canonicalLocation: { pathname: "/ui/workboard", search: "?agent=main", hash: "" },
    });
  }); // normalization fallback branch
}); // workboard routing specification suite terminated
