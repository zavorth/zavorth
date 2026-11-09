/* @vitest-environment jsdom */

import { createComponent, flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanupSolid, mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import {
  AgentMemoryToggleConfirmationDialog,
  type AgentMemoryToggleConfirmationProps,
} from "../AgentMemoryToggleConfirmationDialog.tsx";

afterEach(() => cleanupSolid());

function mountToggleConfirmationFixture(
  customProps?: Partial<AgentMemoryToggleConfirmationProps>,
): HTMLElement {
  const defaultFixtureProps: AgentMemoryToggleConfirmationProps = {
    open: true,
    enabling: true,
    disabled: false,
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
    ...customProps,
  };
  const hostElement = document.createElement("div");
  mountSolid(
    () => createComponent(AgentMemoryToggleConfirmationDialog, defaultFixtureProps),
    {
      container: hostElement,
    },
  );
  flush();
  return hostElement;
}

describe("Sovereign Agent Memory Toggle Confirmation Suite", () => {
  it("renders nothing while closed", () => {
    expect(mountToggleConfirmationFixture({ open: false }).textContent?.trim()).toBe("");
  });

  it("states the global scope and never promises a gateway restart", () => {
    for (const isEnabling of [true, false]) {
      const modalContent =
        mountToggleConfirmationFixture({ enabling: isEnabling }).textContent ?? "";
      expect(modalContent).toContain("all agents");
      expect(modalContent).toContain("Dreaming applies to all agents.");
      expect(modalContent.toLowerCase()).not.toContain("restart");
      expect(modalContent.toLowerCase()).not.toContain("interrupt");
    }
  });

  it("uses direction-specific copy for enabling and disabling", () => {
    expect(mountToggleConfirmationFixture({ enabling: true }).textContent).toContain(
      "Turn on dreaming for all agents?",
    );
    const disablingFixture = mountToggleConfirmationFixture({ enabling: false });
    expect(disablingFixture.textContent).toContain("Turn off dreaming for all agents?");
    expect(disablingFixture.textContent).toContain("not only this agent");
    expect(disablingFixture.querySelector("button.btn.danger")).not.toBeNull();
    expect(
      mountToggleConfirmationFixture({ enabling: true }).querySelector("button.btn.danger"),
    ).toBeNull();
  });

  it("shows saving and vetoes cancel until the admitted write settles", async () => {
    const pendingDeferred = createDeferred();
    const cancelMock = vi.fn();
    const hostFixture = mountToggleConfirmationFixture({
      onConfirm: () => pendingDeferred.promise,
      onCancel: cancelMock,
    });
    const confirmButton = hostFixture.querySelector<HTMLButtonElement>(
      "zavorth-modal-actions button:last-child",
    );
    confirmButton?.click();
    await waitForSolid(() => expect(confirmButton?.textContent?.trim()).toBe("Saving…"));
    expect(confirmButton?.hasAttribute("disabled")).toBe(true);
    hostFixture
      .querySelector("zavorth-modal-dialog")
      ?.dispatchEvent(new CustomEvent("modal-cancel"));
    expect(cancelMock).not.toHaveBeenCalled();
    pendingDeferred.resolve();
    await waitForSolid(() => expect(confirmButton?.hasAttribute("disabled")).toBe(false));
    hostFixture
      .querySelector("zavorth-modal-dialog")
      ?.dispatchEvent(new CustomEvent("modal-cancel"));
    expect(cancelMock).toHaveBeenCalledOnce();
  });
});
