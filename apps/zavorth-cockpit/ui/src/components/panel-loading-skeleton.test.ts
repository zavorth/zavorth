import { getByRole } from "@solidjs/testing-library";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { mountSolid } from "../test-helpers/solid-render.tsx";
import { PanelEmptyState } from "./solid/panel-empty-state.tsx";
import type { PanelLoadingSkeletonVariant } from "./solid/panel-loading-skeleton.tsx";
import { PanelLoadingSkeleton } from "./solid/panel-loading-skeleton.tsx";

const RECOGNIZED_SKELETON_LAYOUTS: readonly PanelLoadingSkeletonVariant[] = [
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

class SovereignSkeletonTestScaffold {
  static extractHost(root: HTMLElement): HTMLElement {
    const hostNode = root.querySelector<HTMLElement>("zavorth-panel-loading-skeleton");
    if (!hostNode) {
      throw new Error("Unable to locate <zavorth-panel-loading-skeleton> in mounted container");
    }
    return hostNode;
  }

  static createSvgDescriptor(): { root: SVGSVGElement; glyph: SVGPathElement } {
    const root = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const glyph = document.createElementNS("http://www.w3.org/2000/svg", "path");
    root.appendChild(glyph);
    return { root, glyph };
  }

  static createActionButton(onTrigger: () => void): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.addEventListener("click", onTrigger);
    return btn;
  }
}

describe("Sovereign Panel Presentation Suite", () => {
  describe("Accessibility and Light-DOM Invariants", () => {
    it.each(RECOGNIZED_SKELETON_LAYOUTS)(
      "ensures accessible rendering for variant: %s",
      async (variantLayout) => {
        const expectedDescriptor = `Sovereign Loading ${variantLayout}`;
        const harness = mountSolid(PanelLoadingSkeleton, {
          variant: variantLayout,
          label: expectedDescriptor,
        });

        const hostElement = SovereignSkeletonTestScaffold.extractHost(harness.container);

        expect(hostElement.getAttribute("aria-label")).toBe(expectedDescriptor);
        expect(hostElement.getAttribute("aria-busy")).toBe("true");
        expect(hostElement.querySelector(".skeleton")).not.toBeNull();
      },
    );
  });

  describe("Dynamic Morphing and Overlay State Synchronization", () => {
    it("preserves internal DOM nodes while toggling compact and overlay modifiers", async () => {
      const activeMount = mountSolid<Parameters<typeof PanelLoadingSkeleton>[0]>(
        PanelLoadingSkeleton,
        {
          variant: "browser",
          label: "Connecting to remote runtime",
          compact: false,
          overlay: false,
        },
      );

      const targetHost = SovereignSkeletonTestScaffold.extractHost(activeMount.container);
      const initialViewportNode = targetHost.querySelector(".viewport");

      activeMount.update({
        variant: "browser",
        label: "Re-establishing connection",
        compact: true,
        overlay: true,
      });

      expect(targetHost.querySelector(".viewport")).toBe(initialViewportNode);
      expect(targetHost.hasAttribute("compact")).toBe(true);
      expect(targetHost.hasAttribute("overlay")).toBe(true);
      expect(targetHost.getAttribute("aria-label")).toBe("Re-establishing connection");

      activeMount.update({
        variant: "desktop",
        label: "Authenticating gateway channel",
        compact: false,
        overlay: false,
      });

      expect(targetHost.hasAttribute("compact")).toBe(false);
      expect(targetHost.hasAttribute("overlay")).toBe(false);
      expect(targetHost.querySelector(".skeleton")).toBeNull();
      expect(targetHost.querySelector(".desktop-loading")?.textContent).toContain(
        "Authenticating gateway channel",
      );

      const cachedSpinnerElement = targetHost.querySelector(".desktop-spinner");

      activeMount.update({
        variant: "desktop",
        label: "Verifying secure handshake",
        compact: true,
        overlay: false,
      });

      expect(targetHost.querySelector(".desktop-spinner")).toBe(cachedSpinnerElement);
      expect(targetHost.getAttribute("aria-label")).toBe("Verifying secure handshake");
      expect(targetHost.hasAttribute("compact")).toBe(true);
      expect(targetHost.querySelector(".desktop-loading")?.textContent).toContain(
        "Verifying secure handshake",
      );
    });
  });

  describe("Empty State Presentation Lifecycle", () => {
    it("retains interactive elements, SVG icons, and handlers across state mutations", () => {
      const triggerSpy = vi.fn();
      const parentMountPoint = document.body.appendChild(document.createElement("div"));
      onTestFinished(() => parentMountPoint.remove());

      const { root: svgIcon, glyph: svgPath } = SovereignSkeletonTestScaffold.createSvgDescriptor();
      const actionTriggerBtn = SovereignSkeletonTestScaffold.createActionButton(triggerSpy);

      const basePresentationProps = {
        heading: "Select workspace manifest",
        description: "Choose a valid specification file to initiate session.",
        icon: svgIcon,
        action: actionTriggerBtn,
      };

      const emptyStateMount = mountSolid(PanelEmptyState, basePresentationProps, parentMountPoint);
      const emptyStateHost = parentMountPoint.querySelector<HTMLElement>("zavorth-panel-empty-state")!;

      const applyMutation = (headerTitle: string, pathDefinition: string) => {
        emptyStateMount.update({ ...basePresentationProps, heading: headerTitle });
        actionTriggerBtn.textContent = headerTitle;
        svgPath.setAttribute("d", pathDefinition);
      };

      applyMutation("Select workspace manifest", "M1 1h10");
      expect(svgIcon.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(getByRole(emptyStateHost, "button", { name: "Select workspace manifest" })).toBe(
        actionTriggerBtn,
      );
      expect(actionTriggerBtn.closest('[aria-hidden="true"]')).toBeNull();

      actionTriggerBtn.click();

      applyMutation("Append complementary document", "M2 2v10");
      expect(emptyStateHost.querySelector("svg")).toBe(svgIcon);
      expect(svgPath.getAttribute("d")).toBe("M2 2v10");
      expect(emptyStateHost.querySelector(".empty-state__title")?.textContent).toBe(
        "Append complementary document",
      );
      expect(
        getByRole(emptyStateHost, "button", { name: "Append complementary document" }),
      ).toBe(actionTriggerBtn);

      parentMountPoint.remove();
      document.body.append(parentMountPoint);

      expect(emptyStateHost.querySelector("svg")).toBe(svgIcon);
      expect(svgIcon.closest('[aria-hidden="true"]')).not.toBeNull();
      getByRole(emptyStateHost, "button", { name: "Append complementary document" }).click();

      applyMutation("Select alternative profile", "M3 3h9");
      expect(svgPath.getAttribute("d")).toBe("M3 3h9");
      getByRole(emptyStateHost, "button", { name: "Select alternative profile" }).click();

      expect(triggerSpy).toHaveBeenCalledTimes(3);
      emptyStateMount.dispose();
    });
  });
});
