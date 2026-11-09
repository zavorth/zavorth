/* @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { flush, waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import {
  createConnectedContext,
  modelAccountProfile,
  mountProfilePage,
} from "./ProfilePageTestSupport.tsx";
import { disconnectedGitHub, mockRpc } from "./ProfileRpcTestSupport.ts";

describe("Sovereign Profile Page Reconnect", () => {
  it("admits the canonical model-account profile, then Refresh updates its label and reloads accounts", async () => {
    const initialDeferred = createDeferred<{ profile: typeof modelAccountProfile }>();
    let activeProfile = modelAccountProfile;

    const requestMock = mockRpc({
      "users.self": () =>
        requestMock.mock.calls.filter(([name]) => name === "users.self").length === 1
          ? initialDeferred.promise
          : { profile: activeProfile },
      "users.listModelAccounts": () => ({
        profileId: activeProfile.id,
        accounts: [
          {
            authProfileId: "openai:personal",
            provider: "openai",
            label: "Personal account",
            authType: "oauth",
            selected: false,
          },
        ],
        links: [],
      }),
      "users.authConnect.catalog": () => ({ providers: [] }),
      "users.prefs.get": () => ({ status: "ok", entries: {} }),
    });

    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
      id: "merged-profile-alias",
      name: "Presence label",
    });

    harness.emitHello(gatewayHelloForMethods([], ["operator.write"]));
    const pageElement = mountProfilePage(harness.context);

    await waitForSolid(() =>
      expect(requestMock.mock.calls.filter(([m]) => m === "users.self")).toHaveLength(1),
    );
    expect(requestMock.mock.calls.some(([m]) => m === "users.listModelAccounts")).toBe(false);

    initialDeferred.resolve({ profile: activeProfile });
    await waitForSolid(() =>
      expect(pageElement.querySelector(".profile-auth-account-picker")).not.toBeNull(),
    );

    const accountsElement = pageElement.querySelector("zavorth-model-accounts");
    expect(requestMock).toHaveBeenCalledWith("users.listModelAccounts", { profileId: activeProfile.id });

    const accountPickerElement = accountsElement?.querySelector(".profile-auth-account-picker");
    accountsElement?.querySelector<HTMLButtonElement>(".profile-auth-add-account")?.click();
    await waitForSolid(() => expect(accountsElement?.textContent).toContain("Ada"));

    activeProfile = { ...activeProfile, displayName: "Augusta Ada" };
    const refreshButton = pageElement.querySelector<HTMLButtonElement>(".profile-refresh")!;
    await waitForSolid(() => expect(refreshButton.disabled).toBe(false));

    refreshButton.click();
    await waitForSolid(() => expect(accountsElement?.textContent).toContain("Augusta Ada"));
    await waitForSolid(() =>
      expect(
        requestMock.mock.calls.filter(([m]) => m === "users.listModelAccounts"),
      ).toHaveLength(2),
    );
    await waitForSolid(() =>
      expect(accountsElement?.querySelector(".profile-auth-account-picker")).toBe(accountPickerElement),
    );
  });

  it("retains the name draft and loaded profile through a same-client blip, but retires them for another identity", async () => {
    let activeProfile = modelAccountProfile;
    const requestMock = mockRpc({
      "users.self": () => ({ profile: activeProfile }),
      "users.listModelAccounts": () => ({ profileId: activeProfile.id, accounts: [], links: [] }),
      "users.prefs.get": () => ({ status: "ok", entries: {} }),
    });

    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
      id: modelAccountProfile.id,
      name: "Ada",
    });

    harness.emitHello(gatewayHelloForMethods([], ["operator.write"]));
    const pageElement = mountProfilePage(harness.context);
    const getDisplayNameInput = () => pageElement.querySelector<HTMLInputElement>(".identity-name-control input");
    const getSaveButton = () => pageElement.querySelector<HTMLButtonElement>(".identity-name-control button");

    await waitForSolid(() => expect(getDisplayNameInput()).toMatchObject({ value: "Ada", disabled: false }));

    getDisplayNameInput()!.value = "Ada draft";
    getDisplayNameInput()!.dispatchEvent(new Event("input", { bubbles: true }));
    flush();

    harness.emitConnected(false);
    flush();

    expect(getDisplayNameInput()?.value).toBe("Ada draft");
    expect(pageElement.textContent).toContain("ada@example.test");
    expect(getSaveButton()?.disabled).toBe(true);

    const readsCount = requestMock.mock.calls.filter(([m]) => m === "users.self").length;
    harness.emitSnapshot({ phase: "connected", selfUser: undefined });
    flush();

    expect(getDisplayNameInput()?.value).toBe("Ada draft");
    expect(getSaveButton()?.disabled).toBe(true);
    expect(requestMock.mock.calls.filter(([m]) => m === "users.self")).toHaveLength(readsCount);

    harness.emitSnapshot({ selfUser: { id: modelAccountProfile.id, name: "Ada" } });
    await waitForSolid(() => {
      expect(getDisplayNameInput()?.value).toBe("Ada draft");
      expect(getSaveButton()?.disabled).toBe(false);
    });

    activeProfile = { ...modelAccountProfile, id: "profile-2", displayName: "Grace" };
    harness.emitSnapshot({ selfUser: { id: "profile-2", name: "Grace" } });
    await waitForSolid(() => expect(getDisplayNameInput()?.value).toBe("Grace"));
  });

  it.each(["operator.read", "operator.sessions.read", "operator.sessions.write"])(
    "retires loaded profile details and a pending refresh when %s access is revoked",
    async (permissionScope) => {
      const pendingDeferred = createDeferred<{ profile: typeof modelAccountProfile }>();
      let readsCount = 0;

      const requestMock = mockRpc({
        "users.self": () => {
          readsCount += 1;
          return readsCount === 2 ? pendingDeferred.promise : { profile: modelAccountProfile };
        },
        "users.prefs.get": () => ({ status: "ok", entries: {} }),
        "users.github.status": () => disconnectedGitHub,
      });

      const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
        id: modelAccountProfile.id,
        name: "Ada",
      });

      harness.emitHello(gatewayHelloForMethods([], [permissionScope]));
      const loadProfileSpy = vi.spyOn(harness.context.gateway, "loadSelfProfile");
      const pageElement = mountProfilePage(harness.context);

      await waitForSolid(() => expect(pageElement.textContent).toContain("ada@example.test"));
      expect(pageElement.querySelector<HTMLInputElement>(".identity-name-control input")).toMatchObject({
        value: "Ada",
        disabled: false,
      });
      expect(pageElement.querySelector<HTMLButtonElement>(".identity-name-control button")?.disabled).toBe(true);
      expect(pageElement.querySelector('input[type="file"]')).not.toBeNull();

      await waitForSolid(() =>
        expect(pageElement.querySelector<HTMLButtonElement>(".profile-refresh")?.disabled).toBe(false),
      );

      pageElement.querySelector<HTMLButtonElement>(".profile-refresh")!.click();
      await waitForSolid(() => expect(readsCount).toBe(2));

      harness.emitHello(gatewayHelloForMethods([], []));
      flush();

      expect(pageElement.textContent).not.toContain("ada@example.test");
      expect(pageElement.querySelector(".identity-name-control")).toBeNull();

      pendingDeferred.resolve({ profile: modelAccountProfile });
      await loadProfileSpy.mock.results[1]!.value;
      flush();

      expect(pageElement.textContent).not.toContain("ada@example.test");
      expect(pageElement.querySelector(".identity-name-control")).toBeNull();
      expect(readsCount).toBe(2);

      harness.emitHello(gatewayHelloForMethods([], [permissionScope]));
      await waitForSolid(() => expect(pageElement.textContent).toContain("ada@example.test"));
      expect(readsCount).toBe(3);
      expect(requestMock.mock.calls.some(([m]) => m === "users.list")).toBe(false);
      expect(
        requestMock.mock.calls.some(([m]) =>
          ["users.setDisplayName", "users.setAvatar", "users.prefs.set"].includes(m),
        ),
      ).toBe(false);
    },
  );

  it("retires a pending identity read and Gateway subscription when unmounted", async () => {
    const pendingDeferred = createDeferred<{ profile: typeof modelAccountProfile }>();
    const requestMock = mockRpc({ "users.self": () => pendingDeferred.promise });

    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
      id: modelAccountProfile.id,
      name: "Ada",
    });

    harness.emitHello(gatewayHelloForMethods([], ["operator.write"]));
    const loadProfileSpy = vi.spyOn(harness.context.gateway, "loadSelfProfile");
    const pageElement = mountProfilePage(harness.context);

    await waitForSolid(() => expect(loadProfileSpy).toHaveBeenCalledTimes(1));

    pageElement.unmount();
    pendingDeferred.resolve({ profile: modelAccountProfile });
    await loadProfileSpy.mock.results[0]!.value;
    flush();

    harness.emitSnapshot({ selfUser: { id: "replacement", name: "Grace" } });
    flush();

    expect(loadProfileSpy).toHaveBeenCalledTimes(1);
    expect(requestMock.mock.calls.some(([m]) => m === "users.prefs.get")).toBe(false);
  });
});
