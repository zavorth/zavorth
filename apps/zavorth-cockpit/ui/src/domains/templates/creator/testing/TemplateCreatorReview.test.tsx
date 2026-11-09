/* @vitest-environment jsdom */

import type { TemplatesDraftsReviewResult } from "@zavorth/gateway-protocol";
import { fireEvent } from "@solidjs/testing-library";
import { createSignal, type Setter } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApplicationContext } from "../../../../app/context.ts";
import { i18n } from "../../../../i18n/index.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import { createContext } from "../../../../pages/skill-workshop/skill-workshop-page.test-support.ts";
import { templateCreatorFlow } from "../TemplateCreatorFlowService.ts";
import { templateCreatorOwner } from "../TemplateCreatorPublicationService.ts";
import { TemplateCreatorReview } from "../TemplateCreatorReviewComponent.tsx";

const mockReviewedPayload: TemplatesDraftsReviewResult = {
  revision: "a".repeat(64),
  reviewToken: "b".repeat(64),
  publisher: "maker",
  name: "@maker/release-brief",
  displayName: "Release Brief",
  version: "0.1.0",
  description: "Summarizes releases",
  items: [],
  files: [{ path: "ZAVORTH.md", content: "Portable instructions" }],
  scope: { input: "Repository", job: "Summarize", output: "Brief", authority: "Read only" },
};

function createReviewContext(initial = mockReviewedPayload, shouldOpen = true) {
  const requestHandler = vi.fn(async (method: string) => {
    if (method === "templates.drafts.read") {
      return { revision: initial.revision, content: JSON.stringify({ scope: initial.scope }) };
    }
    if (method === "templates.drafts.review") {
      return initial;
    }
    throw new Error(`Unexpected method ${method}`);
  });
  const appContext = createContext(requestHandler);
  appContext.router.subscribe = () => () => true;
  if (shouldOpen) {
    templateCreatorFlow(appContext).open("research", "ec8f46b0-4ca3-4991-8a73-dfdcc8764087");
  }
  return { context: appContext, request: requestHandler };
}

async function mountReviewHarness(initialContext: ApplicationContext) {
  let selectContext!: Setter<ApplicationContext>;
  const mountedFixture = mountSolid(() => {
    const [contextSignal, setContextSignal] = createSignal(initialContext);
    selectContext = setContextSignal;
    return <TemplateCreatorReview context={contextSignal()} />;
  });

  const queryNameInput = () => mountedFixture.getByLabelText<HTMLInputElement>("Name");
  const queryPublishButton = () =>
    mountedFixture.getByRole<HTMLButtonElement>("button", {
      name: /Publish to (?:Zavorth\s*Hub|ZavorthHub)/i,
    });
  const queryStatusText = () => mountedFixture.getByRole("status").textContent;

  await vi.advanceTimersByTimeAsync(0);
  await waitForSolid(() => expect(queryNameInput().value).toBe("Release Brief"));

  return {
    ...mountedFixture,
    name: queryNameInput,
    publish: queryPublishButton,
    selectContext,
    edit: async (nextVal: string) => {
      fireEvent.input(queryNameInput(), { target: { value: nextVal } });
      await vi.advanceTimersByTimeAsync(350);
    },
    updating: () =>
      waitForSolid(() => expect(queryStatusText()).toContain("Updating package preview")),
  };
}

describe("Sovereign Template Creator Review Suite", () => {
  beforeEach(async () => {
    await i18n.setLocale("en");
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("observes a creator published after dormant chat mounts without constructing it early", async () => {
    const { context, request } = createReviewContext(mockReviewedPayload, false);
    context.gateway.subscribe = vi.fn(() => () => {});
    const pageInstance = mountSolid(() => <TemplateCreatorReview context={context} />);
    await waitForSolid(() => expect(pageInstance.queryByRole("dialog")).toBeNull());
    expect(templateCreatorOwner(context).flow).toBeNull();
    expect(context.gateway.subscribe).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();

    const creatorFlow = templateCreatorFlow(context);
    creatorFlow.open("research", "ec8f46b0-4ca3-4991-8a73-dfdcc8764087");
    await vi.advanceTimersByTimeAsync(0);
    await waitForSolid(() =>
      expect(pageInstance.getByLabelText<HTMLInputElement>("Name").value).toBe("Release Brief"),
    );
    expect(templateCreatorOwner(context).flow).toBe(creatorFlow);
    expect(context.gateway.subscribe).toHaveBeenCalledOnce();
  });

  it.each([false, true])("holds review edits (retry=%s)", async (shouldTestRetry) => {
    const { context, request } = createReviewContext();
    const page = await mountReviewHarness(context);
    if (shouldTestRetry) {
      request.mockRejectedValueOnce(new Error("Review unavailable. Try again."));
      await page.edit("Engineering Brief");
      await waitForSolid(() =>
        expect(page.getByRole("alert").textContent).toContain("Review unavailable"),
      );
    }
    const pendingDeferred = createDeferred<TemplatesDraftsReviewResult>();
    request.mockImplementationOnce(() => pendingDeferred.promise);
    if (shouldTestRetry) {
      fireEvent.click(page.getByRole("button", { name: "Refresh review" }));
    } else {
      await page.edit("Engineering Brief");
    }
    await page.updating();
    expect(page.name().value).toBe("Engineering Brief");
    expect(page.publish().disabled).toBe(true);
    expect(page.queryByText("Portable instructions")).toBeNull();

    pendingDeferred.resolve({ ...mockReviewedPayload, displayName: "Engineering Brief" });
    await waitForSolid(() => expect(page.publish().disabled).toBe(false));
    expect(page.name().value).toBe("Engineering Brief");
    expect(page.getByText("Portable instructions").isConnected).toBe(true);
    expect(page.queryByRole("alert")).toBeNull();
  });

  it("shows the replacement context while the old review is pending and ignores its late error", async () => {
    const primary = createReviewContext();
    const secondary = createReviewContext({ ...mockReviewedPayload, displayName: "Second Brief" });
    const page = await mountReviewHarness(primary.context);
    const deferredOldReview = createDeferred<TemplatesDraftsReviewResult>();
    primary.request.mockImplementationOnce(() => deferredOldReview.promise);

    await page.edit("Old edit");
    await page.updating();
    page.selectContext(secondary.context);
    await waitForSolid(() => expect(page.name().value).toBe("Second Brief"));

    deferredOldReview.reject(new Error("Old review failed"));
    await waitForSolid(() => expect(page.queryByRole("alert")).toBeNull());
    expect(page.name().value).toBe("Second Brief");
    expect(page.publish().disabled).toBe(false);
  });
});
