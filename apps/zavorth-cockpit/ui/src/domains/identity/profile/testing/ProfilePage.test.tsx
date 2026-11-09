/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { UserProfile } from "../../../../../../packages/gateway-protocol/src/index.ts";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import { createApplicationConfigCapability } from "../../../../app/config.ts";
import "../../../../app/user-prefs-request.ts";
import type { AuthenticatedUser } from "../../../../app/user-profile.ts";
import { i18n, t } from "../../../../i18n/index.ts";
import { setAvatarGatewayOrigin } from "../../../../lib/identity-avatar-context.ts";
import { uploadsDisabledMessage } from "../../../../lib/uploads.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { openPicker, choosePickerValue } from "../../../../test-helpers/select-picker.ts";
import { waitForSolid, flush } from "../../../../test-helpers/solid-settle.ts";
import * as avatarProcessing from "../../avatar/AvatarProcessingService.ts";
import {
  createConnectedContext,
  modelAccountProfile,
  mountProfilePage,
} from "./ProfilePageTestSupport.tsx";
import { mockRpc } from "./ProfileRpcTestSupport.ts";

const getRefreshButton = (domRoot: ParentNode) =>
  domRoot.querySelector<HTMLButtonElement>(".profile-refresh");

function filterRpcCalls(requestMock: { mock: { calls: readonly (readonly unknown[])[] } }, targetMethod: string) {
  return requestMock.mock.calls.filter(([name]) => name === targetMethod);
}

const getProfileNameInput = (domRoot: ParentNode) =>
  domRoot.querySelector<HTMLInputElement>(".identity-name-control input");

const mockAccountCatalog = {
  providers: [
    { id: "openai", label: "OpenAI", methods: [{ id: "browser", label: "Browser sign-in" }] },
  ],
};

const mockAccountWizardStep = {
  id: "redirect",
  type: "text",
  message: "Paste the redirect URL or wait for sign-in to finish.",
  externalUrl: "https://auth.openai.com/oauth/authorize?state=s",
};

function setupStubAvatarProcessing(decodeMock = vi.fn<() => Promise<void>>(async () => undefined)) {
  class MockUrlClass extends URL {
    public static override createObjectURL = vi.fn(() => "blob:avatar");
    public static override revokeObjectURL = vi.fn();
  }
  class MockImageClass {
    public decoding = "auto";
    public src = "";
    public naturalWidth = 512;
    public naturalHeight = 256;
    public decode = decodeMock;
  }
  vi.stubGlobal("URL", MockUrlClass);
  vi.stubGlobal("Image", MockImageClass);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((receiver, mimeType) => {
    receiver(new Blob([new Uint8Array([1, 2, 3])], { type: mimeType ?? "image/png" }));
  });
}

function selectProfileAvatarFile(
  domRoot: ParentNode,
  targetFile = new File(["avatar"], "avatar.png", { type: "image/png" }),
) {
  const avatarFileInput = domRoot.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(avatarFileInput, "files", {
    configurable: true,
    value: [targetFile],
  });
  avatarFileInput.dispatchEvent(new Event("change", { bubbles: true }));
}

async function startProfileSignInFlow(domRoot: ParentNode) {
  domRoot.querySelector<HTMLButtonElement>(".profile-auth-add-account")!.click();
  await waitForSolid(() =>
    expect(
      domRoot.querySelector<HTMLButtonElement>(".profile-auth-provider .picker-select__trigger")?.disabled,
    ).toBe(false),
  );
  await openPicker(domRoot.querySelector<HTMLElement>(".profile-auth-provider")!);
  await waitForSolid(() =>
    expect(domRoot.querySelector('[role="option"][data-value="openai"]')).not.toBeNull(),
  );
  const providerPicker = domRoot.querySelector<HTMLElement>(".profile-auth-provider")!;
  await choosePickerValue(providerPicker, "openai");
  await waitForSolid(() =>
    expect(domRoot.querySelector<HTMLButtonElement>(".profile-auth-connect-start")?.disabled).toBe(false),
  );
  domRoot.querySelector<HTMLButtonElement>(".profile-auth-connect-start")!.click();
}

describe("Sovereign Profile Page Component", () => {
  beforeEach(async () => {
    await i18n.setLocale("en");
  });

  afterEach(async () => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await i18n.setLocale("en");
  });

  it("refreshes translated copy when the locale changes while mounted", async () => {
    const { context } = createConnectedContext(vi.fn() as GatewayBrowserClient["request"]);
    const pageElement = mountProfilePage(context);
    await waitForSolid(() =>
      expect(pageElement.querySelector("#settings-profile-identity h2")).not.toBeNull(),
    );

    const sectionTitleElement = pageElement.querySelector("#settings-profile-identity h2");
    const originalEnglishTitle = sectionTitleElement?.textContent?.trim();

    await i18n.setLocale("de");
    flush();

    await waitForSolid(() => {
      const translatedTitle = pageElement
        .querySelector("#settings-profile-identity h2")
        ?.textContent?.trim();
      expect(translatedTitle).toBe(t("profilePage.identity.title"));
      expect(translatedTitle).not.toBe(originalEnglishTitle);
    });
  });

  it("renders identity before Usage statistics and opens the usage page", async () => {
    const activeProfile = modelAccountProfile;
    const requestMock = mockRpc({
      "users.prefs.get": () => ({ status: "ok", entries: {} }),
      "users.self": () => ({ profile: activeProfile }),
      "users.listModelAccounts": () => ({ profileId: activeProfile.id, accounts: [], links: [] }),
    });

    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
      id: activeProfile.id,
      email: activeProfile.emails[0],
      name: activeProfile.displayName ?? undefined,
    });
    const pageElement = mountProfilePage(harness.context);

    await waitForSolid(() => expect(pageElement.querySelector("#settings-profile-identity")).not.toBeNull());
    await waitForSolid(() =>
      expect(pageElement.querySelector('[data-github-connection="personal"]')).not.toBeNull(),
    );

    await waitForSolid(() =>
      expect(requestMock.mock.calls.map(([m]) => m).toSorted()).toEqual(
        [
          "users.self",
          "users.listModelAccounts",
          "users.prefs.get",
          "users.channelIdentity",
          "users.channelIdentity",
        ].toSorted(),
      ),
    );

    const identitySection = pageElement.querySelector("#settings-profile-identity");
    expect(identitySection?.textContent).toContain("Unavailable");
    expect(identitySection?.textContent).not.toContain("No single verified GitHub sign-in account");
    expect(
      [...(identitySection?.querySelectorAll(".settings-row__title") ?? [])].filter(
        (node) => node.textContent?.trim() === "Linked emails",
      ),
    ).toHaveLength(1);

    const docsLink = pageElement.querySelector<HTMLAnchorElement>(".page-subtitle a");
    expect(docsLink?.textContent?.trim()).toBe("Learn more");
    expect(docsLink?.href).toBe("https://docs.zavorth.ai/concepts/user-model");
    expect(pageElement.querySelector(".profile-stats")).toBeNull();
    expect(pageElement.querySelector(".profile-heatmap")).toBeNull();

    const usageRow = pageElement.querySelector<HTMLButtonElement>("button.settings-row--nav");
    expect(usageRow?.textContent).toContain("Usage statistics");
    expect(pageElement.querySelector("#settings-profile-identity")?.compareDocumentPosition(usageRow!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );

    usageRow?.click();
    expect(harness.context.navigate).toHaveBeenCalledWith("usage");
  });

  it("offers identity connection setup without profile RPCs or secret inputs for unidentified connections", async () => {
    const requestMock = vi.fn();
    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"]);
    const pageElement = mountProfilePage(harness.context);

    await waitForSolid(() =>
      expect(pageElement.querySelector("#settings-profile-identity")?.textContent).toContain(
        "This connection has no personal profile",
      ),
    );

    expect(
      requestMock.mock.calls.some(
        ([m]) =>
          m === "users.self" ||
          m === "users.listModelAccounts" ||
          m.startsWith("users.authConnect."),
      ),
    ).toBe(false);

    const identitySection = pageElement.querySelector("#settings-profile-identity");
    expect(identitySection?.textContent).toContain("This connection has no personal profile");
    expect(identitySection?.textContent).toContain("Cloudflare Access, Tailscale Serve, or a trusted proxy");
    expect(pageElement.querySelector('a[href="https://docs.zavorth.ai/concepts/user-model"]')).not.toBeNull();
    expect(pageElement.querySelector(".identity-name-control")).toBeNull();
    expect(pageElement.querySelector('input[type="file"]')).toBeNull();
    expect(pageElement.querySelector(".profile-refresh")).not.toBeNull();
    expect(pageElement.querySelector('.profile-auth-add-account, input[type="password"]')).toBeNull();
    expect(pageElement.textContent).toContain("ws://test.invalid");
    expect(pageElement.textContent).toContain("Personal");

    [...pageElement.querySelectorAll("button")]
      .find((btn) => btn.textContent?.trim() === "Connection settings")
      ?.click();
    expect(harness.context.navigate).toHaveBeenCalledWith("connection");
  });

  it("falls back to initials when no profile avatar route can be built", async () => {
    setAvatarGatewayOrigin(null);
    const activeProfile = {
      ...modelAccountProfile,
      displayName: "Ada Lovelace",
      emails: ["profile-preview@example.test"],
      hasAvatar: false,
    };

    const requestMock = mockRpc({
      "users.prefs.get": () => ({ status: "ok", entries: {} }),
      "users.self": () => ({ profile: activeProfile }),
      "users.listModelAccounts": () => ({ profileId: activeProfile.id, accounts: [], links: [] }),
    });

    const { context } = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
      id: activeProfile.id,
      name: activeProfile.displayName,
    });
    context.gateway.connection.gatewayUrl = "file:///profile-preview";
    const pageElement = mountProfilePage(context);

    await waitForSolid(() =>
      expect(pageElement.querySelector("zavorth-viewer-avatar")?.textContent?.trim()).toBe("AL"),
    );
    expect(pageElement.querySelector("zavorth-viewer-avatar img")).toBeNull();
  });

  it("falls back to the text avatar when the hero image fails to load", async () => {
    const requestMock = vi.fn();
    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"]);
    const agentsState = harness.context.agents.state as unknown as {
      agentsList: {
        defaultId: string;
        agents: Array<{
          id: string;
          identity: { name: string; emoji: string; avatarUrl: string };
        }>;
      };
    };

    agentsState.agentsList = {
      defaultId: "main",
      agents: [
        {
          id: "main",
          identity: {
            name: "ZavorthMascot",
            emoji: "⚡",
            avatarUrl: "data:image/png;base64,unloadable",
          },
        },
      ],
    };

    const pageElement = mountProfilePage(harness.context);
    await waitForSolid(() =>
      expect(pageElement.querySelector(".profile-hero__avatar .identity-avatar--agent")).not.toBeNull(),
    );

    const avatarElement = pageElement.querySelector(".profile-hero__avatar .identity-avatar--agent")!;
    const imageElement = avatarElement.querySelector("img");
    expect(imageElement?.getAttribute("src")).toBe("data:image/png;base64,unloadable");
    expect(avatarElement.classList).not.toContain("is-pending");

    imageElement?.dispatchEvent(new Event("error"));
    await waitForSolid(() => expect(avatarElement.classList).toContain("is-fallback"));

    expect(avatarElement.querySelector(".identity-avatar__image")).toBe(imageElement);
    expect(avatarElement.getAttribute("data-avatar-state")).toBe("failed");
    expect(avatarElement.classList).toContain("is-fallback");
    expect(avatarElement.classList).not.toContain("is-pending");
    expect(avatarElement.querySelector(".identity-avatar__text")?.getAttribute("data-avatar")).toBe("⚡");
  });

  it("fetches a protected hero avatar with the current Control UI credential", async () => {
    const createUrlSpy = vi.fn(() => "blob:hero-avatar");
    const revokeUrlSpy = vi.fn();

    vi.stubGlobal(
      "URL",
      class extends URL {
        public static override createObjectURL = createUrlSpy;
        public static override revokeObjectURL = revokeUrlSpy;
      },
    );

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(["avatar"], { type: "image/svg+xml" }),
    });
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);

    const harness = createConnectedContext(vi.fn() as GatewayBrowserClient["request"]);
    harness.context.gateway.connection.token = "profile-token";
    setAvatarGatewayOrigin(harness.context.gateway.connection.gatewayUrl, ["profile-token"]);

    harness.context.agents.state.agentsList = {
      defaultId: "main",
      mainKey: "main",
      scope: "per-sender",
      agents: [
        {
          id: "main",
          identity: { name: "ZavorthMascot", emoji: "⚡", avatarUrl: "/avatar/main" },
        },
      ],
    };

    const pageElement = mountProfilePage(harness.context);
    await waitForSolid(() => {
      expect(fetchMock).toHaveBeenCalledWith(new URL("/avatar/main", window.location.origin).href, {
        credentials: "include",
        headers: { Authorization: "Bearer profile-token" },
        signal: expect.any(AbortSignal),
      });
      expect(
        pageElement
          .querySelector<HTMLImageElement>(".profile-hero__avatar .identity-avatar__image")
          ?.getAttribute("src"),
      ).toBe("blob:hero-avatar");
    });

    pageElement.unmount();
    setAvatarGatewayOrigin(null);
    expect(revokeUrlSpy).toHaveBeenCalledWith("blob:hero-avatar");
  });

  it("keeps identity refresh single-flight and allows retry after settlement", async () => {
    const activeProfile = modelAccountProfile;
    const firstIdentityDeferred = createDeferred<never>();
    const requestMock = mockRpc({
      "users.prefs.get": () => ({ status: "ok", entries: {} }),
      "users.self": () => (requestMock.mock.calls.length === 1 ? firstIdentityDeferred.promise : { profile: activeProfile }),
    });

    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
      id: activeProfile.id,
      email: activeProfile.emails[0],
      name: activeProfile.displayName ?? undefined,
    });
    const pageElement = mountProfilePage(harness.context);

    await waitForSolid(() => expect(filterRpcCalls(requestMock, "users.self")).toHaveLength(1));
    flush();

    const refreshBtn = getRefreshButton(pageElement)!;
    expect(refreshBtn.disabled).toBe(true);
    expect(refreshBtn.getAttribute("aria-busy")).toBe("true");
    expect(refreshBtn.getAttribute("aria-label")).toBe(t("common.refreshing"));

    refreshBtn.click();
    refreshBtn.click();
    flush();
    expect(filterRpcCalls(requestMock, "users.self")).toHaveLength(1);

    firstIdentityDeferred.reject(new Error("identity unavailable: OPENAI_API_KEY=sk-1234567890abcdef"));
    await waitForSolid(() => expect(refreshBtn.disabled).toBe(false));
    expect(refreshBtn.getAttribute("aria-busy")).toBeNull();
    expect(refreshBtn.getAttribute("aria-label")).toBe(t("common.refresh"));
    expect(pageElement.textContent).toContain("identity unavailable: OPENAI_API_KEY=sk-123...cdef");
    expect(pageElement.textContent).not.toContain("sk-1234567890abcdef");

    refreshBtn.click();
    await waitForSolid(() => expect(filterRpcCalls(requestMock, "users.self")).toHaveLength(2));
    await waitForSolid(() => expect(getProfileNameInput(pageElement)?.value).toBe("Ada"));
  });

  it("replaces an in-flight identity request after a same-client reconnect", async () => {
    const staleProfile: UserProfile = {
      ...modelAccountProfile,
      displayName: "Stale identity",
    };
    const freshProfile = { ...staleProfile, displayName: "Fresh identity", updatedAt: 3 };
    const staleDeferred = createDeferred<{ profile: UserProfile }>();
    const freshDeferred = createDeferred<{ profile: UserProfile }>();

    const requestMock = mockRpc({
      "users.prefs.get": () => ({ status: "ok", entries: {} }),
      "users.listModelAccounts": () => ({ profileId: "profile-1", accounts: [], links: [] }),
      "users.self": () =>
        filterRpcCalls(requestMock, "users.self").length === 1 ? staleDeferred.promise : freshDeferred.promise,
    });

    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
      id: staleProfile.id,
      email: staleProfile.emails[0],
      name: staleProfile.displayName ?? undefined,
    });
    const pageElement = mountProfilePage(harness.context);

    const getSelfCalls = () => filterRpcCalls(requestMock, "users.self");
    await waitForSolid(() => expect(getSelfCalls()).toHaveLength(1));

    harness.emitConnected(false);
    flush();
    harness.emitConnected(true);
    await waitForSolid(() => expect(getSelfCalls()).toHaveLength(2));

    freshDeferred.resolve({ profile: freshProfile });
    await waitForSolid(() => expect(getProfileNameInput(pageElement)?.value).toBe("Fresh identity"));

    staleDeferred.resolve({ profile: staleProfile });
    await staleDeferred.promise;
    await Promise.resolve();
    flush();

    expect(getProfileNameInput(pageElement)?.value).toBe("Fresh identity");
    expect(getSelfCalls()).toHaveLength(2);
  });

  it.each([
    { stage: "preprocessing", outcome: "success" },
    { stage: "preprocessing", outcome: "failure" },
    { stage: "mutation", outcome: "success" },
    { stage: "mutation", outcome: "failure" },
  ])("retires avatar $stage $outcome without disturbing a newer save", async ({ stage, outcome }) => {
    let activeProfile = { ...modelAccountProfile };
    const staleDecodeDeferred = createDeferred();
    const staleMutationDeferred = createDeferred<{ profile: UserProfile; avatarRevision: string }>();
    const currentMutationDeferred = createDeferred<{ profile: UserProfile; avatarRevision: string }>();
    const decodeFunction = vi.fn<() => Promise<void>>(async () => undefined);

    if (stage === "preprocessing") {
      decodeFunction.mockImplementationOnce(() => staleDecodeDeferred.promise);
    }
    setupStubAvatarProcessing(decodeFunction);

    let avatarRequestsCount = 0;
    const requestMock = mockRpc({
      "users.prefs.get": () => ({ status: "ok", entries: {} }),
      "users.self": () => ({ profile: activeProfile }),
      "users.listModelAccounts": () => ({ profileId: activeProfile.id, accounts: [], links: [] }),
      "users.setAvatar": () => {
        avatarRequestsCount += 1;
        return stage === "mutation" && avatarRequestsCount === 1
          ? staleMutationDeferred.promise
          : currentMutationDeferred.promise;
      },
    });

    const avatarBeforeAddress = "/api/users/profile-1/avatar?v=before";
    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
      id: activeProfile.id,
      name: activeProfile.displayName ?? undefined,
      avatarUrl: avatarBeforeAddress,
    });

    const pageElement = mountProfilePage(harness.context);
    const getNameInput = () => getProfileNameInput(pageElement);

    await waitForSolid(() => expect(getNameInput()?.disabled).toBe(false));
    selectProfileAvatarFile(pageElement);
    await waitForSolid(() =>
      expect(stage === "preprocessing" ? decodeFunction.mock.calls.length : avatarRequestsCount).toBe(1),
    );

    harness.emitConnected(false);
    harness.emitConnected(true);
    await waitForSolid(() => expect(getNameInput()?.disabled).toBe(false));

    getNameInput()!.value = "Current draft";
    getNameInput()!.dispatchEvent(new Event("input", { bubbles: true }));
    selectProfileAvatarFile(pageElement);

    const expectedAvatarRequestsTotal = stage === "preprocessing" ? 1 : 2;
    await waitForSolid(() => expect(avatarRequestsCount).toBe(expectedAvatarRequestsTotal));

    if (outcome === "failure") {
      (stage === "preprocessing" ? staleDecodeDeferred : staleMutationDeferred).reject(new Error("Retired save"));
    } else if (stage === "preprocessing") {
      staleDecodeDeferred.resolve();
    } else {
      staleMutationDeferred.resolve({
        profile: { ...activeProfile, displayName: "Retired identity" },
        avatarRevision: "retired",
      });
    }

    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
    flush();

    expect(avatarRequestsCount).toBe(expectedAvatarRequestsTotal);
    expect(getNameInput()?.disabled).toBe(true);
    expect(getNameInput()?.value).toBe("Current draft");
    expect(pageElement.querySelector('[role="alert"]')).toBeNull();
    expect(harness.context.gateway.snapshot.selfUser?.avatarUrl).toBe(avatarBeforeAddress);
    expect(filterRpcCalls(requestMock, "users.self")).toHaveLength(2);

    activeProfile = { ...activeProfile, hasAvatar: true, avatarMime: "image/png", updatedAt: 3 };
    currentMutationDeferred.resolve({ profile: activeProfile, avatarRevision: "current" });

    await waitForSolid(() => expect(getNameInput()?.disabled).toBe(false));
    expect(getNameInput()?.value).toBe("Current draft");
    expect(harness.context.gateway.snapshot.selfUser?.avatarUrl).toContain("?v=current");
    expect(filterRpcCalls(requestMock, "users.self")).toHaveLength(3);
  });

  it("bootstraps and refreshes the connected user's profile through users.self", async () => {
    let currentAvatarRevision = "avatar-content-hash-png";
    let triggerAvatarPresenceUpdate: (() => void) | undefined;
    let activeProfile: UserProfile = {
      ...modelAccountProfile,
      emails: ["ada@example.test", "ada@work.test"],
    };

    const nameSaveDeferred = createDeferred<{ profile: UserProfile }>();
    onTestFinished(() => nameSaveDeferred.resolve({ profile: activeProfile }));

    const requestMock = vi.fn(async (method: string, params?: unknown) => {
      if (method === "users.prefs.get") {
        return { status: "ok", entries: {} };
      }
      if (method === "users.self") {
        return { profile: activeProfile };
      }
      if (method === "users.listModelAccounts") {
        return { profileId: "profile-1", accounts: [], links: [] };
      }
      if (method === "users.setDisplayName") {
        expect(params).toEqual({ profileId: "profile-1", displayName: "Augusta Ada" });
        activeProfile = { ...activeProfile, displayName: "Augusta Ada", updatedAt: 3 };
        return nameSaveDeferred.promise;
      }
      if (method === "users.setAvatar") {
        activeProfile = {
          ...activeProfile,
          displayName: "Augusta Ada",
          avatarMime: "image/png",
          hasAvatar: true,
          updatedAt: 4,
        };
        triggerAvatarPresenceUpdate?.();
        return { profile: activeProfile, avatarRevision: currentAvatarRevision };
      }
      throw new Error(`unexpected method: ${method}`);
    });

    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
      id: "profile-1",
      email: "ada@example.test",
      name: "Ada",
    });

    triggerAvatarPresenceUpdate = () =>
      harness.context.gateway.updateSelfUser?.({
        avatarUrl: `/api/users/${activeProfile.id}/avatar?v=${currentAvatarRevision}`,
      });

    const pageElement = mountProfilePage(harness.context);
    await waitForSolid(() => expect(pageElement.querySelector("#settings-profile-identity")).not.toBeNull());
    await waitForSolid(() =>
      expect(pageElement.querySelector<HTMLInputElement>(".identity-name-control input")?.value).toBe(
        activeProfile.displayName,
      ),
    );

    const viewerElement = pageElement.querySelector<HTMLElement & { user?: AuthenticatedUser }>(
      "zavorth-viewer-avatar",
    );
    expect(viewerElement?.user?.id).toBe(activeProfile.id);
    expect(pageElement.textContent).toContain("ada@example.test");
    expect(pageElement.textContent).toContain("ada@work.test");
    expect(requestMock.mock.calls.some(([m]) => m === "users.list")).toBe(false);

    const nameInputElement = pageElement.querySelector<HTMLInputElement>('.identity-name-control input[type="text"]');
    await waitForSolid(() => expect(nameInputElement?.disabled).toBe(false));

    nameInputElement!.value = "Augusta Ada";
    nameInputElement!.dispatchEvent(new Event("input", { bubbles: true }));
    flush();

    pageElement.querySelector<HTMLButtonElement>('.identity-name-control button[type="submit"]')?.click();

    await waitForSolid(() =>
      expect(requestMock.mock.calls.some(([m]) => m === "users.setDisplayName")).toBe(true),
    );
    await waitForSolid(() => {
      expect(pageElement.querySelector<HTMLInputElement>('input[type="file"]')?.disabled).toBe(true);
      expect(pageElement.querySelector<HTMLButtonElement>(".identity-avatar-control .btn")?.disabled).toBe(true);
    });

    nameSaveDeferred.resolve({ profile: activeProfile });
    await waitForSolid(() =>
      expect(requestMock.mock.calls.filter(([m]) => m === "users.self")).toHaveLength(2),
    );
    flush();

    expect(pageElement.querySelector<HTMLInputElement>(".identity-name-control input")?.value).toBe("Augusta Ada");
    expect(harness.context.gateway.snapshot.selfUser?.name).toBe("Augusta Ada");

    const activeNameInput = pageElement.querySelector<HTMLInputElement>(".identity-name-control input")!;
    await waitForSolid(() => expect(activeNameInput.disabled).toBe(false));

    activeNameInput.value = "Unsaved draft";
    activeNameInput.dispatchEvent(new Event("input", { bubbles: true }));
    flush();

    const modelAccountsContainer = pageElement.querySelector("zavorth-model-accounts");
    expect(modelAccountsContainer?.textContent).not.toContain("Unsaved draft");

    setupStubAvatarProcessing();
    const processAvatarSpy = vi.spyOn(avatarProcessing, "processProfileAvatar");

    const fileInputElement = pageElement.querySelector<HTMLInputElement>('input[type="file"]')!;
    const avatarChooseButton = pageElement.querySelector<HTMLButtonElement>(".identity-avatar-control .btn")!;
    const clickSpy = vi.spyOn(fileInputElement, "click");

    avatarChooseButton.click();
    expect(avatarChooseButton.type).toBe("button");
    expect(clickSpy).toHaveBeenCalledOnce();

    const avatarUploadFile = new File(["avatar"], "avatar.webp", { type: "image/webp" });
    selectProfileAvatarFile(pageElement, avatarUploadFile);

    expect(processAvatarSpy).toHaveBeenCalledWith(avatarUploadFile);
    expect(fileInputElement).toMatchObject({ accept: "image/png,image/jpeg,image/webp", value: "" });

    await waitForSolid(() =>
      expect(requestMock.mock.calls.some(([m]) => m === "users.setAvatar")).toBe(true),
    );
    await waitForSolid(() =>
      expect(requestMock.mock.calls.filter(([m]) => m === "users.self")).toHaveLength(3),
    );
    flush();

    expect(harness.context.gateway.snapshot.selfUser?.avatarUrl).toContain(
      `/api/users/profile-1/avatar?v=${currentAvatarRevision}`,
    );
    expect(
      (
        pageElement.querySelector("zavorth-viewer-avatar") as
          | (HTMLElement & { user?: AuthenticatedUser })
          | null
      )?.user?.avatarUrl,
    ).toBe(`/api/users/profile-1/avatar?v=${currentAvatarRevision}`);
    expect(pageElement.querySelector<HTMLInputElement>(".identity-name-control input")?.value).toBe("Unsaved draft");

    const requestsCountForAvatar = requestMock.mock.calls.filter(([m]) => m === "users.setAvatar").length;
    currentAvatarRevision = "response-content-hash-png";
    triggerAvatarPresenceUpdate = undefined;

    await waitForSolid(() => expect(activeNameInput.disabled).toBe(false));
    selectProfileAvatarFile(pageElement);

    await waitForSolid(() =>
      expect(requestMock.mock.calls.filter(([m]) => m === "users.setAvatar")).toHaveLength(requestsCountForAvatar + 1),
    );
    await waitForSolid(() =>
      expect(harness.context.gateway.snapshot.selfUser?.avatarUrl).toContain(
        `/api/users/profile-1/avatar?v=${currentAvatarRevision}`,
      ),
    );
    await waitForSolid(() =>
      expect(
        (
          pageElement.querySelector("zavorth-viewer-avatar") as
            | (HTMLElement & { user?: AuthenticatedUser })
            | null
        )?.user?.avatarUrl,
      ).toContain(`/api/users/profile-1/avatar?v=${currentAvatarRevision}`),
    );

    await waitForSolid(() => expect(activeNameInput.disabled).toBe(false));
    requestMock.mockClear();

    pageElement.querySelector<HTMLButtonElement>(".profile-refresh")?.click();
    await waitForSolid(() =>
      expect(requestMock.mock.calls.some(([m]) => m === "users.self")).toBe(true),
    );
    await waitForSolid(() =>
      expect(pageElement.querySelector<HTMLInputElement>(".identity-name-control input")?.disabled).toBe(false),
    );
    expect(pageElement.querySelector<HTMLInputElement>(".identity-name-control input")?.value).toBe("Unsaved draft");

    const processingDeferred = createDeferred<Awaited<ReturnType<typeof avatarProcessing.processProfileAvatar>>>();
    vi.spyOn(avatarProcessing, "processProfileAvatar").mockReturnValue(processingDeferred.promise);

    selectProfileAvatarFile(pageElement);
    flush();
    requestMock.mockClear();

    pageElement.querySelector<HTMLButtonElement>(".profile-refresh")?.click();
    flush();
    expect(requestMock.mock.calls.some(([m]) => m === "users.self")).toBe(false);

    processingDeferred.resolve({ mime: "image/png", avatarBase64: "aA==" });
  });

  it("keeps model-account actions usable when identity refresh overlaps ChatGPT completion", async () => {
    const activeProfile = { ...modelAccountProfile };
    let savedLinks: Array<{ provider: string; authProfileId: string; updatedAt: number }> = [];
    const answerCompletionDeferred = createDeferred();

    const requestMock = mockRpc({
      "users.prefs.get": async () => ({ status: "ok", entries: {} }),
      "users.self": async () => ({ profile: activeProfile }),
      "users.listModelAccounts": async () => ({
        profileId: activeProfile.id,
        accounts: savedLinks.map((link) => ({
          ...link,
          label: "Ada · Personal workspace",
          authType: "oauth",
          selected: true,
        })),
        links: savedLinks,
      }),
      "users.authConnect.start": async (params) => {
        expect(params).toEqual({ profileId: "profile-1", provider: "openai", method: "browser" });
        return {
          connectId: "connect-1",
          expiresAtMs: Date.now() + 60_000,
        };
      },
      "users.authConnect.catalog": async () => mockAccountCatalog,
      "users.authConnect.status": async () => ({ status: "pending", step: mockAccountWizardStep }),
      "users.authConnect.answer": async (params) => {
        expect(params).toEqual({
          profileId: "profile-1",
          connectId: "connect-1",
          stepId: "redirect",
          value: "http://localhost:1455/auth/callback?code=abc&state=s",
        });
        await answerCompletionDeferred.promise;
        savedLinks = [{ provider: "openai", authProfileId: "openai:ada", updatedAt: 5 }];
        return { status: "connected", authProfileId: "openai:ada", links: savedLinks };
      },
    });

    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
      id: "profile-1",
      email: "ada@example.test",
      name: "Ada",
    });

    const pageElement = mountProfilePage(harness.context);
    await waitForSolid(() => expect(pageElement.querySelector(".profile-auth-add-account")).not.toBeNull());

    await startProfileSignInFlow(pageElement);
    await waitForSolid(() =>
      expect(pageElement.querySelector("#profile-account-auth-answer")).not.toBeNull(),
    );
    expect(pageElement.querySelector<HTMLAnchorElement>(".wizard-step__external-link")?.href).toContain(
      "auth.openai.com",
    );

    const redirectInput = pageElement.querySelector<HTMLInputElement>("#profile-account-auth-answer")!;
    redirectInput.value = "http://localhost:1455/auth/callback?code=abc&state=s";
    redirectInput.dispatchEvent(new Event("input", { bubbles: true }));
    flush();

    pageElement.querySelector<HTMLButtonElement>('.wizard-step__form button[type="submit"]')!.click();
    await waitForSolid(() =>
      expect(filterRpcCalls(requestMock, "users.authConnect.answer")).not.toHaveLength(0),
    );

    getRefreshButton(pageElement)!.click();
    await waitForSolid(() => expect(filterRpcCalls(requestMock, "users.self")).toHaveLength(2));
    await waitForSolid(() => expect(getRefreshButton(pageElement)?.disabled).toBe(false));

    answerCompletionDeferred.resolve();
    await waitForSolid(() => expect(pageElement.textContent).toContain("Ada · Personal workspace"));

    expect(pageElement.querySelector("#profile-account-auth-answer")).toBeNull();
    expect(pageElement.querySelector<HTMLButtonElement>(".profile-auth-add-account")?.disabled).toBe(false);
    expect(
      pageElement.querySelector<HTMLButtonElement>(".profile-auth-account-picker .picker-select__trigger")?.disabled,
    ).toBe(false);
  });

  it("rechecks avatar upload policy after processing and rerenders on config updates", async () => {
    let activeProfile = { ...modelAccountProfile };
    const requestMock = mockRpc({
      "users.prefs.get": () => ({ status: "ok", entries: {} }),
      "users.self": () => ({ profile: activeProfile }),
      "users.setDisplayName": () => {
        activeProfile = { ...activeProfile, displayName: "Edited with uploads disabled" };
        return { profile: activeProfile };
      },
      "users.listModelAccounts": () => ({ profileId: activeProfile.id, accounts: [], links: [] }),
    });

    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
      id: activeProfile.id,
      name: "Ada",
    });

    const configCapability = createApplicationConfigCapability({ resourceBasePath: "" });
    const pageElement = mountProfilePage({ ...harness.context, config: configCapability });

    await waitForSolid(() =>
      expect(pageElement.querySelector<HTMLInputElement>('input[type="file"]')?.disabled).toBe(false),
    );

    const processedDeferred = createDeferred<Awaited<ReturnType<typeof avatarProcessing.processProfileAvatar>>>();
    const processAvatarSpy = vi
      .spyOn(avatarProcessing, "processProfileAvatar")
      .mockReturnValue(processedDeferred.promise);

    selectProfileAvatarFile(pageElement);
    expect(processAvatarSpy).toHaveBeenCalledOnce();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ uploadsEnabled: false }))),
    );

    await configCapability.refresh();
    await waitForSolid(() => expect(pageElement.querySelector('input[type="file"]')).toBeNull());

    processedDeferred.resolve({ mime: "image/png", avatarBase64: "aA==" });
    await waitForSolid(() =>
      expect(pageElement.querySelector(".identity-error")?.textContent).toContain(uploadsDisabledMessage()),
    );

    expect(filterRpcCalls(requestMock, "users.setAvatar")).toHaveLength(0);
    expect(getProfileNameInput(pageElement)?.disabled).toBe(false);
    expect(pageElement.querySelector("zavorth-viewer-avatar")).not.toBeNull();
    expect(pageElement.querySelector(".identity-avatar-control .btn")).toBeNull();

    getProfileNameInput(pageElement)!.value = "Edited with uploads disabled";
    getProfileNameInput(pageElement)!.dispatchEvent(new Event("input", { bubbles: true }));
    flush();

    pageElement
      .querySelector<HTMLFormElement>(".identity-name-control")!
      .dispatchEvent(new SubmitEvent("submit", { cancelable: true }));

    await waitForSolid(() =>
      expect(requestMock).toHaveBeenCalledWith("users.setDisplayName", {
        profileId: activeProfile.id,
        displayName: "Edited with uploads disabled",
      }),
    );
  });

  it("replaces a retired profile read when the same ID gains profile qualification", async () => {
    const harness = createConnectedContext(
      vi.fn(async () => ({})) as GatewayBrowserClient["request"],
      { id: modelAccountProfile.id },
    );
    harness.emitHello(gatewayHelloForMethods([], ["operator.read"]));

    const retiredDeferred = createDeferred<null>();
    const loadProfileSpy = vi.fn(harness.context.gateway.loadSelfProfile);
    loadProfileSpy.mockReturnValueOnce(retiredDeferred.promise).mockResolvedValue(modelAccountProfile);
    harness.context.gateway.loadSelfProfile = loadProfileSpy;

    const pageElement = mountProfilePage(harness.context);
    flush();

    harness.context.gateway.updateSelfUser?.({
      identity: { type: "profile", id: modelAccountProfile.id },
    });

    retiredDeferred.resolve(null);
    await retiredDeferred.promise;
    flush();

    expect(loadProfileSpy).toHaveBeenCalledTimes(2);
    expect(getProfileNameInput(pageElement)?.value).toBe(modelAccountProfile.displayName);
  });

  it.each([
    { scopes: ["operator.read"], summary: "You can view settings and activity." },
    { scopes: ["operator.write"], summary: "You have permission to send messages and make changes." },
    {
      scopes: ["operator.sessions.read"],
      summary: "You have permission to view your own sessions.",
    },
    { scopes: ["operator.admin"], summary: "You have admin access." },
    {
      scopes: ["operator.approvals"],
      summary: "Your access is limited.",
    },
    {
      scopes: ["operator.read", "operator.sessions.write"],
      summary: "You have permission to work in your own sessions.",
    },
  ])("explains $scopes with diagnostics collapsed", async ({ scopes, summary }) => {
    const requestMock = vi.fn(async () => ({}));
    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"]);
    harness.emitHello(gatewayHelloForMethods([], scopes));

    const pageElement = mountProfilePage(harness.context);
    flush();

    const accessSection = pageElement.querySelector("#settings-profile-access");
    expect(accessSection?.querySelector(".settings-row__title")?.textContent).toBe(summary);

    const detailsElement = accessSection?.querySelector("details");
    expect(detailsElement?.open).toBe(false);
    expect(detailsElement?.querySelector("summary")?.textContent).toBe("Show details");
    expect(detailsElement?.querySelector(".settings-row__value")?.textContent).toBe(scopes.join(", "));
    expect(accessSection?.textContent).toContain("Sessions, browsers, and tools may have additional restrictions.");
    expect(accessSection?.textContent).toContain("Ask your admin to review your access.");
    expect(requestMock).not.toHaveBeenCalled();
  });

  it("distinguishes unreported permissions from an explicit empty grant", async () => {
    const harness = createConnectedContext(vi.fn(async () => ({})) as GatewayBrowserClient["request"]);
    const pageElement = mountProfilePage(harness.context);
    flush();

    expect(pageElement.querySelector("#settings-profile-access")?.textContent).toContain(
      "Couldn’t confirm your access. Reconnect to try again.",
    );

    harness.emitHello(gatewayHelloForMethods([], []));
    flush();

    expect(pageElement.querySelector("#settings-profile-access")?.textContent).toContain(
      "This connection has no permissions.",
    );
    expect(pageElement.querySelector("#settings-profile-access")?.textContent).not.toContain(
      "could not be confirmed",
    );
  });

  it("reconnects through the connection owner while retaining the last access summary and editor", async () => {
    const targetScope = "operator.admin";
    const harness = createConnectedContext(vi.fn(async () => ({})) as GatewayBrowserClient["request"]);
    harness.emitHello(gatewayHelloForMethods([], [targetScope]));

    vi.mocked(harness.context.gateway.connect).mockImplementation(() => harness.emitConnected(false));
    const pageElement = mountProfilePage(harness.context);
    flush();

    expect(pageElement.querySelector(".settings-row__value")?.textContent).toBe(targetScope);

    const reconnectButton = pageElement.querySelector<HTMLButtonElement>("#settings-profile-access button");
    const personalEditorElement = pageElement.querySelector("zavorth-personal-instructions");
    expect(personalEditorElement).not.toBeNull();
    expect(reconnectButton?.textContent?.trim()).toBe("Reconnect");

    reconnectButton?.click();
    expect(harness.context.gateway.connect).toHaveBeenCalledExactlyOnceWith();
    flush();

    expect(pageElement.querySelector("#settings-profile-access .settings-row__value")?.textContent).toBe(targetScope);
    expect(pageElement.textContent).toContain("You have admin access.");
    expect(pageElement.querySelector("zavorth-personal-instructions")).toBe(personalEditorElement);

    harness.emitHello(gatewayHelloForMethods([], ["operator.read"]));
    harness.emitConnected(true);
    flush();
    expect(pageElement.querySelector(".settings-row__value")?.textContent).toBe("operator.read");

    harness.emitHello(gatewayHelloForMethods([], ["operator.sessions.read"]));
    flush();
    expect(pageElement.querySelector(".settings-row__value")?.textContent).toBe("operator.sessions.read");
  });
});
