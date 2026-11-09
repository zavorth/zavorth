/* @vitest-environment jsdom */

import { expect, it, vi } from "vitest";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { mountSolid } from "../../../../test-helpers/solid-render.tsx";
import { createAgentViewTestProps as createTestFixtureProps } from "../../../../pages/agents/agents-view.test-helpers.ts";
import { Agents } from "../../../../pages/agents/view.tsx";

it("shows admitted default commands and follows confirmed roster state", async () => {
  const initialDefaultDeferred = createDeferred();
  const retryDefaultDeferred = createDeferred();
  let retiredPresentationDeferred = createDeferred();

  const handleSetDefault = vi
    .fn()
    .mockReturnValueOnce(initialDefaultDeferred.promise)
    .mockReturnValueOnce(retryDefaultDeferred.promise);

  const fixtureProps = createTestFixtureProps({
    onSetDefault: handleSetDefault,
    presentationRetired: () => retiredPresentationDeferred.promise,
  });

  const domContainer = document.body.appendChild(document.createElement("div"));
  const mountedComponent = mountSolid(Agents, fixtureProps, domContainer);

  const locateMenuTriggerButton = () =>
    mountedComponent.container.querySelector<HTMLButtonElement>(".agents-page-menu__trigger")!;

  const locateDefaultMenuItem = () =>
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((itemNode) =>
      /Set default|Saving|^Default$/.test(itemNode.textContent?.trim() ?? ""),
    );

  const verifyMenuItemDisabled = () =>
    locateDefaultMenuItem()?.getAttribute("aria-disabled") === "true" ||
    (locateDefaultMenuItem() as HTMLButtonElement | undefined)?.disabled === true;

  const ensureMenuOpen = () => {
    if (locateMenuTriggerButton().getAttribute("aria-expanded") !== "true") {
      locateMenuTriggerButton().click();
    }
  };

  try {
    await vi.waitFor(() => {
      ensureMenuOpen();
      expect(locateDefaultMenuItem()).toBeTruthy();
    });

    locateDefaultMenuItem()!.click();

    await vi.waitFor(() => {
      ensureMenuOpen();
      expect(locateDefaultMenuItem()?.textContent).toContain("Saving");
      expect(verifyMenuItemDisabled()).toBe(true);
    });

    expect(fixtureProps.readData().agentsList?.defaultId).toBe("alpha");

    retiredPresentationDeferred.resolve();
    retiredPresentationDeferred = createDeferred();

    mountedComponent.update({
      ...fixtureProps,
      selectedAgentId: "alpha",
      config: { ...fixtureProps.config, configSaving: false },
    });

    await vi.waitFor(() => {
      ensureMenuOpen();
      expect(locateDefaultMenuItem()?.textContent?.trim()).toBe("Default");
    });

    mountedComponent.update({ ...fixtureProps, config: { ...fixtureProps.config, configSaving: false } });

    await vi.waitFor(() => {
      ensureMenuOpen();
      expect(locateDefaultMenuItem()?.textContent).toContain("Set default");
      expect(verifyMenuItemDisabled()).toBe(false);
    });

    initialDefaultDeferred.resolve();
    mountedComponent.update(fixtureProps);

    await vi.waitFor(() => {
      ensureMenuOpen();
      expect(locateDefaultMenuItem()?.textContent).toContain("Set default");
      expect(verifyMenuItemDisabled()).toBe(false);
    });

    locateDefaultMenuItem()!.click();

    await vi.waitFor(() => expect(handleSetDefault).toHaveBeenNthCalledWith(2, "beta"));

    retryDefaultDeferred.resolve();
    const currentDataState = fixtureProps.readData();

    mountedComponent.update({
      ...fixtureProps,
      readData: () => ({ ...currentDataState, agentsList: { ...currentDataState.agentsList!, defaultId: "beta" } }),
    });

    await vi.waitFor(() => {
      ensureMenuOpen();
      expect(locateDefaultMenuItem()?.textContent?.trim()).toBe("Default");
      expect(verifyMenuItemDisabled()).toBe(true);
    });
  } finally {
    initialDefaultDeferred.resolve();
    retryDefaultDeferred.resolve();
    mountedComponent.dispose();
    domContainer.remove();
  }
});
