/* @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { GIT_COAUTHOR_PREFERENCE_KEY } from "../../../../../../packages/gateway-protocol/src/index.ts";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import "../../../../app/user-prefs-request.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import {
  createConnectedContext,
  modelAccountProfile,
  mountProfilePage,
} from "./ProfilePageTestSupport.tsx";
import { disconnectedGitHub, mockRpc } from "./ProfileRpcTestSupport.ts";

describe("Sovereign Profile Page Readiness", () => {
  it("reveals identity and following settings before preferences finish, then enables controls", async () => {
    const identityDeferred = createDeferred<{ profile: typeof modelAccountProfile }>();
    const preferencesDeferred = createDeferred<{
      status: "ok";
      entries: Record<string, boolean>;
    }>();

    const requestMock = mockRpc({
      "users.self": () => identityDeferred.promise,
      "users.prefs.get": () => preferencesDeferred.promise,
      "users.listModelAccounts": () => ({
        profileId: modelAccountProfile.id,
        accounts: [],
        links: [],
      }),
      "users.github.status": () => disconnectedGitHub,
    });

    const harness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
      id: modelAccountProfile.id,
      name: "Ada",
    });

    harness.emitHello(gatewayHelloForMethods([], ["operator.write"]));
    harness.emitSnapshot({ selfUser: undefined });

    const pageElement = mountProfilePage(harness.context);
    const getDisplayNameInput = () => pageElement.querySelector<HTMLInputElement>(".identity-name-control input");
    const personalInstructionsElement = pageElement.querySelector("zavorth-personal-instructions");

    try {
      await waitForSolid(() => {
        expect(requestMock).not.toHaveBeenCalledWith("users.self", {});
        expect(pageElement.querySelector(".profile-hero")).toBeNull();
        expect(pageElement.querySelector("#settings-profile-access")).not.toBeNull();
        expect(pageElement.querySelector(".settings-loading-skeleton")).not.toBeNull();
        expect(personalInstructionsElement).not.toBeNull();
        expect(pageElement.querySelector("zavorth-model-accounts")).toBeNull();
        expect(pageElement.querySelector("button.settings-row--nav")).toBeNull();
      });

      harness.emitSnapshot({ selfUser: { id: modelAccountProfile.id, name: "Ada" } });
      await waitForSolid(() => {
        expect(requestMock).toHaveBeenCalledWith("users.self", {});
        expect(pageElement.querySelector(".profile-hero__name")?.textContent).toBe("Ada");
        expect(pageElement.querySelector("zavorth-model-accounts")).toBeNull();
        expect(pageElement.querySelector("button.settings-row--nav")).toBeNull();
      });

      identityDeferred.resolve({ profile: modelAccountProfile });
      await waitForSolid(() => {
        expect(requestMock).toHaveBeenCalledWith("users.prefs.get", {
          keys: [GIT_COAUTHOR_PREFERENCE_KEY, "github.prAttribution.enabled"],
        });
        expect(pageElement.textContent).toContain("ada@example.test");
        expect(pageElement.querySelector("zavorth-model-accounts")).not.toBeNull();
        expect(pageElement.querySelector("button.settings-row--nav")?.textContent).toContain(
          "Usage statistics",
        );
        expect(getDisplayNameInput()).toMatchObject({ value: "Ada", disabled: true });
        expect(
          [
            ...pageElement.querySelectorAll<HTMLInputElement>(
              '#settings-profile-attribution [role="switch"]',
            ),
          ].map((toggle) => toggle.disabled),
        ).toEqual([true, true]);
      });

      preferencesDeferred.resolve({
        status: "ok",
        entries: { [GIT_COAUTHOR_PREFERENCE_KEY]: false, "github.prAttribution.enabled": true },
      });

      await waitForSolid(() => {
        expect(getDisplayNameInput()).toMatchObject({ value: "Ada", disabled: false });
        expect(
          [
            ...pageElement.querySelectorAll<HTMLInputElement>(
              '#settings-profile-attribution [role="switch"]',
            ),
          ].map((toggle) => ({ checked: toggle.checked, disabled: toggle.disabled })),
        ).toEqual([
          { checked: false, disabled: false },
          { checked: true, disabled: false },
        ]);
      });

      harness.emitSnapshot({ phase: "stopped", client: null, selfUser: undefined });
      await waitForSolid(() => {
        expect(pageElement.querySelector(".identity-name-control")).toBeNull();
        expect(pageElement.querySelector("zavorth-personal-instructions")).toBe(personalInstructionsElement);
      });
    } finally {
      pageElement.unmount();
    }
  });
});
