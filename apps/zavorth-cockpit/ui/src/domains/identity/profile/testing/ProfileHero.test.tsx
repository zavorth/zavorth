/* @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from "vitest";
import type { GatewayBrowserClient } from "../../../../api/gateway.ts";
import { t } from "../../../../i18n/index.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { flush, waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import { ProfileHero } from "../ui/ProfileHeroComponent.tsx";
import { createConnectedContext, mountProfilePage } from "./ProfilePageTestSupport.tsx";

let unmountHeroCallback: (() => void) | undefined;
function mountHeroInContainer(props: Parameters<typeof ProfileHero>[0], targetDomContainer: HTMLElement) {
  unmountHeroCallback?.();
  unmountHeroCallback = mountSolid(() => <ProfileHero {...props} />, { container: targetDomContainer }).unmount;
  flush();
}

const testDomContainer = document.createElement("div");

describe("Sovereign Profile Hero Component", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("keeps the connected person's hero independent of the default agent and live name updates", async () => {
    const baseHeroProps = {
      row: { id: "clipper", name: "Clipper" },
      identity: null,
      user: { id: "person-1", name: "Ada", email: "ada@example.test" },
    };

    mountHeroInContainer(baseHeroProps, testDomContainer);
    expect(testDomContainer.querySelector(".profile-hero__name")?.textContent).toBe("Ada");
    expect(testDomContainer.querySelector(".profile-hero__handle")?.textContent).toContain("ada@example.test");
    expect(testDomContainer.textContent).not.toContain("Clipper");

    mountHeroInContainer({ ...baseHeroProps, user: { ...baseHeroProps.user, name: "Ada Lovelace" } }, testDomContainer);
    expect(testDomContainer.querySelector(".profile-hero__name")?.textContent).toBe("Ada Lovelace");

    mountHeroInContainer({ ...baseHeroProps, user: null }, testDomContainer);
    expect(testDomContainer.querySelector(".profile-hero__name")?.textContent).toBe("Clipper");
    expect(testDomContainer.querySelector(".profile-hero__handle")?.textContent).toContain("@clipper");
    await waitForSolid(() =>
      expect(
        testDomContainer.querySelector(".profile-hero__avatar .identity-avatar__agent-face"),
      ).not.toBeNull(),
    );

    mountHeroInContainer({ ...baseHeroProps, user: { id: "gateway-owner" } }, testDomContainer);
    expect(testDomContainer.querySelector(".profile-hero__name")?.textContent).toBe(t("nav.owner"));
  });

  it("honors a live name clear while the profile editor still holds the fetched name", async () => {
    const mockProfileData = {
      id: "person-1",
      displayName: "Ada",
      avatarMime: null,
      mergedInto: null,
      createdAt: 1,
      updatedAt: 2,
      emails: ["ada@example.test"],
      githubIdentity: null,
      hasAvatar: false,
    };

    const requestMock = vi.fn(async (rpcMethod: string) => {
      if (rpcMethod === "users.self") {
        return { profile: mockProfileData };
      }
      if (rpcMethod === "users.listModelAccounts") {
        return { profileId: mockProfileData.id, accounts: [], links: [] };
      }
      throw new Error(`unexpected method: ${rpcMethod}`);
    });

    const contextHarness = createConnectedContext(requestMock as GatewayBrowserClient["request"], {
      id: mockProfileData.id,
      name: "Ada",
      email: "ada@example.test",
    });

    const renderedPage = mountProfilePage(contextHarness.context);
    await waitForSolid(() =>
      expect(renderedPage.querySelector<HTMLInputElement>(".identity-name-control input")?.value).toBe("Ada"),
    );

    contextHarness.context.gateway.updateSelfUser?.({ name: undefined });
    await waitForSolid(() =>
      expect(renderedPage.querySelector(".profile-hero__name")?.textContent).toBe("ada@example.test"),
    );
  });
});
