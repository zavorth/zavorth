/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GIT_COAUTHOR_PREFERENCE_KEY,
  type UserProfile,
} from "../../../../../../packages/gateway-protocol/src/index.ts";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import "../../../../app/user-prefs-request.ts";
import { i18n } from "../../../../i18n/index.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import {
  createConnectedContext,
  modelAccountProfile,
  mountProfilePage,
} from "./ProfilePageTestSupport.tsx";
import { mockRpc } from "./ProfileRpcTestSupport.ts";

function mountPreferences(requestClient: GatewayBrowserClient["request"], profileIdentifier: string) {
  const contextHarness = createConnectedContext(requestClient, { id: profileIdentifier });
  return { ...contextHarness, page: mountProfilePage(contextHarness.context) };
}

function profileRpc(retrieveProfile: () => UserProfile, rpcHandlers: Parameters<typeof mockRpc>[0]) {
  return mockRpc({
    "users.self": () => ({ profile: retrieveProfile() }),
    "users.listModelAccounts": () => ({ profileId: retrieveProfile().id, accounts: [], links: [] }),
    ...rpcHandlers,
  });
}

const prAttributionLabel = "Add Zavorth attribution to pull requests";

function findAttributionToggle(domScope: ParentNode) {
  return [...domScope.querySelectorAll<HTMLInputElement>('input[role="switch"]')].find((inputEl) => {
    const labelEl = domScope.querySelector("#" + inputEl.getAttribute("aria-labelledby"));
    return labelEl?.textContent === prAttributionLabel;
  });
}

describe("Sovereign Profile Page Preferences", () => {
  beforeEach(async () => {
    await i18n.setLocale("en");
  });

  afterEach(async () => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await i18n.setLocale("en");
  });

  it.each([
    { primary: true, stored: false, enabled: false, updated: true },
    { primary: true, stored: "not-a-boolean", enabled: false, updated: undefined },
    { primary: true, stored: undefined, enabled: true, updated: false },
    { primary: false, stored: false, enabled: false, updated: true },
    { primary: false, stored: undefined, enabled: true, updated: false },
  ])(
    "loads co-author consent $stored and saves changes without reloading (display primary=$primary)",
    async ({ primary, stored, enabled, updated }) => {
      const activeProfile: UserProfile = {
        ...modelAccountProfile,
        emails: primary ? [] : ["github:ghe.example.test:101", "github:code.example.test:101"],
        githubIdentity: primary
          ? {
              login: "octocat",
              profileUrl: "https://github.com/octocat",
              avatarUrl: "https://avatars.githubusercontent.com/u/583231?v=4",
            }
          : null,
      };

      const requestMock = profileRpc(() => activeProfile, {
        "users.prefs.get": (callParams) => {
          expect(callParams).toEqual({
            keys: [GIT_COAUTHOR_PREFERENCE_KEY, "github.prAttribution.enabled"],
          });
          return {
            status: "ok",
            entries: stored === undefined ? {} : { [GIT_COAUTHOR_PREFERENCE_KEY]: stored },
          };
        },
        "users.prefs.set": (callParams) => {
          expect(callParams).toEqual({ entries: { [GIT_COAUTHOR_PREFERENCE_KEY]: updated } });
          return { status: "ok" };
        },
      });

      const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
        id: activeProfile.id,
        name: activeProfile.displayName ?? undefined,
      });

      const pageElement = mountProfilePage(harness.context);
      await waitForSolid(() =>
        expect(pageElement.querySelector("input.settings-toggle__input")).not.toBeNull(),
      );

      expect(Boolean(pageElement.querySelector(".identity-github-login"))).toBe(primary);
      const toggleElement = pageElement.querySelector<HTMLInputElement>("input.settings-toggle__input");
      await waitForSolid(() => {
        expect(toggleElement).toMatchObject({ disabled: false, checked: enabled });
      });

      expect(requestMock.mock.calls.map(([m]) => m).toSorted()).toEqual(
        [
          "users.self",
          "users.listModelAccounts",
          "users.prefs.get",
          "users.channelIdentity",
          "users.channelIdentity",
        ].toSorted(),
      );

      expect(pageElement.querySelector(".identity-github-form")).toBeNull();
      if (updated === undefined) {
        return;
      }

      toggleElement!.checked = updated;
      toggleElement?.dispatchEvent(new Event("change", { bubbles: true }));

      await waitForSolid(() =>
        expect(requestMock.mock.calls.filter(([m]) => m === "users.prefs.set")).toHaveLength(1),
      );
      await waitForSolid(() => expect(toggleElement?.checked).toBe(updated));

      expect(requestMock.mock.calls.map(([m]) => m).toSorted()).toEqual(
        [
          "users.self",
          "users.listModelAccounts",
          "users.prefs.get",
          "users.prefs.set",
          "users.channelIdentity",
          "users.channelIdentity",
        ].toSorted(),
      );
    },
  );

  it.each([
    { stored: undefined, enabled: false, owner: false },
    { stored: false, enabled: false, owner: false },
    { stored: "true", enabled: false, owner: false },
    { stored: true, enabled: true, owner: false },
    { stored: undefined, enabled: false, owner: true },
    { stored: true, enabled: true, owner: true },
  ])(
    "loads personal PR attribution $stored and persists only its own preference (shared owner=$owner)",
    async ({ stored, enabled, owner }) => {
      const activeProfile = {
        ...modelAccountProfile,
        id: owner ? "gateway-owner" : modelAccountProfile.id,
        emails: owner ? [] : modelAccountProfile.emails,
      };

      const requestMock = profileRpc(() => activeProfile, {
        "users.prefs.get": () => ({
          status: "ok",
          entries: { "github.prAttribution.enabled": stored },
        }),
        "users.prefs.set": (callParams) => {
          expect(callParams).toEqual({ entries: { "github.prAttribution.enabled": !enabled } });
          return { status: "ok" };
        },
      });

      const { page: pageElement } = mountPreferences(requestMock as GatewayBrowserClient["request"], activeProfile.id);
      await waitForSolid(() => {
        expect(findAttributionToggle(pageElement)).toMatchObject({ disabled: false, checked: enabled });
      });

      if (owner) {
        const identitySection = pageElement.querySelector("#settings-profile-identity")!;
        expect(identitySection.textContent).not.toContain("GitHub-backed sign-in through Cloudflare Access");

        identitySection.querySelector<HTMLButtonElement>(".settings-section__help-button")!.click();
        await waitForSolid(() =>
          expect(document.querySelector(".settings-section__help-panel")?.textContent).toContain(
            "GitHub-backed sign-in through Cloudflare Access or Tailscale Serve provides this identity.",
          ),
        );

        const attributionSection = pageElement.querySelector("#settings-profile-attribution")!;
        expect(attributionSection.textContent).toContain(
          "Requires GitHub-backed sign-in through Cloudflare Access or Tailscale Serve.",
        );
        expect(identitySection.textContent).not.toContain("Linked emails");
        expect(identitySection.textContent).not.toContain("Refresh to retry");
        expect(
          attributionSection.querySelector<HTMLInputElement>("input.settings-toggle__input"),
        ).toMatchObject({ checked: false, disabled: true });
      }

      const displayNameInput = pageElement.querySelector<HTMLInputElement>(".identity-name-control input")!;
      displayNameInput.value = "Unsaved name";
      displayNameInput.dispatchEvent(new Event("input", { bubbles: true }));

      findAttributionToggle(pageElement)!.click();
      await waitForSolid(() => expect(findAttributionToggle(pageElement)?.checked).toBe(!enabled));

      expect(requestMock.mock.calls.filter(([m]) => m === "users.prefs.set")).toHaveLength(1);
      expect(requestMock.mock.calls.filter(([m]) => m === "users.self")).toHaveLength(1);
      expect(displayNameInput.value).toBe("Unsaved name");
      expect(pageElement.querySelector<HTMLInputElement>("input.settings-toggle__input")?.checked).toBe(!owner);
    },
  );

  it.each(["read", "write"])(
    "keeps personal PR attribution off and shows %s errors",
    async (failureKind) => {
      const activeProfile = modelAccountProfile;
      const throwUnavailable = () => {
        throw new Error("Preference service unavailable");
      };

      const requestMock = profileRpc(() => activeProfile, {
        "users.prefs.get": () => (failureKind === "read" ? throwUnavailable() : { status: "ok", entries: {} }),
        "users.prefs.set": throwUnavailable,
      });

      const { page: pageElement } = mountPreferences(requestMock as GatewayBrowserClient["request"], activeProfile.id);
      await waitForSolid(() => expect(findAttributionToggle(pageElement)?.disabled).toBe(false));

      if (failureKind === "write") {
        findAttributionToggle(pageElement)!.click();
      }

      await waitForSolid(() =>
        expect(pageElement.querySelector('[role="alert"]')?.textContent).toContain(
          "Preference service unavailable",
        ),
      );
      expect(findAttributionToggle(pageElement)?.checked).toBe(false);
    },
  );

  it("shows pending attribution, rolls back a rejected save, and reloads the accepted retry", async () => {
    const pendingDeferred = createDeferred<{ status: "ok" }>();
    let isAttributionEnabled = false;

    const requestMock = profileRpc(() => modelAccountProfile, {
      "users.prefs.get": () => ({
        status: "ok",
        entries: { "github.prAttribution.enabled": isAttributionEnabled, [GIT_COAUTHOR_PREFERENCE_KEY]: false },
      }),
      "users.prefs.set": (callParams) => {
        expect(callParams).toEqual({ entries: { "github.prAttribution.enabled": true } });
        if (requestMock.mock.calls.filter(([name]) => name === "users.prefs.set").length === 1) {
          return pendingDeferred.promise;
        }
        isAttributionEnabled = true;
        return { status: "ok" };
      },
    });

    const mountedInstance = mountPreferences(requestMock as GatewayBrowserClient["request"], modelAccountProfile.id);
    const { context: appContext } = mountedInstance;
    let { page: pageElement } = mountedInstance;

    await waitForSolid(() => expect(findAttributionToggle(pageElement)?.disabled).toBe(false));
    const toggleElement = findAttributionToggle(pageElement)!;
    toggleElement.click();

    await waitForSolid(() => {
      expect(findAttributionToggle(pageElement)).toBe(toggleElement);
      expect(toggleElement).toMatchObject({ checked: true, disabled: true });
    });

    toggleElement.click();
    expect(requestMock.mock.calls.filter(([m]) => m === "users.prefs.set")).toHaveLength(1);

    pendingDeferred.reject(new Error("Attribution could not be saved"));
    await waitForSolid(() => {
      expect(toggleElement).toMatchObject({ checked: false, disabled: false });
      expect(pageElement.querySelector('[role="alert"]')?.textContent).toContain("Attribution could not be saved");
    });

    toggleElement.click();
    await waitForSolid(() => {
      expect(toggleElement).toMatchObject({ checked: true, disabled: false });
      expect(pageElement.querySelector('[role="alert"]')).toBeNull();
    });

    expect(requestMock.mock.calls.filter(([m]) => m === "users.self")).toHaveLength(1);
    expect(pageElement.querySelector<HTMLInputElement>("input.settings-toggle__input")?.checked).toBe(false);

    pageElement.unmount();
    pageElement = mountProfilePage(appContext);

    await waitForSolid(() => {
      expect(findAttributionToggle(pageElement)).toMatchObject({ disabled: false, checked: true });
    });
    expect(requestMock.mock.calls.filter(([m]) => m === "users.prefs.get")).toHaveLength(2);
  });

  it("does not offer personal PR attribution without a durable profile", async () => {
    const requestMock = mockRpc({ "users.self": () => ({ profile: null }) });
    const { page: pageElement } = mountPreferences(requestMock as GatewayBrowserClient["request"], "unresolved-profile");

    await waitForSolid(() =>
      expect(pageElement.textContent).toContain("Couldn’t load your profile. Try again."),
    );
    expect(findAttributionToggle(pageElement)).toBeUndefined();
    expect(requestMock.mock.calls.some(([m]) => m.startsWith("users.prefs."))).toBe(false);
  });

  it("retires a pending attribution save when the requester changes", async () => {
    const saveDeferred = createDeferred<{ status: "ok" }>();
    let activeProfile = modelAccountProfile;

    const requestMock = profileRpc(() => activeProfile, {
      "users.prefs.get": () => ({ status: "ok", entries: {} }),
      "users.prefs.set": () => saveDeferred.promise,
    });

    const harness = mountPreferences(requestMock as GatewayBrowserClient["request"], activeProfile.id);
    const { page: pageElement } = harness;

    await waitForSolid(() => expect(findAttributionToggle(pageElement)?.disabled).toBe(false));
    findAttributionToggle(pageElement)!.click();
    await waitForSolid(() => expect(findAttributionToggle(pageElement)?.disabled).toBe(true));

    activeProfile = { ...modelAccountProfile, id: "profile-2", displayName: "Another person" };
    harness.emitSnapshot({ selfUser: { id: activeProfile.id } });

    await waitForSolid(() =>
      expect(pageElement.querySelector<HTMLInputElement>(".identity-name-control input")?.value).toBe("Another person"),
    );

    await waitForSolid(() => {
      expect(findAttributionToggle(pageElement)).toMatchObject({ disabled: false, checked: false });
    });

    saveDeferred.resolve({ status: "ok" });
    await waitForSolid(() => expect(findAttributionToggle(pageElement)?.disabled).toBe(false));
    expect(findAttributionToggle(pageElement)?.checked).toBe(false);
  });

  it("shows pending coauthor consent and restores the accepted value after failure", async () => {
    const savedDeferred = createDeferred();
    const requestMock = profileRpc(() => modelAccountProfile, {
      "users.prefs.get": () => ({ status: "ok", entries: { [GIT_COAUTHOR_PREFERENCE_KEY]: true } }),
      "users.prefs.set": () => savedDeferred.promise,
    });

    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
      id: modelAccountProfile.id,
      name: "Ada",
    });

    harness.emitHello(gatewayHelloForMethods([], ["operator.write"]));
    const pageElement = mountProfilePage(harness.context);
    const getToggle = () =>
      pageElement.querySelector<HTMLInputElement>('#settings-profile-attribution [role="switch"]');

    await waitForSolid(() => {
      expect(getToggle()?.checked).toBe(true);
      expect(getToggle()?.getAttribute("aria-disabled")).toBeNull();
      expect(getToggle()?.disabled).toBe(false);
    });

    getToggle()!.click();
    await waitForSolid(() => {
      expect(getToggle()?.checked).toBe(false);
      expect(getToggle()?.getAttribute("aria-disabled")).toBe("true");
      expect(getToggle()?.disabled).toBe(false);
    });

    getToggle()!.click();
    expect(requestMock.mock.calls.filter(([m]) => m === "users.prefs.set")).toHaveLength(1);

    savedDeferred.reject(new Error("Consent could not be saved"));
    await waitForSolid(() => {
      expect(getToggle()?.checked).toBe(true);
      expect(getToggle()?.getAttribute("aria-disabled")).toBeNull();
      expect(pageElement.textContent).toContain("Consent could not be saved");
    });
  });

  it.each(["identity", "navigation"])(
    "releases a pending identity action on %s change",
    async (changeEvent) => {
      const savedDeferred = createDeferred();
      let activeProfile = modelAccountProfile;

      const requestMock = profileRpc(() => activeProfile, {
        "users.prefs.get": () => ({ status: "ok", entries: { [GIT_COAUTHOR_PREFERENCE_KEY]: true } }),
        "users.prefs.set": () => savedDeferred.promise,
      });

      const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
        id: activeProfile.id,
        name: "Ada",
      });

      harness.emitHello(gatewayHelloForMethods([], ["operator.write"]));
      let pageElement = mountProfilePage(harness.context);
      const getToggle = () =>
        pageElement.querySelector<HTMLInputElement>('#settings-profile-attribution [role="switch"]');

      await waitForSolid(() => {
        expect(getToggle()?.checked).toBe(true);
        expect(getToggle()?.getAttribute("aria-disabled")).toBeNull();
        expect(getToggle()?.disabled).toBe(false);
      });

      getToggle()!.click();
      await waitForSolid(() =>
        expect(requestMock.mock.calls.filter(([m]) => m === "users.prefs.set")).toHaveLength(1),
      );

      if (changeEvent === "navigation") {
        harness.emitNavigation();
        pageElement.unmount();
      }

      activeProfile = { ...modelAccountProfile, id: "profile-2", displayName: "Grace" };
      harness.emitSnapshot({ selfUser: { id: activeProfile.id, name: "Grace" } });

      if (changeEvent === "navigation") {
        pageElement = mountProfilePage(harness.context);
      }

      await waitForSolid(() => {
        expect(pageElement.querySelector<HTMLInputElement>(".identity-name-control input")?.value).toBe("Grace");
        expect(getToggle()?.checked).toBe(true);
        expect(getToggle()?.getAttribute("aria-disabled")).toBeNull();
      });

      savedDeferred.reject(new Error("Retired consent failure"));
      await savedDeferred.promise.catch(() => undefined);

      await waitForSolid(() => {
        expect(getToggle()?.checked).toBe(true);
        expect(getToggle()?.getAttribute("aria-disabled")).toBeNull();
        expect(pageElement.textContent).not.toContain("Retired consent failure");
      });
    },
  );
});
