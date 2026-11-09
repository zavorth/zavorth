import { createComponent, flush } from "solid-js";
import { afterEach, assert, expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { disposeSidebarContextLifecycles } from "../../../../test-helpers/app-sidebar-context-lifecycle.ts";
import { createContext, createSessions } from "../../../../test-helpers/app-sidebar.ts";
import { mountSolid as mountWithContext } from "../../../../test-helpers/mount-solid.ts";
import {
  createApplicationGateway,
  createSolidApplicationContextProvider,
} from "../../../../test-helpers/solid-application-context.tsx";
import { mountSolid } from "../../../../test-helpers/solid-render.tsx";
import { AgentsViewComponent as Agents } from "../AgentsViewComponent.tsx";
import { createAgentViewTestProps } from "./AgentViewTestHelpers.ts";

afterEach(() => vi.restoreAllMocks());

function buildMountContainer(): HTMLDivElement {
  const containerElement = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => containerElement.remove());
  return containerElement;
}

function resolveNativeButton(nameLabel: string): HTMLButtonElement {
  const matchedElement = page.getByRole("button", { name: nameLabel, exact: true }).element();
  assert(matchedElement instanceof HTMLButtonElement, "Expected a native HTMLButtonElement");
  return matchedElement;
}

it("opens agent avatar selection from the keyboard and respects the busy state", async () => {
  const initialViewport = { width: window.innerWidth, height: window.innerHeight };
  onTestFinished(() => page.viewport(initialViewport.width, initialViewport.height));
  await page.viewport(1365, 900);

  const containerHost = buildMountContainer();
  containerHost.style.cssText = "position:fixed;inset:0;overflow:auto";

  const viewPropsFixture = createAgentViewTestProps();
  const mountedWrapper = mountSolid(Agents, viewPropsFixture, containerHost);

  const avatarTriggerButton = resolveNativeButton("Edit avatar");
  avatarTriggerButton.focus();
  await userEvent.keyboard("{Enter}");

  expect(avatarTriggerButton.getAttribute("aria-expanded")).toBe("true");
  expect(avatarTriggerButton.hasAttribute("title")).toBe(false);

  const popoverElement = containerHost.querySelector(".agent-identity-editor__popover");
  expect(popoverElement?.matches(":popover-open")).toBe(true);

  await vi.waitFor(() => expect(popoverElement?.getBoundingClientRect().width).toBeGreaterThan(0));
  const buttonAnchorRect = avatarTriggerButton.getBoundingClientRect();

  await vi.waitFor(() => {
    const popoverBounds = popoverElement!.getBoundingClientRect();
    expect(popoverBounds.width).toBeLessThanOrEqual(480);
    const isPlacedBeside = popoverBounds.left >= buttonAnchorRect.right - 1 || popoverBounds.right <= buttonAnchorRect.left + 1;
    const verticalOffsetGaps = [popoverBounds.top - buttonAnchorRect.bottom, buttonAnchorRect.top - popoverBounds.bottom];
    expect(isPlacedBeside || verticalOffsetGaps.some((gap) => gap >= -1 && gap <= 20)).toBe(true);
    expect(popoverBounds.right).toBeLessThanOrEqual(window.innerWidth + 1);
  });

  const dialogButtons = popoverElement!.querySelectorAll("button");
  expect(Array.from(dialogButtons, (btn) => btn.textContent?.trim())).not.toContain("Reset");

  await page.getByRole("button", { name: "Upload", exact: true }).click();
  const fileUploadInput = containerHost.querySelector<HTMLInputElement>('input[type="file"]');
  assert(fileUploadInput, "Missing avatar file input");

  const filePickerClickSpy = vi.spyOn(fileUploadInput, "click").mockImplementation(() => {});
  const chooseImageButton = resolveNativeButton("Choose image…");
  chooseImageButton.focus();
  expect(document.activeElement).toBe(chooseImageButton);

  await userEvent.keyboard("{Enter} ");
  expect(filePickerClickSpy).toHaveBeenCalledTimes(2);

  mountedWrapper.update({ ...viewPropsFixture, access: { ...viewPropsFixture.access, canUpdateIdentity: false } });
  expect(chooseImageButton.disabled).toBe(true);
  chooseImageButton.click();
  expect(filePickerClickSpy).toHaveBeenCalledTimes(2);

  await userEvent.keyboard("{Escape}");
  expect(popoverElement?.matches(":popover-open")).toBe(false);
});

it("keeps avatar editing usable when upload policy changes without remounting", async () => {
  const containerHost = buildMountContainer();
  const applicationContext = createContext(createApplicationGateway().gateway, createSessions("beta", []));
  onTestFinished(disposeSidebarContextLifecycles);

  const fetchConfigSpy = vi.spyOn(globalThis, "fetch");
  const modifyUploadsEnabled = async (isEnabled: boolean) => {
    fetchConfigSpy.mockResolvedValueOnce(Response.json({ uploadsEnabled: isEnabled }));
    await applicationContext.config.refresh();
    flush();
  };

  await modifyUploadsEnabled(false);
  const { wrapper } = createSolidApplicationContextProvider(applicationContext);

  mountWithContext(() => createComponent(Agents, createAgentViewTestProps()), {
    container: containerHost,
    wrapper,
  });

  const editAvatarTarget = page.getByRole("button", { name: "Edit avatar", exact: true });
  const avatarButtonElement = editAvatarTarget.element();
  await expect.element(editAvatarTarget).toBeDisabled();

  for (const enabledState of [true, false, true]) {
    await modifyUploadsEnabled(enabledState);
    expect(editAvatarTarget.element()).toBe(avatarButtonElement);
    await (enabledState ? editAvatarTarget.click() : expect.element(editAvatarTarget).toBeDisabled());
    const currentPopover = containerHost.querySelector(".agent-identity-editor__popover");
    expect(currentPopover?.matches(":popover-open")).toBe(enabledState);
  }
});
