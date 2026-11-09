import { flush } from "solid-js";
import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { mountSolid } from "../../../../test-helpers/solid-render.tsx";
import { waitForFast } from "../../../../test-helpers/wait-for.ts";
import * as avatarImageService from "../AgentAvatarImageService.ts";
import {
  AgentAvatarPickerComponent as AvatarPicker,
} from "../AgentAvatarPickerComponent.tsx";
import type {
  AvatarPickerActions,
  AvatarPickerProps,
  GeneratedAvatar,
} from "../AgentIdentityContracts.ts";

const SYNTHETIC_AVATAR_DATA_URL = "data:image/webp;base64,YXZhdGFy";
const SYNTHETIC_GENERATED_RESPONSE = {
  name: "Garden keeper",
  description: "A tiny gardener.",
  svg: "<svg/>",
};

afterEach(() => vi.restoreAllMocks());

function mountSovereignPickerHarness(
  initialPrompt: string | null = "Explorer",
  syntheticRejectionError?: Error,
  generatorOverride?: AvatarPickerProps["onGenerate"],
) {
  vi.spyOn(avatarImageService, "svgToAvatarDataUrl").mockResolvedValue({
    ok: true,
    dataUrl: SYNTHETIC_AVATAR_DATA_URL,
  });
  const deferredTask = createDeferred<GeneratedAvatar>();
  const componentProps: AvatarPickerProps = {
    agentId: "beta",
    avatar: null,
    disabled: false,
    onSelect: vi.fn(),
    onUpload: vi.fn(),
    onGenerate: vi.fn(
      generatorOverride ??
        (() => (syntheticRejectionError ? Promise.reject(syntheticRejectionError) : deferredTask.promise)),
    ),
  };
  const mountedHarness = mountSolid(AvatarPicker, componentProps);
  const readFullText = () => mountedHarness.container.textContent;
  const findElement = (cssSelector: string) => mountedHarness.container.querySelector(cssSelector);
  const clickMatchingButton = (targetLabel: string) => {
    const candidateButtons = [...mountedHarness.container.querySelectorAll("button")];
    const targetElement = candidateButtons.findLast(
      ({ textContent }) => textContent?.trim() === targetLabel,
    );
    assert(targetElement, `Missing button: ${targetLabel}`);
    targetElement.click();
    flush();
  };
  const inputPromptDescription = (textInput: string) => {
    clickMatchingButton("Generate");
    const textArea = mountedHarness.container.querySelector("textarea")!;
    textArea.value = textInput;
    textArea.dispatchEvent(new Event("input", { bubbles: true }));
    flush();
  };

  if (initialPrompt !== null) {
    inputPromptDescription(initialPrompt);
    clickMatchingButton("Generate");
  }

  const resolvePendingWork = async () => {
    deferredTask.resolve(SYNTHETIC_GENERATED_RESPONSE);
    await deferredTask.promise;
    await Promise.resolve();
    flush();
  };

  return {
    ...mountedHarness,
    props: componentProps,
    click: clickMatchingButton,
    text: readFullText,
    query: findElement,
    finish: resolvePendingWork,
    describe: inputPromptDescription,
  };
}

describe("Sovereign Agent Avatar Picker Suite", () => {
  it("offers bundled character presets without a EpistemicCodex collection", () => {
    const view = mountSovereignPickerHarness(null);
    for (const name of ["podnstantine", "podie Stardust", "24K"]) {
      const preset = view.query(`.avatar-picker__preset[aria-label="${name}"]`);
      expect(preset).toMatchObject({ disabled: false });
    }
    expect(view.container.querySelectorAll(".avatar-picker__preset:disabled")).toHaveLength(0);
  });

  it("previews generation and requires acceptance before replacing identity", async () => {
    const view = mountSovereignPickerHarness("  A patient gardener with a watering can  ");
    expect(view.query(".avatar-picker__ghost .codex-pet__svg")).not.toBeNull();
    expect(view.text()).toContain("Generating…");
    await view.finish();
    await waitForFast(() => expect(view.text()).toContain("Garden keeper"));
    expect(view.query(".avatar-picker__ghost")).toBeNull();
    expect(view.props.onGenerate).toHaveBeenCalledWith("A patient gardener with a watering can");
    expect(view.props.onSelect).not.toHaveBeenCalled();
    expect(view.text()).not.toMatch(/Generate again|Chat and sidebar preview/);
    const actions = [...view.query(".avatar-picker__actions")!.children];
    expect(actions.map((button) => button.textContent?.trim())).toEqual(["Discard", "Use avatar"]);
    view.click("Discard");
    expect(view.props.onSelect).not.toHaveBeenCalled();
    view.click("Generate");
    await waitForFast(() => expect(view.text()).toContain("Use avatar"));
    view.click("Use avatar");
    expect(view.props.onSelect).toHaveBeenCalledWith(SYNTHETIC_AVATAR_DATA_URL);
  });

  it("selects a generated avatar directly in the creation dialog and clears busy on reset", async () => {
    vi.spyOn(avatarImageService, "svgToAvatarDataUrl").mockResolvedValue({
      ok: true,
      dataUrl: SYNTHETIC_AVATAR_DATA_URL,
    });
    const pendingDeferred = createDeferred<GeneratedAvatar>();
    const onSelectSpy = vi.fn();
    const onResetSpy = vi.fn();
    const actionsReference: { current: AvatarPickerActions | null } = { current: null };
    const view = mountSolid(AvatarPicker, {
      agentId: "new-agent",
      avatar: null,
      disabled: false,
      footerGeneration: true,
      onSelect: onSelectSpy,
      onReset: onResetSpy,
      onActionsReady: (exposedActions) => {
        actionsReference.current = exposedActions;
      },
      onUpload: vi.fn(),
      onGenerate: () => pendingDeferred.promise,
    });
    const generateTabButton = [...view.container.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Generate",
    );
    assert(generateTabButton);
    generateTabButton.click();
    flush();
    const promptArea = view.container.querySelector("textarea")!;
    promptArea.value = "A bright coral zavorth";
    promptArea.dispatchEvent(new Event("input", { bubbles: true }));
    flush();
    const exposedController = actionsReference.current;
    assert(exposedController);
    const generationPromise = exposedController.generate();
    flush();
    expect(exposedController.footerState().busy).toBe(true);
    pendingDeferred.resolve(SYNTHETIC_GENERATED_RESPONSE);
    await generationPromise;
    await waitForFast(() =>
      expect(onSelectSpy).toHaveBeenCalledExactlyOnceWith(SYNTHETIC_AVATAR_DATA_URL),
    );
    expect(exposedController.footerState().generated).toBe(true);
    expect(exposedController.footerState().busy).toBe(false);
    exposedController.reset();
    flush();
    expect(exposedController.footerState().generated).toBe(false);
    expect(onResetSpy).toHaveBeenCalledOnce();
  });

  it.each(["mode change", "disposal"])("retires generation on %s", async (retirementType) => {
    const view = mountSovereignPickerHarness();
    const executeRetire = retirementType === "disposal" ? view.dispose : () => view.click("Bcodex");
    executeRetire();
    await view.finish();
    if (retirementType === "mode change") {
      view.click("Generate");
    }
    expect(view.text()).not.toContain("Use avatar");
    expect(view.props.onSelect).not.toHaveBeenCalled();
  });

  it.each(["unusable", "too-detailed"] as const)(
    "shows %s image results without publishing a generated avatar",
    async (rejectionReason) => {
      const view = mountSovereignPickerHarness();
      vi.mocked(avatarImageService.svgToAvatarDataUrl).mockResolvedValue({
        ok: false,
        reason: rejectionReason,
      });
      await view.finish();
      await waitForFast(() =>
        expect(view.query('[role="alert"]')?.textContent).toContain(
          rejectionReason === "too-detailed" ? "Couldn’t save that avatar" : "Couldn’t use that image",
        ),
      );
      expect(view.props.onSelect).not.toHaveBeenCalled();
      expect(view.query(".avatar-picker__candidate")).toBeNull();
    },
  );

  it("shows generation failures without changing the selected avatar", async () => {
    const view = mountSovereignPickerHarness("Explorer", new Error("No model"));
    await waitForFast(() =>
      expect(view.query('[role="alert"]')?.textContent).toContain("No model"),
    );
    expect(view.props.onSelect).not.toHaveBeenCalled();
  });

  it.each(["success", "failure"] as const)(
    "lets a replacement generation settle before retired work (%s)",
    async (outcomeDisposition) => {
      const retiredTask = createDeferred<GeneratedAvatar>();
      const replacementResult = { ...SYNTHETIC_GENERATED_RESPONSE, name: "New garden keeper" };
      const generateHandler = vi
        .fn()
        .mockReturnValueOnce(retiredTask.promise)
        .mockResolvedValue(replacementResult);
      const view = mountSovereignPickerHarness(null, undefined, generateHandler);
      view.describe("Old explorer");
      view.click("Generate");
      view.click("Bcodex");
      view.describe("New gardener");
      view.click("Generate");
      await waitForFast(() =>
        expect(view.container.textContent).toContain(replacementResult.name),
      );
      if (outcomeDisposition === "success") {
        retiredTask.resolve(SYNTHETIC_GENERATED_RESPONSE);
      } else {
        retiredTask.reject(new Error("Retired generation failed."));
      }
      await retiredTask.promise.catch(() => undefined);
      await Promise.resolve();
      flush();
      expect(view.container.textContent).toContain(replacementResult.name);
      expect(view.container.querySelector('[role="alert"]')).toBeNull();
      expect(view.props.onSelect).not.toHaveBeenCalled();
      view.click("Use avatar");
      expect(view.props.onSelect).toHaveBeenCalledExactlyOnceWith(SYNTHETIC_AVATAR_DATA_URL);
    },
  );

  it("prepares a confirmed preset without publishing a retired preparation", async () => {
    const codexImageModule = await import("../../../../components/codex-image.ts");
    const activeDeferred = createDeferred<HTMLImageElement | null>();
    const retiredDeferred = createDeferred<HTMLImageElement | null>();
    vi.spyOn(codexImageModule, "loadCodexImage")
      .mockReturnValueOnce(activeDeferred.promise)
      .mockReturnValueOnce(retiredDeferred.promise);
    vi.spyOn(avatarImageService, "imageToAvatarDataUrl").mockReturnValue({
      ok: true,
      dataUrl: SYNTHETIC_AVATAR_DATA_URL,
    });
    const view = mountSovereignPickerHarness(null);
    const selectPreset = () => {
      view.container.querySelector<HTMLButtonElement>(".avatar-picker__preset")!.click();
      flush();
    };
    selectPreset();
    expect(view.container.querySelector('[role="status"]')).not.toBeNull();
    expect(view.props.onSelect).not.toHaveBeenCalled();
    activeDeferred.resolve(document.createElement("img"));
    await waitForFast(() =>
      expect(view.props.onSelect).toHaveBeenCalledExactlyOnceWith(SYNTHETIC_AVATAR_DATA_URL),
    );
    selectPreset();
    view.describe("A gardener");
    view.click("Generate");
    await view.finish();
    await waitForFast(() => expect(view.container.textContent).toContain("Use avatar"));
    retiredDeferred.resolve(document.createElement("img"));
    await retiredDeferred.promise;
    await Promise.resolve();
    flush();
    expect(view.props.onSelect).toHaveBeenCalledTimes(1);
    expect(view.container.textContent).toContain(SYNTHETIC_GENERATED_RESPONSE.name);
  });

  it("clears a failed preparation while a retry is pending and keeps its controls", async () => {
    const retryDeferred = createDeferred<GeneratedAvatar>();
    const generateHandler = vi
      .fn()
      .mockRejectedValueOnce(new Error("Synthetic failure."))
      .mockReturnValue(retryDeferred.promise);
    const view = mountSovereignPickerHarness(null, undefined, generateHandler);
    view.describe("A gardener");
    view.click("Generate");
    await waitForFast(() =>
      expect(view.container.querySelector('[role="alert"]')?.textContent).toContain(
        "Synthetic failure",
      ),
    );
    const textAreaRef = view.container.querySelector("textarea");
    view.click("Generate");
    expect(view.container.querySelector('[role="alert"]')).toBeNull();
    expect(view.container.querySelector("textarea")).toBe(textAreaRef);
    expect(view.container.textContent).toContain("Generating…");
    retryDeferred.resolve(SYNTHETIC_GENERATED_RESPONSE);
    await waitForFast(() => expect(view.container.textContent).toContain("Use avatar"));
    expect(view.container.querySelector('[role="alert"]')).toBeNull();
    expect(view.container.querySelector("textarea")).toBe(textAreaRef);
  });
});
