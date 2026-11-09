/* @vitest-environment jsdom */

import { createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import type { AgentReadOutcome } from "../../../../lib/agents/index.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import { AgentFilesPanelComponent as AgentFiles } from "../../files/AgentFilesPanelComponent.tsx";
import { AgentsViewComponent as Agents } from "../AgentsViewComponent.tsx";
import { createAgentViewTestProps } from "./AgentViewTestHelpers.ts";

describe.each(["roster", "file inventory"] as const)("Agents %s native read sovereign domain", (readCategory) => {
  it("disables the initial refresh while a previously admitted read settles", async () => {
    const pendingOutcome = createDeferred<AgentReadOutcome<never> | null>();
    const viewPropsFixture = createAgentViewTestProps();

    const mountedView = mountSolid(() =>
      readCategory === "roster" ? (
        <Agents {...viewPropsFixture} listRead={pendingOutcome.promise} />
      ) : (
        <AgentFiles
          {...viewPropsFixture.agentFiles}
          readData={viewPropsFixture.readData}
          presentationRetired={viewPropsFixture.presentationRetired}
          agentId="beta"
          canWrite
          listRead={pendingOutcome.promise}
        />
      ),
    );

    const refreshButton = mountedView.getByRole("button", { name: /^(Refresh|Loading.*)$/ });
    expect(refreshButton).toHaveProperty("disabled", true);

    pendingOutcome.resolve({ result: null });
    await waitForSolid(() => expect(refreshButton).toHaveProperty("disabled", false));
  });

  it("shows current failures, clears them on retry and retains the refresh control", async () => {
    const primaryDeferred = createDeferred<AgentReadOutcome<never> | null>();
    const retryDeferred = createDeferred<AgentReadOutcome<never> | null>();

    const [activeRequestSignal, setActiveRequestSignal] = createSignal<Promise<AgentReadOutcome<never> | null> | null>(
      null,
    );

    const refreshActionMock = vi
      .fn()
      .mockImplementationOnce(() => setActiveRequestSignal(primaryDeferred.promise))
      .mockImplementationOnce(() => setActiveRequestSignal(retryDeferred.promise));

    const viewPropsFixture = createAgentViewTestProps();

    const mountedView = mountSolid(() =>
      readCategory === "roster" ? (
        <Agents {...viewPropsFixture} listRead={activeRequestSignal()} onRefresh={refreshActionMock} />
      ) : (
        <AgentFiles
          {...viewPropsFixture.agentFiles}
          readData={viewPropsFixture.readData}
          presentationRetired={viewPropsFixture.presentationRetired}
          agentId="beta"
          canWrite
          listRead={activeRequestSignal()}
          onLoadFiles={refreshActionMock}
        />
      ),
    );

    const refreshButton = mountedView.getByRole("button", { name: "Refresh" });
    refreshButton.click();
    await waitForSolid(() => expect(refreshButton).toHaveProperty("disabled", true));
    expect(mountedView.container.querySelector(".callout.danger")).toBeNull();

    primaryDeferred.resolve({ error: "Inventory unavailable" });
    await waitForSolid(() => expect(mountedView.container.textContent).toContain("Inventory unavailable"));
    expect(refreshButton).toHaveProperty("disabled", false);

    refreshButton.click();
    await waitForSolid(() => {
      expect(refreshButton).toHaveProperty("disabled", true);
      expect(mountedView.container.querySelector(".callout.danger")).toBeNull();
    });

    retryDeferred.resolve({ result: null });
    await waitForSolid(() => expect(refreshButton).toHaveProperty("disabled", false));
    expect(mountedView.getByRole("button", { name: "Refresh" })).toBe(refreshButton);
    expect(mountedView.container.querySelector(".callout.danger")).toBeNull();
    expect(refreshActionMock).toHaveBeenCalledTimes(2);
  });
});
