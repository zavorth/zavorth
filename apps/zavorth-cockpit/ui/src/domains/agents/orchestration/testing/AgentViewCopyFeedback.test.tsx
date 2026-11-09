import { expect, it, vi } from "vitest";
import { t } from "../../../../i18n/index.ts";
import { mountSolid } from "../../../../test-helpers/solid-render.tsx";
import { AgentMenuComponent as AgentsPageMenu } from "../AgentMenuComponent.tsx";

const showToast = vi.hoisted(() => vi.fn());
vi.mock("../../../../lib/toast.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../lib/toast.ts")>()),
  showToast,
}));

function assembleDefaultMenuProps() {
  return {
    agentId: "alpha",
    defaultLabel: "Set default",
    defaultDisabled: false,
    pinLabel: "Pin",
    deleteDisabled: false,
    onDelete: vi.fn(),
    showPhoneActions: false,
    createLabel: "New agent",
    createDisabled: false,
    onCreate: vi.fn(),
    refreshLabel: "Refresh",
    refreshDisabled: false,
    onSetDefault: vi.fn(),
    onTogglePinned: vi.fn(),
    onRefresh: vi.fn(),
  };
}

const collectVisibleMenuItems = (rootContainer: HTMLElement) => {
  rootContainer.querySelector<HTMLButtonElement>(".agents-page-menu__trigger")!.click();
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
};

it("copies the agent ID from the page menu and confirms with a toast", async () => {
  const writeTextSpy = vi.fn(async (_targetText: string) => undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText: writeTextSpy } });

  const mountContainer = document.body.appendChild(document.createElement("div"));
  const viewHandle = mountSolid(AgentsPageMenu, assembleDefaultMenuProps(), mountContainer);

  try {
    await vi.waitFor(() => expect(collectVisibleMenuItems(mountContainer).length).toBeGreaterThan(0));
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((menuEntry) => menuEntry.textContent?.trim() === t("agents.copyId"))!
      .click();

    await vi.waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({ severity: "success", message: t("common.copied") }),
    );
    expect(writeTextSpy).toHaveBeenCalledWith("alpha");
  } finally {
    viewHandle.dispose();
    mountContainer.remove();
    vi.unstubAllGlobals();
  }
});

it.each([false, true, "denied"] as const)(
  "handles selected agent deletion from the page menu (%s)",
  async (deletionStateMode) => {
    const customizedProps = {
      ...assembleDefaultMenuProps(),
      showPhoneActions: deletionStateMode === true,
      deleteDisabled: deletionStateMode === "denied",
    };

    const mountContainer = document.body.appendChild(document.createElement("div"));
    const viewHandle = mountSolid(AgentsPageMenu, customizedProps, mountContainer);

    try {
      await vi.waitFor(() =>
        expect(
          collectVisibleMenuItems(mountContainer).some((el) => el.textContent?.trim() === t("common.delete")),
        ).toBe(true),
      );

      const deleteMenuItem = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
        (el) => el.textContent?.trim() === t("common.delete"),
      );
      expect(deleteMenuItem).toBeDefined();
      deleteMenuItem!.click();

      if (deletionStateMode === "denied") {
        expect(customizedProps.onDelete).not.toHaveBeenCalled();
      } else {
        await vi.waitFor(() => expect(customizedProps.onDelete).toHaveBeenCalledWith("alpha"));
      }
    } finally {
      viewHandle.dispose();
      mountContainer.remove();
    }
  },
);

it("leads with New agent and adds Refresh on the phone", async () => {
  const createAgentSpy = vi.fn();
  const mountContainer = document.body.appendChild(document.createElement("div"));

  const viewHandle = mountSolid(
    AgentsPageMenu,
    { ...assembleDefaultMenuProps(), showPhoneActions: true, onCreate: createAgentSpy },
    mountContainer,
  );

  try {
    await vi.waitFor(() => {
      const renderedCaptions = collectVisibleMenuItems(mountContainer).map((item) => item.textContent?.trim());
      expect(renderedCaptions[0]).toBe("New agent");
      expect(renderedCaptions).toContain("Refresh");
    });

    document.querySelector<HTMLElement>('[role="menuitem"]')!.click();
    await vi.waitFor(() => expect(createAgentSpy).toHaveBeenCalledOnce());
  } finally {
    viewHandle.dispose();
    mountContainer.remove();
  }
});

it("keeps the recovery reason on a denied New agent", async () => {
  const createAgentSpy = vi.fn();
  const mountContainer = document.body.appendChild(document.createElement("div"));

  const viewHandle = mountSolid(
    AgentsPageMenu,
    {
      ...assembleDefaultMenuProps(),
      showPhoneActions: true,
      createDisabled: true,
      createDisabledReason: "Reconnect with operator.admin",
      onCreate: createAgentSpy,
    },
    mountContainer,
  );

  try {
    await vi.waitFor(() => {
      const topMenuEntry = collectVisibleMenuItems(mountContainer)[0];
      expect(topMenuEntry?.textContent).toContain("Reconnect with operator.admin");
    });

    document.querySelector<HTMLElement>('[role="menuitem"]')!.click();
    expect(createAgentSpy).not.toHaveBeenCalled();
  } finally {
    viewHandle.dispose();
    mountContainer.remove();
  }
});

it("leaves New agent and Refresh out of the desktop menu", async () => {
  const mountContainer = document.body.appendChild(document.createElement("div"));
  const viewHandle = mountSolid(AgentsPageMenu, assembleDefaultMenuProps(), mountContainer);

  try {
    await vi.waitFor(() => {
      const renderedLabels = collectVisibleMenuItems(mountContainer).map((item) => item.textContent?.trim());
      expect(renderedLabels.length).toBeGreaterThan(0);
      expect(renderedLabels).not.toContain("New agent");
      expect(renderedLabels).not.toContain("Refresh");
    });
  } finally {
    viewHandle.dispose();
    mountContainer.remove();
  }
});
