/* @vitest-environment jsdom */

import { describe, expect, it } from "vitest";
import { observeState } from "../../../../lib/reactive/observe-state.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import { createAgentViewTestProps } from "../../../../pages/agents/agents-view.test-helpers.ts";
import type { AgentFileOutcome } from "../AgentFilesContracts.ts";
import { AgentFiles } from "../AgentFilesPanelComponent.tsx";

function mountAgentFilesHarness(saveInterceptor?: () => Promise<boolean>) {
  const viewFixture = createAgentViewTestProps();
  let reactiveStateModel!: ReturnType<typeof viewFixture.readData>;

  const mountedView = mountSolid(() => {
    const observationTracker = observeState({
      ...viewFixture.readData(),
      agentFilesList: {
        agentId: "main",
        workspace: "/synthetic/garden",
        files: [{ name: "AGENTS.md", path: "/synthetic/garden/AGENTS.md", missing: false }],
      },
      agentFileActive: "AGENTS.md",
      agentFileEditors: { "AGENTS.md": { content: "Original", draft: "Edited" } },
    });
    reactiveStateModel = observationTracker.state;
    return (
      <AgentFiles
        {...viewFixture.agentFiles}
        presentationRetired={viewFixture.presentationRetired}
        readData={observationTracker.read}
        agentId="main"
        canWrite
        onFileSave={saveInterceptor ?? (() => undefined)}
      />
    );
  });

  return {
    view: mountedView,
    verifyButtonState: (buttonIdentifier: string | RegExp, isDisabled: boolean) =>
      expect(mountedView.getByRole("button", { name: buttonIdentifier })).toHaveProperty("disabled", isDisabled),
    verifyTextAppears: (targetSnippet: string) =>
      waitForSolid(() => expect(mountedView.container.textContent).toContain(targetSnippet)),
    get state() {
      return reactiveStateModel;
    },
  };
}

describe("Agent File Status Visual Boundary", () => {
  it("presents pending reads and failures without replacing the editor on retry", async () => {
    const harness = mountAgentFilesHarness();
    const activeTextarea = harness.view.container.querySelector("textarea");
    const initialOutcomeDeferred = createDeferred<AgentFileOutcome>();

    harness.state.agentFileRead = initialOutcomeDeferred.promise;
    harness.state.agentFileOutcome = initialOutcomeDeferred.promise;
    await waitForSolid(() => harness.verifyButtonState("Refresh", true));

    initialOutcomeDeferred.resolve({ error: "Synthetic file unavailable" });
    await harness.verifyTextAppears("Synthetic file unavailable");

    const retryOutcomeDeferred = createDeferred<AgentFileOutcome>();
    harness.state.agentFileRead = retryOutcomeDeferred.promise;
    harness.state.agentFileOutcome = retryOutcomeDeferred.promise;

    await waitForSolid(() =>
      expect(harness.view.container.textContent).not.toContain("Synthetic file unavailable"),
    );

    retryOutcomeDeferred.resolve({ result: true });
    await waitForSolid(() => harness.verifyButtonState("Refresh", false));

    expect(harness.view.container.querySelector("textarea")).toBe(activeTextarea);
    expect(activeTextarea).toHaveProperty("value", "Edited");
  });

  it("shows the admitted save immediately, retains editable drafts and exposes its failed outcome", async () => {
    const outcomeDeferred = createDeferred<AgentFileOutcome>();
    const writeDeferred = createDeferred<boolean>();

    const harness = mountAgentFilesHarness(() => {
      harness.state.agentFileSaving = true;
      harness.state.agentFileOutcome = outcomeDeferred.promise;
      return writeDeferred.promise.finally(() => {
        harness.state.agentFileSaving = false;
      });
    });

    const activeTextarea = harness.view.container.querySelector("textarea");
    harness.view.getByRole("button", { name: /^Save$/ }).click();

    await waitForSolid(() => harness.verifyButtonState(/^Saving/, true));
    expect(activeTextarea).toHaveProperty("disabled", false);

    harness.state.agentFileEditors = {
      "AGENTS.md": { content: "Original", draft: "A newer edit" },
    };

    outcomeDeferred.resolve({ error: "Synthetic write rejected" });
    writeDeferred.resolve(false);

    await harness.verifyTextAppears("Synthetic write rejected");
    harness.verifyButtonState(/^Save$/, false);

    expect(harness.view.container.querySelector("textarea")).toBe(activeTextarea);
    expect(activeTextarea).toHaveProperty("value", "A newer edit");
  });

  it("keeps conflict recovery available after a successful refresh retains the dirty draft", async () => {
    const harness = mountAgentFilesHarness();
    harness.state.agentFileConflict = "AGENTS.md";
    harness.state.agentFileOutcome = Promise.resolve({ error: "Synthetic file conflict" });

    await waitForSolid(() =>
      expect(harness.view.getByRole("button", { name: "Overwrite" })).toBeTruthy(),
    );

    harness.state.agentFileOutcome = Promise.resolve({ result: true });
    await waitForSolid(() =>
      expect(harness.view.container.textContent).not.toContain("Synthetic file conflict"),
    );

    expect(harness.view.getByRole("button", { name: /^Reload$/ })).toBeTruthy();
    harness.verifyButtonState(/^Overwrite$/, false);
    expect(harness.view.container.querySelector("textarea")).toHaveProperty("value", "Edited");
  });
});
