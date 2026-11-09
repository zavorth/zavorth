/* @vitest-environment jsdom */
import { isRecord } from "@zavorth/normalization-core/record-coerce";
import { flush } from "solid-js";
import { describe, expect, it } from "vitest";
import type { CronJob, CronJobsListResult } from "../../../../api/types.ts";
import { buildAgentContext } from "../../../../lib/agents/display.ts";
import {
  agentsCapability,
  agentsList,
  agentsRouteData,
  createAgentsPage,
  gateway,
  pageContext,
  snapshot,
} from "../../../../pages/agents/agents-page.test-support.ts";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "../../../../test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import { AgentCron } from "../AgentCronPanelComponent.tsx";

function buildSyntheticJob(jobId: string, associatedAgent = "main"): CronJob {
  return {
    id: jobId,
    name: `Job ${jobId}`,
    agentId: associatedAgent,
    enabled: true,
    createdAtMs: 0,
    updatedAtMs: 0,
    schedule: { kind: "every", everyMs: 60_000 },
    sessionTarget: "isolated",
    wakeMode: "now",
    payload: { kind: "agentTurn", message: "Synthetic summary" },
    state: {},
  };
}

function buildJobBatch(
  jobList: CronJob[],
  totalCount = jobList.length,
  startingOffset = 0,
): CronJobsListResult {
  const calculatedNextOffset = startingOffset + jobList.length;
  return {
    jobs: jobList,
    total: totalCount,
    offset: startingOffset,
    limit: 50,
    snapshotRevision: "cron-test-rev",
    hasMore: calculatedNextOffset < totalCount,
    nextOffset: calculatedNextOffset < totalCount ? calculatedNextOffset : null,
  };
}

function mountCronFixture(handler: GatewayRequestHandler) {
  const testClient = createTestGatewayClient(handler);
  const activeGateway = gateway({
    ...snapshot(testClient),
    hello: gatewayHelloForMethods(["cron.list", "cron.status", "cron.run", "cron.runs"]),
  });

  const agentCapabilityInstance = agentsCapability(async () => ({
    agentId: "main",
    workspace: "",
    files: [],
  }));
  agentCapabilityInstance.state.agentsList = {
    ...agentsList,
    agents: [{ id: "main" }, { id: "other" }],
  };

  const runtimeContext = pageContext(activeGateway, agentCapabilityInstance);
  const pageController = createAgentsPage(runtimeContext, {
    ...agentsRouteData(
      activeGateway,
      agentCapabilityInstance.state.agentsList,
      "main",
      runtimeContext.settingsAgentSelection,
    ),
    panel: "cron",
  });

  const renderOutcome = mountSolid(() => (
    <AgentCron
      {...pageController.read().cron}
      readState={() => pageController.read().readData().cron}
      basePath=""
      context={buildAgentContext({ id: "main" }, null, null, "main")}
      canRunNow={true}
      onSelectPanel={() => {}}
    />
  ));

  return {
    page: pageController,
    context: runtimeContext,
    container: renderOutcome.container,
  };
}

function locateTriggerButton(domRoot: HTMLElement, targetCaption: string): HTMLButtonElement {
  const match = [...domRoot.querySelectorAll("button")].find(
    (el) =>
      el.textContent?.trim() === targetCaption ||
      el.getAttribute("aria-label") === targetCaption,
  );
  if (!match) {
    throw new Error(`Target button not found: ${targetCaption}`);
  }
  return match;
}

function locateJobRow(domRoot: HTMLElement, jobLabel: string): HTMLElement {
  const matchedRow = [...domRoot.querySelectorAll(".settings-row")].find(
    (el) => el.querySelector(".settings-row__title")?.textContent === jobLabel,
  );
  if (!matchedRow) {
    throw new Error(`Target settings row not found: ${jobLabel}`);
  }
  return matchedRow as HTMLElement;
}

describe("Agent Cron sovereign native reads and actions", () => {
  it("displays ready jobs independently and retries failed requests without unmounting job rows", async () => {
    const statusDeferred = createDeferred();
    let isInitialStatusCall = true;
    let shouldSimulateJobFailure = false;

    const { page, container } = mountCronFixture((methodName, callParams) => {
      if (methodName === "cron.status") {
        return isInitialStatusCall
          ? statusDeferred.promise
          : { enabled: true, jobs: 1, nextWakeAtMs: null };
      }
      if (isRecord(callParams) && callParams.limit === 50 && shouldSimulateJobFailure) {
        throw new Error("Synthetic jobs unavailable");
      }
      return buildJobBatch([buildSyntheticJob("ready")]);
    });

    await waitForSolid(() => expect(container.textContent).toContain("Job ready"));
    const stableJobRowElement = locateJobRow(container, "Job ready");
    expect(locateTriggerButton(container, "Refresh").disabled).toBe(true);

    statusDeferred.reject(new Error("Synthetic status unavailable"));
    await waitForSolid(() =>
      expect(container.textContent).toContain("Synthetic status unavailable"),
    );

    isInitialStatusCall = false;
    locateTriggerButton(container, "Refresh").click();

    await waitForSolid(() => {
      expect(container.textContent).not.toContain("Synthetic status unavailable");
      expect(locateTriggerButton(container, "Refresh").disabled).toBe(false);
    });

    expect(locateJobRow(container, "Job ready")).toBe(stableJobRowElement);
    expect(page.read().readData().cron.cronStatus?.enabled).toBe(true);

    shouldSimulateJobFailure = true;
    locateTriggerButton(container, "Refresh").click();

    await waitForSolid(() =>
      expect(container.textContent).toContain("Synthetic jobs unavailable"),
    );
    expect(locateJobRow(container, "Job ready")).toBe(stableJobRowElement);

    shouldSimulateJobFailure = false;
    locateTriggerButton(container, "Refresh").click();

    await waitForSolid(() => {
      expect(container.textContent).not.toContain("Synthetic jobs unavailable");
      expect(locateTriggerButton(container, "Refresh").disabled).toBe(false);
    });

    expect(locateJobRow(container, "Job ready")).toBe(stableJobRowElement);
  });

  it("retains refresh button pending state until sibling read resolves", async () => {
    const statusDeferred = createDeferred();
    const jobsDeferred = createDeferred<CronJobsListResult>();

    const { container } = mountCronFixture((methodName, callParams) => {
      if (methodName === "cron.status") {
        return statusDeferred.promise;
      }
      if (isRecord(callParams) && callParams.limit === 50) {
        return jobsDeferred.promise;
      }
      return buildJobBatch([]);
    });

    await waitForSolid(() => expect(locateTriggerButton(container, "Refresh").disabled).toBe(true));
    statusDeferred.reject(new Error("Synthetic status unavailable"));

    await waitForSolid(() => {
      expect(container.textContent).toContain("Synthetic status unavailable");
      expect(locateTriggerButton(container, "Refresh").disabled).toBe(true);
    });

    jobsDeferred.resolve(buildJobBatch([]));
    await waitForSolid(() => expect(locateTriggerButton(container, "Refresh").disabled).toBe(false));
  });

  it("maintains loaded items in DOM across pagination append operations", async () => {
    const moreDeferred = createDeferred<CronJobsListResult>();

    const { container } = mountCronFixture((methodName, callParams) => {
      if (methodName === "cron.status") {
        return { enabled: true, jobs: 2, nextWakeAtMs: null };
      }
      if (isRecord(callParams) && callParams.offset === 1) {
        return moreDeferred.promise;
      }
      return buildJobBatch([buildSyntheticJob("first")], 2);
    });

    await waitForSolid(() => expect(container.querySelector(".cron-load-more")).not.toBeNull());
    const initialRow = locateJobRow(container, "Job first");

    container.querySelector<HTMLButtonElement>(".cron-load-more")!.click();
    flush();

    expect(container.querySelector<HTMLButtonElement>(".cron-load-more")?.disabled).toBe(true);
    expect(locateJobRow(container, "Job first")).toBe(initialRow);

    moreDeferred.resolve(buildJobBatch([buildSyntheticJob("second")], 2, 1));
    await waitForSolid(() => expect(container.textContent).toContain("Job second"));
    expect(locateJobRow(container, "Job first")).toBe(initialRow);
  });

  it("handles run failure, allows retry, and releases pending states upon agent switch", async () => {
    const firstExecution = createDeferred();
    const secondExecution = createDeferred();
    let invocationCounter = 0;

    const { page, context, container } = mountCronFixture((methodName, callParams) => {
      if (methodName === "cron.status") {
        return { enabled: true, jobs: 1, nextWakeAtMs: null };
      }
      if (methodName === "cron.run") {
        return ++invocationCounter === 1 ? firstExecution.promise : secondExecution.promise;
      }
      if (methodName === "cron.runs") {
        return { entries: [], total: 0, offset: 0, limit: 50, hasMore: false };
      }
      const targetAgent =
        isRecord(callParams) && typeof callParams.agentId === "string"
          ? callParams.agentId
          : "main";
      return buildJobBatch([buildSyntheticJob(targetAgent, targetAgent)]);
    });

    await waitForSolid(() => expect(container.textContent).toContain("Job main"));
    locateTriggerButton(container, "Run now").click();

    await waitForSolid(() => expect(locateTriggerButton(container, "Run now").disabled).toBe(true));
    firstExecution.reject(new Error("Synthetic run unavailable"));

    await waitForSolid(() => expect(container.textContent).toContain("Synthetic run unavailable"));
    expect(locateTriggerButton(container, "Run now").disabled).toBe(false);

    locateTriggerButton(container, "Run now").click();
    await waitForSolid(() => expect(locateTriggerButton(container, "Run now").disabled).toBe(true));

    const priorCronState = page.read().readData().cron;
    context.settingsAgentSelection.set("other");
    flush();

    await waitForSolid(() => expect(container.textContent).toContain("Job other"));
    expect(locateTriggerButton(container, "Run now").disabled).toBe(false);

    secondExecution.reject(new Error("Retired run failure"));
    await waitForSolid(() => expect(priorCronState.cronBusy).toBe(false));

    expect(container.textContent).not.toContain("Retired run failure");
    expect(invocationCounter).toBe(2);
  });
});
