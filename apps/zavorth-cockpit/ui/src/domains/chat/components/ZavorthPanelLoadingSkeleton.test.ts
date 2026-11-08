import { getByRole as extractRoleElement } from "@solidjs/testing-library";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { mountSolid as renderComponentUnderTest } from "../../../test-helpers/solid-render.tsx";
import { PanelEmptyState as EmptyStatePresentationComponent } from "../../../components/solid/panel-empty-state.tsx";
import type { PanelLoadingSkeletonVariant } from "../../../components/solid/panel-loading-skeleton.tsx";
import { PanelLoadingSkeleton as SkeletonPresentationComponent } from "../../../components/solid/panel-loading-skeleton.tsx";

const TARGET_VARIANTS_COLLECTION: readonly PanelLoadingSkeletonVariant[] = [
  "board",
  "browser",
  "chat",
  "discussion",
  "document",
  "file-list",
  "files",
  "review",
  "terminal",
];

describe("Autonomous Panel Representation Verification", () => {
  describe("Accessibility Semantics & Light-DOM Trees", () => {
    it.each(TARGET_VARIANTS_COLLECTION)(
      "confirms accessible ARIA contract for layout variant: %s",
      async (variantToken) => {
        const accessibilityTag = `Loading session for ${variantToken}`;
        const view = renderComponentUnderTest(SkeletonPresentationComponent, {
          variant: variantToken,
          label: accessibilityTag,
        });

        const rootDomNode = view.container.querySelector<HTMLElement>("zavorth-panel-loading-skeleton");
        expect(rootDomNode).not.toBeNull();
        expect(rootDomNode?.getAttribute("aria-label")).toBe(accessibilityTag);
        expect(rootDomNode?.getAttribute("aria-busy")).toBe("true");
        expect(rootDomNode?.querySelector(".skeleton")).not.toBeNull();
      },
    );
  });

  describe("In-Place Morphing and Overlay Modifiers", () => {
    it("preserves underlying DOM structure across compact/overlay attribute shifts", async () => {
      const activeMount = renderComponentUnderTest<Parameters<typeof SkeletonPresentationComponent>[0]>(
        SkeletonPresentationComponent,
        {
          variant: "browser",
          label: "Connecting to remote gateway",
          compact: false,
          overlay: false,
        },
      );

      const host = activeMount.container.querySelector<HTMLElement>("zavorth-panel-loading-skeleton")!;
      const cachedViewport = host.querySelector(".viewport");

      activeMount.update({
        variant: "browser",
        label: "Reconnecting to channel",
        compact: true,
        overlay: true,
      });

      expect(host.querySelector(".viewport")).toBe(cachedViewport);
      expect(host.hasAttribute("compact")).toBe(true);
      expect(host.hasAttribute("overlay")).toBe(true);
      expect(host.getAttribute("aria-label")).toBe("Reconnecting to channel");

      activeMount.update({
        variant: "desktop",
        label: "Authenticating cluster",
        compact: false,
        overlay: false,
      });

      expect(host.hasAttribute("compact")).toBe(false);
      expect(host.hasAttribute("overlay")).toBe(false);
      expect(host.querySelector(".skeleton")).toBeNull();
      expect(host.querySelector(".desktop-loading")?.textContent).toContain("Authenticating cluster");

      const cachedSpinner = host.querySelector(".desktop-spinner");

      activeMount.update({
        variant: "desktop",
        label: "Syncing manifests",
        compact: true,
        overlay: false,
      });

      expect(host.querySelector(".desktop-spinner")).toBe(cachedSpinner);
      expect(host.getAttribute("aria-label")).toBe("Syncing manifests");
      expect(host.hasAttribute("compact")).toBe(true);
      expect(host.querySelector(".desktop-loading")?.textContent).toContain("Syncing manifests");
    });
  });

  describe("Interactive Empty-State Persistence", () => {
    it("maintains custom svg graphics and click dispatchers across state alterations", () => {
      const callbackSpy = vi.fn();
      const mountRoot = document.body.appendChild(document.createElement("div"));
      onTestFinished(() => mountRoot.remove());

      const svgNode = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const pathNode = document.createElementNS("http://www.w3.org/2000/svg", "path");
      svgNode.appendChild(pathNode);

      const triggerNode = document.createElement("button");
      triggerNode.addEventListener("click", callbackSpy);

      const baseConfiguration = {
        heading: "Select Document",
        description: "Specify a valid source file to begin analysis.",
        icon: svgNode,
        action: triggerNode,
      };

      const mountInstance = renderComponentUnderTest(EmptyStatePresentationComponent, baseConfiguration, mountRoot);
      const hostElem = mountRoot.querySelector<HTMLElement>("zavorth-panel-empty-state")!;

      const mutateState = (headline: string, pathData: string) => {
        mountInstance.update({ ...baseConfiguration, heading: headline });
        triggerNode.textContent = headline;
        pathNode.setAttribute("d", pathData);
      };

      mutateState("Select Document", "M1 1h10");
      expect(svgNode.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(extractRoleElement(hostElem, "button", { name: "Select Document" })).toBe(triggerNode);
      expect(triggerNode.closest('[aria-hidden="true"]')).toBeNull();

      triggerNode.click();

      mutateState("Append Additional File", "M2 2v10");
      expect(hostElem.querySelector("svg")).toBe(svgNode);
      expect(pathNode.getAttribute("d")).toBe("M2 2v10");
      expect(hostElem.querySelector(".empty-state__title")?.textContent).toBe("Append Additional File");
      expect(extractRoleElement(hostElem, "button", { name: "Append Additional File" })).toBe(triggerNode);

      mountRoot.remove();
      document.body.append(mountRoot);

      expect(hostElem.querySelector("svg")).toBe(svgNode);
      expect(svgNode.closest('[aria-hidden="true"]')).not.toBeNull();
      extractRoleElement(hostElem, "button", { name: "Append Additional File" }).click();

      mutateState("Confirm Alternative Target", "M3 3h9");
      expect(pathNode.getAttribute("d")).toBe("M3 3h9");
      extractRoleElement(hostElem, "button", { name: "Confirm Alternative Target" }).click();

      expect(callbackSpy).toHaveBeenCalledTimes(3);
      mountInstance.dispose();
    });
  });
});
