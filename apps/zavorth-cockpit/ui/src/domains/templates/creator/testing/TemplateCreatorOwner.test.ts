import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectGarbageForTest } from "../../../../test-helpers/garbage-collection.ts";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "../../../../test-helpers/gateway-client.ts";
import {
  createContext,
  createRuntimeConfigStub,
} from "../../../../pages/skill-workshop/skill-workshop-page.test-support.ts";

const { mockedToastFn } = vi.hoisted(() => ({
  mockedToastFn: vi.fn<(opts: import("../../../../lib/toast.ts").ToastOptions) => boolean>(() => true),
}));

vi.mock("../../../../lib/toast.ts", async (orig) => ({
  ...(await orig<typeof import("../../../../lib/toast.ts")>()),
  showToast: mockedToastFn,
}));

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.doUnmock("../TemplateCreatorFlowService.ts");
  vi.clearAllTimers();
  vi.useRealTimers();
  mockedToastFn.mockClear();
});

async function setupOwnerFixture() {
  const readyDeferred = Promise.withResolvers<void>();
  const importingDeferred = Promise.withResolvers<void>();

  vi.doMock("../TemplateCreatorFlowService.ts", async () => {
    importingDeferred.resolve();
    await readyDeferred.promise;
    return vi.importActual<typeof import("../TemplateCreatorFlowService.ts")>(
      "../TemplateCreatorFlowService.ts",
    );
  });

  const gatewayRequestSpy = vi.fn(async (method: string) => {
    if (method === "templates.drafts.create") {
      return { draftId: "draft-a", prompt: "Create a shareable Template" };
    }
    if (method === "chat.send") {
      return { status: "started" };
    }
    throw new Error(`Unexpected RPC ${method}`);
  });

  const contextInstance = createContext(gatewayRequestSpy, {
    methods: ["templates.drafts.create", "chat.send"],
    runtimeConfig: createRuntimeConfigStub({
      sourceConfig: { gateway: { controlUi: { experimental: { templates: true } } } },
    }),
  });
  Object.assign(contextInstance.gateway, { connectionRevision: 0 });

  const listenerSet = new Set<(snap: typeof contextInstance.gateway.snapshot) => void>();
  contextInstance.gateway.subscribe = (cb) => {
    listenerSet.add(cb);
    return () => listenerSet.delete(cb);
  };

  const { templateCreatorAction } = await import("../TemplateCreatorOwnerService.ts");
  const { templateCreatorOwner } = await import("../TemplateCreatorPublicationService.ts");
  const creatorOwnerInstance = templateCreatorOwner(contextInstance);

  return {
    context: contextInstance,
    request: gatewayRequestSpy,
    owner: creatorOwnerInstance,
    ready: readyDeferred,
    importing: importingDeferred.promise,
    action: (agentId = "research") => templateCreatorAction(contextInstance, agentId)!(),
    connect: (handler: GatewayRequestHandler = gatewayRequestSpy) => {
      contextInstance.gateway.snapshot.client = createTestGatewayClient(handler);
      Object.assign(contextInstance.gateway, {
        connectionRevision: contextInstance.gateway.connectionRevision + 1,
      });
      for (const cb of listenerSet) {
        cb(contextInstance.gateway.snapshot);
      }
    },
    settled: () => vi.waitFor(() => expect(creatorOwnerInstance.pending).toBeNull()),
  };
}

function replaceWaitingConnections(f: Awaited<ReturnType<typeof setupOwnerFixture>>) {
  const retiredRefs = [];
  for (let idx = 0; idx < 8; idx++) {
    retiredRefs.push(new WeakRef(f.context.gateway.snapshot.client!));
    f.connect();
    f.action(`agent-${idx}`);
  }
  return { retired: retiredRefs, unowned: new WeakRef({ control: true }) };
}

describe("Sovereign Template Creator Owner Suite", () => {
  it("releases superseded clients before a held import settles and starts only the latest target", async () => {
    const f = await setupOwnerFixture();
    f.action();
    await f.importing;
    const { retired, unowned } = replaceWaitingConnections(f);
    const currentRef = new WeakRef(f.context.gateway.snapshot.client!);
    try {
      await collectGarbageForTest();
      expect(unowned.deref()).toBeUndefined();
      expect(currentRef.deref()).toBeDefined();
      expect(retired.every((c) => c.deref() === undefined)).toBe(true);
      expect(f.request).not.toHaveBeenCalled();
    } finally {
      f.ready.resolve();
      await vi.dynamicImportSettled();
    }
    await vi.waitFor(() => expect(f.context.navigate).toHaveBeenCalledOnce());
    expect(f.request).toHaveBeenCalledWith("templates.drafts.create", { agentId: "agent-7" });
    expect(
      f.request.mock.calls.filter(([m]) => m === "templates.drafts.create"),
    ).toHaveLength(1);
  });

  it("reserves the first clicked agent before import, then navigates only after send acknowledgement", async () => {
    const f = await setupOwnerFixture();
    expect(f.owner.flow).toBeNull();
    const ackDeferred = Promise.withResolvers<{ status: string }>();
    f.request.mockImplementation(async (method) =>
      method === "chat.send"
        ? ackDeferred.promise
        : { draftId: "draft-a", prompt: "Create a shareable Template" },
    );
    f.action();
    f.action("writer");
    await f.importing;
    f.context.agentSelection.set("writer");
    expect(f.request).not.toHaveBeenCalled();
    f.ready.resolve();
    await vi.waitFor(() => expect(f.request).toHaveBeenCalledWith("chat.send", expect.anything()));
    expect(f.request).toHaveBeenCalledWith("templates.drafts.create", { agentId: "research" });
    expect(
      f.request.mock.calls.filter(([m]) => m === "templates.drafts.create"),
    ).toHaveLength(1);
    expect(f.context.navigate).not.toHaveBeenCalled();
    ackDeferred.resolve({ status: "started" });
    await vi.waitFor(() => expect(f.context.navigate).toHaveBeenCalledOnce());
    expect(f.owner.flow?.hasActiveDraft).toBe(true);
  });

  it.each(["client", "revision", "disconnected", "create", "send", "Lab"])(
    "rejects a held import after %s authority changes, then permits a fresh attempt",
    async (changeType) => {
      const f = await setupOwnerFixture();
      f.action();
      await f.importing;
      const { snapshot } = f.context.gateway;
      const client = snapshot.client;
      const hello = snapshot.hello;
      if (changeType === "client") {
        snapshot.client = null;
      } else if (changeType === "revision") {
        Object.assign(f.context.gateway, { connectionRevision: 1 });
      } else if (changeType === "disconnected") {
        snapshot.phase = "reconnecting";
      } else if (changeType === "Lab") {
        Object.assign(f.context.runtimeConfig.state.configSnapshot!, {
          sourceConfig: { gateway: { controlUi: { experimental: { templates: false } } } },
        });
      } else {
        snapshot.hello = {
          ...hello!,
          features: { methods: changeType === "create" ? ["chat.send"] : ["templates.drafts.create"] },
        };
      }
      f.ready.resolve();
      await f.settled();
      expect(f.request).not.toHaveBeenCalled();
      expect(f.owner.flow).toBeNull();
      Object.assign(snapshot, { client, hello, phase: "connected" });
      Object.assign(f.context.runtimeConfig.state.configSnapshot!, {
        sourceConfig: { gateway: { controlUi: { experimental: { templates: true } } } },
      });
      f.action();
      await vi.waitFor(() => expect(f.context.navigate).toHaveBeenCalledOnce());
    },
  );

  it("does not release a successor connection's reservation when the old import settles", async () => {
    const f = await setupOwnerFixture();
    f.action();
    await f.importing;
    const oldPending = f.owner.pending;
    Object.assign(f.context.gateway, { connectionRevision: 1 });
    f.action("writer");
    expect(f.owner.pending).not.toBe(oldPending);
    f.ready.resolve();
    await vi.waitFor(() => expect(f.context.navigate).toHaveBeenCalledOnce());
    expect(f.request).toHaveBeenCalledWith("templates.drafts.create", { agentId: "writer" });
    expect(
      f.request.mock.calls.filter(([m]) => m === "templates.drafts.create"),
    ).toHaveLength(1);
  });

  it("admits a successor connection while the old flow's issued write is still pending", async () => {
    const f = await setupOwnerFixture();
    const oldWriteDeferred = Promise.withResolvers<Awaited<ReturnType<typeof f.request>>>();
    f.request.mockImplementation(() => oldWriteDeferred.promise);
    f.action();
    f.ready.resolve();
    await vi.waitFor(() =>
      expect(f.request).toHaveBeenCalledWith("templates.drafts.create", expect.anything()),
    );
    const successorMock = vi.fn(async (method: string) =>
      method === "templates.drafts.create"
        ? { draftId: "draft-b", prompt: "Create a shareable Template" }
        : { status: "started" },
    );
    f.connect(successorMock);
    f.action("writer");
    await vi.waitFor(() => expect(f.context.navigate).toHaveBeenCalledOnce());
    expect(successorMock).toHaveBeenCalledWith("templates.drafts.create", { agentId: "writer" });
    oldWriteDeferred.resolve({ draftId: "old-draft", prompt: "Old prompt" });
    await vi.dynamicImportSettled();
    expect(f.request).toHaveBeenCalledOnce();
    expect(f.context.navigate).toHaveBeenCalledOnce();
  });

  it.each(["open", "start"])(
    "shares the direct route flow and preserves its newer %s intent",
    async (intent) => {
      const f = await setupOwnerFixture();
      f.action();
      await f.importing;
      const { templateCreatorFlow } = await vi.importActual<
        typeof import("../TemplateCreatorFlowService.ts")
      >("../TemplateCreatorFlowService.ts");
      const direct = templateCreatorFlow(f.context);
      if (intent === "open") {
        direct.open("writer", "existing-draft");
      } else {
        await direct.start("writer");
      }
      expect(f.owner.flow).toBe(direct);
      expect(templateCreatorFlow(f.context)).toBe(direct);
      f.ready.resolve();
      await vi.dynamicImportSettled();
      await f.settled();
      expect(f.context.navigate).toHaveBeenCalledOnce();
      expect(f.request.mock.calls.filter(([m]) => m === "templates.drafts.create")).toEqual(
        intent === "open" ? [] : [["templates.drafts.create", { agentId: "writer" }]],
      );
    },
  );

  it("shows a rejected import and retries the latest connection's clicked target", async () => {
    const f = await setupOwnerFixture();
    f.action();
    await f.importing;
    f.connect();
    f.action("writer");
    f.connect();
    f.action("reviewer");
    f.ready.reject(new Error("Creator module unavailable"));
    await f.settled();
    expect(f.request).not.toHaveBeenCalled();
    expect(mockedToastFn).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("Creator module unavailable"),
        actionLabel: "Retry",
        onAction: expect.any(Function),
      }),
    );
    vi.doUnmock("../TemplateCreatorFlowService.ts");
    const toastCall = mockedToastFn.mock.calls[0]?.[0];
    toastCall!.onAction!();
    await vi.waitFor(() => expect(f.context.navigate).toHaveBeenCalledOnce());
    expect(f.request).toHaveBeenCalledWith("templates.drafts.create", { agentId: "reviewer" });
  });
});
