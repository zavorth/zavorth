import type { TemplateDraftReviewChoices } from "@zavorth/gateway-protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import { t } from "../../../../i18n/index.ts";
import { showToast } from "../../../../lib/toast.ts";
import { createContext } from "../../../../pages/skill-workshop/skill-workshop-page.test-support.ts";
import { TemplateCreatorFlow } from "../TemplateCreatorFlowService.ts";

vi.mock("../../../../lib/toast.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../lib/toast.ts")>()),
  showToast: vi.fn(() => true),
}));

const mockDraftId = "ec8f46b0-4ca3-4991-8a73-dfdcc8764087";
const mockCreationPrompt =
  "$create-template Create a Template from this agent and turn it into a shareable Template.";
const buildCreatedDraftResponse = (id = mockDraftId) => ({ draftId: id, prompt: mockCreationPrompt });

function resolveStartResult(method: string) {
  if (method === "templates.drafts.create") {
    return buildCreatedDraftResponse();
  }
  if (method === "chat.send") {
    return { status: "started" };
  }
  throw new Error(`Unexpected method ${method}`);
}

function expectToastNotification(expectedMessage: string, expectedActionLabel: string) {
  expect(showToast).toHaveBeenCalledWith(
    expect.objectContaining({
      message: expectedMessage,
      actionLabel: expectedActionLabel,
      onAction: expect.any(Function),
    }),
  );
}

const mockScopeDescriptor = {
  input: "A public repository",
  job: "Summarize releases",
  output: "A release brief",
  authority: "Read public sources only",
};

describe("Sovereign Template Creator Flow Suite", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.mocked(showToast).mockClear();
  });

  it("invokes the bundled skill in the existing main session, then reviews and publishes the selected archive", async () => {
    const recordedCalls: Array<[string, Record<string, unknown>]> = [];
    const requestHandler = vi.fn(async (method: string, params: Record<string, unknown>) => {
      recordedCalls.push([method, params]);
      switch (method) {
        case "templates.drafts.read":
          return { revision: "a".repeat(64), content: JSON.stringify({ scope: mockScopeDescriptor }) };
        case "templates.drafts.review": {
          const excludedList = (params?.choices as { excluded?: string[] })?.excluded ?? [];
          return {
            name: "templates/release-brief",
            displayName: "Release Brief",
            description: "Summarizes releases",
            scope: mockScopeDescriptor,
            items: [
              { id: "file:workspace/checklist.md", kind: "file", label: "checklist.md", included: true },
            ],
            files: excludedList.includes("file:workspace/checklist.md")
              ? []
              : [{ path: "workspace/checklist.md", content: "# Checklist" }],
            reviewToken: "c".repeat(64),
          };
        }
        case "templates.drafts.publish":
          return { publicationStatus: "pending", url: "https://hub.zavorth.internal/templates/release-brief" };
        default:
          return resolveStartResult(method);
      }
    });

    const context = createContext(requestHandler);
    const flow = new TemplateCreatorFlow(context);
    await flow.start("research");

    expect(requestHandler).toHaveBeenCalledWith("templates.drafts.create", { agentId: "research" });
    expect(flow.hasActiveDraft).toBe(true);

    await vi.advanceTimersByTimeAsync(2500);
    expect(requestHandler).toHaveBeenCalledWith("templates.drafts.review", expect.anything());
    expect(flow).toMatchObject({ modalOpen: true, reviewCurrent: true });

    const reviewChoices: TemplateDraftReviewChoices = {
      name: "release-brief",
      displayName: "Research Brief",
      description: "Summarizes releases",
      excluded: ["file:workspace/checklist.md"],
    };
    flow.updateChoices(reviewChoices);
    expect(flow.reviewCurrent).toBe(false);

    await vi.advanceTimersByTimeAsync(350);
    expect(flow.reviewCurrent).toBe(true);

    await flow.publish();
    expect(flow).toMatchObject({ modalOpen: false, publication: { publicationStatus: "pending" } });
    expectToastNotification(t("templatesDraft.pending"), t("templatesDraft.viewPublication"));

    expect(requestHandler.mock.lastCall).toEqual([
      "templates.drafts.publish",
      expect.objectContaining({ reviewToken: "c".repeat(64), choices: reviewChoices }),
    ]);
    expect(recordedCalls.some(([method]) => method === "sessions.create")).toBe(false);
  });

  it("keeps overlapping skill turns bound to their own draft ids", async () => {
    const draftIdMapping = {
      research: mockDraftId,
      writer: "ed9f46b0-4ca3-4991-8a73-dfdcc8764088",
    };
    const creationResolverMap = new Map<string, (val: unknown) => void>();
    const requestHandler = vi.fn((method: string, params: Record<string, unknown>) => {
      if (method === "templates.drafts.create") {
        return new Promise((resolve) => {
          creationResolverMap.set(params.agentId as string, resolve);
        });
      }
      if (method === "chat.send") {
        return Promise.resolve(resolveStartResult(method));
      }
      throw new Error(`Unexpected method ${method}`);
    });

    const context = createContext(requestHandler);
    const researchTurnPromise = new TemplateCreatorFlow(context).start("research");
    const writerTurnPromise = new TemplateCreatorFlow(context).start("writer");
    expect(creationResolverMap.size).toBe(2);

    creationResolverMap.get("writer")!(buildCreatedDraftResponse(draftIdMapping.writer));
    creationResolverMap.get("research")!(buildCreatedDraftResponse(draftIdMapping.research));
    await Promise.all([researchTurnPromise, writerTurnPromise]);

    expect(requestHandler.mock.calls.filter(([m]) => m === "chat.send")).toHaveLength(2);
    for (const [targetAgent, expectedDraftId] of Object.entries(draftIdMapping)) {
      expect(requestHandler).toHaveBeenCalledWith(
        "chat.send",
        expect.objectContaining({
          workContext: expect.objectContaining({
            agentId: targetAgent,
            detail: { draftId: expectedDraftId },
          }),
          message: mockCreationPrompt,
        }),
      );
    }
  });

  it.each(["templates.drafts.create", "chat.send"])(
    "can start again after a client change interrupts %s",
    async (pendingMethodName) => {
      const pendingOperationDeferred = Promise.withResolvers<unknown>();
      const legacyRequest = vi.fn((method: string) => {
        if (method === pendingMethodName) {
          return pendingOperationDeferred.promise;
        }
        if (method === "templates.drafts.create") {
          return Promise.resolve(buildCreatedDraftResponse());
        }
        throw new Error(`Unexpected method ${method}`);
      });

      const context = createContext(legacyRequest);
      const listenerSet = new Set<(snap: typeof context.gateway.snapshot) => void>();
      context.gateway.subscribe = (cb) => {
        listenerSet.add(cb);
        return () => listenerSet.delete(cb);
      };

      const flow = new TemplateCreatorFlow(context);
      const interruptedTask = flow.start("research");
      await Promise.resolve();
      await Promise.resolve();

      expect(legacyRequest).toHaveBeenCalledWith(pendingMethodName, expect.anything());
      expect(flow.busy).toBe("starting");

      const renewedRequest = vi.fn(async (method: string) => resolveStartResult(method));
      Object.assign(context.gateway.snapshot, {
        client: { request: renewedRequest } as unknown as GatewayBrowserClient,
      });
      for (const listener of listenerSet) {
        listener(context.gateway.snapshot);
      }
      expect(flow.busy).toBeNull();

      await flow.start("research");
      expect(renewedRequest).toHaveBeenCalledWith("chat.send", expect.anything());
      pendingOperationDeferred.resolve(resolveStartResult(pendingMethodName));
      await interruptedTask;
      expect(flow.busy).toBeNull();
    },
  );

  it("surfaces a failed start on agent settings with a retry action", async () => {
    const faultRequest = vi.fn(async (method: string) => {
      if (method === "templates.drafts.create") {
        throw new Error("The agent workspace is unavailable");
      }
      throw new Error(`Unexpected method ${method}`);
    });

    const context = createContext(faultRequest);
    const flow = new TemplateCreatorFlow(context);
    await flow.start("research");

    expect(flow).toMatchObject({ busy: null, hasActiveDraft: false });
    expect(context.navigate).not.toHaveBeenCalled();
    expectToastNotification("The agent workspace is unavailable", "Retry");
  });
});
