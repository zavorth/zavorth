import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import { createApplicationConfigCapability } from "../../../../app/config.ts";
import type { ApplicationContext } from "../../../../app/context.ts";
import { sourceConfigSnapshot } from "../../../../lib/config/config-snapshot.test-support.ts";
import { createRuntimeConfigCapability } from "../../../../lib/config/runtime-config-capability.ts";
import { uploadsDisabledMessage } from "../../../../lib/uploads.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import * as avatarImageService from "../AgentAvatarImageService.ts";
import {
  resetIdentityDraft,
  saveIdentityDraft,
  selectIdentityAvatar,
  setIdentityAvatar,
  setIdentityDraftField,
} from "../AgentIdentityActionsService.ts";
import type { AgentIdentityEditorHost, AvatarDataUrlResult } from "../AgentIdentityContracts.ts";

const avatarDataUrlMock = vi.fn<typeof avatarImageService.fileToAvatarDataUrl>();

beforeEach(() => {
  vi.spyOn(avatarImageService, "fileToAvatarDataUrl").mockImplementation(avatarDataUrlMock);
});

afterEach(() => {
  avatarDataUrlMock.mockReset();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function createEditorHostFixture(): AgentIdentityEditorHost {
  return {
    identityDraft: { name: null, emoji: null, avatar: null },
    identitySaving: false,
    identityOutcome: null,
  };
}

function buildSaveOptionsFixture(
  hostState: AgentIdentityEditorHost,
  gatewayClientMock = { request: vi.fn() } as unknown as GatewayBrowserClient,
) {
  return {
    host: hostState,
    expectedClient: gatewayClientMock,
    agentId: "main",
    agents: {} as ApplicationContext["agents"],
    agentIdentity: {} as ApplicationContext["agentIdentity"],
    canDispatch: () => true,
    isCurrent: () => true,
    onSaved: vi.fn(),
    onRetry: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  };
}

describe("Sovereign Agent Identity Actions Suite", () => {
  it("keeps an accepted generated avatar when an older upload finishes", async () => {
    const host = createEditorHostFixture();
    const { promise: pendingPromise, resolve: resolveUpload } =
      createDeferred<AvatarDataUrlResult>();
    avatarDataUrlMock.mockReturnValueOnce(pendingPromise);
    selectIdentityAvatar(host, new File(["image"], "avatar.png", { type: "image/png" }));
    setIdentityAvatar(host, "data:image/webp;base64,YXZhdGFy");
    resolveUpload({ ok: true, dataUrl: "data:image/png;base64,b2xk" });
    await Promise.resolve();
    expect(host.identityDraft.avatar).toBe("data:image/webp;base64,YXZhdGFy");
  });

  it("queues persistence only after a valid uploaded avatar is ready", async () => {
    const host = createEditorHostFixture();
    const onSelectedSpy = vi.fn();
    avatarDataUrlMock.mockResolvedValueOnce({
      ok: true,
      dataUrl: "data:image/png;base64,aA==",
    });
    selectIdentityAvatar(host, {} as File, undefined, onSelectedSpy);
    expect(onSelectedSpy).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onSelectedSpy).toHaveBeenCalledOnce());
    expect(host.identityDraft.avatar).toBe("data:image/png;base64,aA==");
  });

  it("rejects disabled avatar reads and results finishing after policy changes", async () => {
    const baseCapability = createApplicationConfigCapability({ resourceBasePath: "" });
    const configWrapper = {
      ...baseCapability,
      current: { ...baseCapability.current, uploadsEnabled: false },
    };
    const host = createEditorHostFixture();
    selectIdentityAvatar(host, {} as File, configWrapper);
    expect(avatarDataUrlMock).not.toHaveBeenCalled();
    expect((await host.identityOutcome)?.error).toBe(uploadsDisabledMessage());

    configWrapper.current.uploadsEnabled = true;
    const { promise: deferredUpload, resolve: resolveAvatar } =
      createDeferred<AvatarDataUrlResult>();
    avatarDataUrlMock.mockReturnValueOnce(deferredUpload);
    selectIdentityAvatar(host, {} as File, configWrapper);
    configWrapper.current.uploadsEnabled = false;
    resolveAvatar({ ok: true, dataUrl: "data:image/png;base64,aA==" });
    await Promise.resolve();
    expect(host.identityDraft.avatar).toBeNull();
    expect((await host.identityOutcome)?.error).toBe(uploadsDisabledMessage());
  });

  it("does not dispatch an already selected avatar after uploads are disabled", async () => {
    const baseCapability = createApplicationConfigCapability({ resourceBasePath: "" });
    const configDisabled = {
      ...baseCapability,
      current: { ...baseCapability.current, uploadsEnabled: false },
    };
    const host = createEditorHostFixture();
    host.identityDraft.avatar = "data:image/png;base64,aA==";
    const externalMutationRunner = vi.fn();
    await saveIdentityDraft({
      ...buildSaveOptionsFixture(host),
      config: configDisabled,
      runtimeConfig: { runExternalMutation: externalMutationRunner } as unknown as ApplicationContext["runtimeConfig"],
    });
    expect(externalMutationRunner).not.toHaveBeenCalled();
    expect((await host.identityOutcome)?.error).toBe(uploadsDisabledMessage());
  });

  it("keeps unsupported blank edits visible without sending an update", async () => {
    const host = createEditorHostFixture();
    host.identityDraft.name = "  ";
    const externalMutationRunner = vi.fn();
    await saveIdentityDraft({
      ...buildSaveOptionsFixture(host),
      runtimeConfig: { runExternalMutation: externalMutationRunner } as unknown as ApplicationContext["runtimeConfig"],
    });
    expect(externalMutationRunner).not.toHaveBeenCalled();
    expect(host.identityDraft.name).toBe("  ");
  });

  it("drops an avatar decode that completes after the selected agent resets", async () => {
    const { promise: pendingUpload, resolve: finishDecode } =
      createDeferred<AvatarDataUrlResult>();
    avatarDataUrlMock.mockReturnValueOnce(pendingUpload);
    const host = createEditorHostFixture();

    selectIdentityAvatar(host, {} as File);
    resetIdentityDraft(host);
    finishDecode({ ok: true, dataUrl: "data:image/png;base64,stale" });
    await Promise.resolve();

    expect(host.identityDraft.avatar).toBeNull();
  });

  it.each([
    ["unusable", "Couldn’t use that image. Choose an image file up to 2 MB."],
    ["too-detailed", "Couldn’t save that avatar. Try a simpler image."],
  ] as const)("explains a %s avatar rejection", async (rejectionReason, expectedFragment) => {
    avatarDataUrlMock.mockResolvedValueOnce({ ok: false, reason: rejectionReason });
    const host = createEditorHostFixture();

    selectIdentityAvatar(host, {} as File);
    await Promise.resolve();
    await Promise.resolve();

    expect((await host.identityOutcome)?.error).toContain(expectedFragment);
    expect(host.identityDraft.avatar).toBeNull();
  });

  it("config.set flushes a pending config draft before agents.update and refreshes afterward", async () => {
    vi.useFakeTimers();
    const methodExecutionOrder: string[] = [];
    let runtimeConfigData: Record<string, unknown> = { pending: false };
    let revisionChecksum = "hash-1";
    const dispatchRequest = vi.fn(async (rpcMethod: string, payload?: unknown) => {
      if (rpcMethod === "config.get") {
        methodExecutionOrder.push(rpcMethod);
        return sourceConfigSnapshot(runtimeConfigData, revisionChecksum);
      }
      if (rpcMethod === "config.set") {
        methodExecutionOrder.push(rpcMethod);
        runtimeConfigData = JSON.parse((payload as { raw: string }).raw) as Record<string, unknown>;
        revisionChecksum = "hash-2";
        return { config: runtimeConfigData, hash: revisionChecksum };
      }
      if (rpcMethod === "agents.update") {
        methodExecutionOrder.push(rpcMethod);
        runtimeConfigData = {
          ...runtimeConfigData,
          identityName: (payload as { name: string }).name,
        };
        revisionChecksum = "hash-3";
        return {};
      }
      throw new Error(`Unexpected method ${rpcMethod}`);
    });
    const clientHarness = { request: dispatchRequest } as unknown as GatewayBrowserClient;
    const runtimeConfigInstance = createRuntimeConfigCapability({
      snapshot: {
        client: clientHarness,
        phase: "connected",
        sessionKey: "main",
        hello: gatewayHelloForMethods(["config.set"]),
      },
      subscribe: () => () => undefined,
    });
    await runtimeConfigInstance.ensureLoaded();
    methodExecutionOrder.length = 0;
    runtimeConfigInstance.patchForm(["pending"], true);
    const host = createEditorHostFixture();
    host.identityDraft.name = "Agent Smith";
    const agentsCapability = {
      refreshList: vi.fn(async () => undefined),
    } as unknown as ApplicationContext["agents"];
    const agentIdentityCapability = {
      invalidate: vi.fn(),
      ensure: vi.fn(async () => undefined),
    } as unknown as ApplicationContext["agentIdentity"];

    await saveIdentityDraft({
      ...buildSaveOptionsFixture(host, clientHarness),
      agents: agentsCapability,
      agentIdentity: agentIdentityCapability,
      runtimeConfig: runtimeConfigInstance,
    });

    expect(methodExecutionOrder).toEqual(["config.set", "agents.update", "config.get"]);
    expect(runtimeConfigInstance.state.configSnapshot?.hash).toBe("hash-3");
    expect(runtimeConfigInstance.state.configForm).toMatchObject({
      pending: true,
      identityName: "Agent Smith",
    });
    runtimeConfigInstance.dispose();
  });

  it.each(["Connection", "Access"])("does not dispatch after %s changes", async (changeDimension) => {
    const expectedClient = { request: vi.fn() } as unknown as GatewayBrowserClient;
    const fallbackClient = { request: vi.fn() } as unknown as GatewayBrowserClient;
    const host = createEditorHostFixture();
    host.identityDraft.name = "Agent Smith";
    const runtimeConfigCapability = {
      runExternalMutation: vi.fn(async (mutationTask, options) => {
        if (changeDimension === "Access") {
          if (options?.canDispatch?.()) {
            throw new Error("Expected identity access to be revoked.");
          }
          return {
            ok: false as const,
            reason: "unavailable" as const,
            error: options?.dispatchError ?? "Access changed.",
          };
        }
        try {
          return {
            ok: true as const,
            value: await mutationTask(fallbackClient),
            refresh: { ok: true as const },
          };
        } catch (error) {
          return { ok: false as const, reason: "error" as const, error: String(error) };
        }
      }),
    } as unknown as ApplicationContext["runtimeConfig"];

    await saveIdentityDraft({
      ...buildSaveOptionsFixture(host, changeDimension === "Connection" ? expectedClient : fallbackClient),
      runtimeConfig: runtimeConfigCapability,
      canDispatch: () => changeDimension !== "Access",
    });

    expect(fallbackClient.request).not.toHaveBeenCalled();
    expect((await host.identityOutcome)?.error).toContain(
      changeDimension === "Connection"
        ? "Couldn’t save the agent identity. Reconnect and try again."
        : "Access changed before the agent identity update started.",
    );
  });

  it("clears a committed identity draft while surfacing a config refresh warning", async () => {
    const host = createEditorHostFixture();
    host.identityDraft.name = "Agent Smith";
    const mockMutationRunner = vi.fn(async () => ({
      ok: true as const,
      value: {},
      refresh: { ok: false as const, error: "config.get failed after identity commit" },
    }));

    await saveIdentityDraft({
      ...buildSaveOptionsFixture(host),
      agents: {
        refreshList: vi.fn(async () => undefined),
      } as unknown as ApplicationContext["agents"],
      agentIdentity: {
        invalidate: vi.fn(),
        ensure: vi.fn(async () => undefined),
      } as unknown as ApplicationContext["agentIdentity"],
      runtimeConfig: { runExternalMutation: mockMutationRunner } as unknown as ApplicationContext["runtimeConfig"],
    });

    expect(mockMutationRunner).toHaveBeenCalledOnce();
    expect(host.identityDraft).toEqual({ name: null, emoji: null, avatar: null });
    expect((await host.identityOutcome)?.error).toContain(
      "config.get failed after identity commit",
    );
  });

  it("preserves edits made while an autosave is in flight", async () => {
    const host = createEditorHostFixture();
    host.identityDraft.name = "First name";
    const { promise: pauseMutationPromise, resolve: resumeMutation } = createDeferred();
    const runExternalMutation = vi.fn(async () => {
      await pauseMutationPromise;
      return { ok: true as const, value: {}, refresh: { ok: true as const } };
    });
    const savePromise = saveIdentityDraft({
      ...buildSaveOptionsFixture(host),
      agents: {
        refreshList: vi.fn(async () => undefined),
      } as unknown as ApplicationContext["agents"],
      agentIdentity: {
        invalidate: vi.fn(),
        ensure: vi.fn(async () => undefined),
      } as unknown as ApplicationContext["agentIdentity"],
      runtimeConfig: { runExternalMutation } as unknown as ApplicationContext["runtimeConfig"],
    });
    setIdentityDraftField(host, "name", "Second name");
    resumeMutation();
    await savePromise;

    expect(host.identityDraft.name).toBe("Second name");
    expect(host.identitySaving).toBe(false);
  });
});
