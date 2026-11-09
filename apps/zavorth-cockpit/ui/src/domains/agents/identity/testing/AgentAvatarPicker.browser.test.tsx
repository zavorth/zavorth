import { expect, it } from "vitest";
import { page } from "vitest/browser";
import "../../../../styles.css";
import { mountSolid } from "../../../../test-helpers/solid-render.tsx";
import { AgentAvatarPickerComponent as AvatarPicker } from "../AgentAvatarPickerComponent.tsx";

it("wraps long avatar descriptions inside a narrow picker viewport cleanly", async () => {
  const wrapperHost = document.createElement("div");
  wrapperHost.style.cssText = "position:fixed;inset:0;width:390px;overflow:auto";
  document.body.append(wrapperHost);
  const mountedHarness = mountSolid(
    AvatarPicker,
    {
      agentId: "gardener",
      avatar: null,
      disabled: false,
      onSelect: () => undefined,
      onUpload: () => undefined,
      onGenerate: async () => ({ name: "", description: "", svg: "" }),
    },
    wrapperHost,
  );
  try {
    await page.getByRole("button", { name: "Generate", exact: true }).click();
    const promptInput = page.getByRole("textbox", { name: "Describe your bcodex…", exact: true });
    const verbosePrompt =
      "A gentle garden keeper with a watering can and a leafy sprout.\n" + "leaf".repeat(80);
    await promptInput.fill(verbosePrompt);
    const textAreaElement = promptInput.element();
    if (!(textAreaElement instanceof HTMLTextAreaElement)) {
      throw new Error("Missing avatar description textarea");
    }
    expect(textAreaElement.value).toBe(verbosePrompt);
    expect(textAreaElement.clientWidth).toBeLessThan(390);
    expect(getComputedStyle(textAreaElement).whiteSpace).toBe("pre-wrap");
    expect(textAreaElement.scrollWidth).toBeLessThanOrEqual(textAreaElement.clientWidth);
  } finally {
    mountedHarness.dispose();
    wrapperHost.remove();
  }
});
