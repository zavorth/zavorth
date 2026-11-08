import "../../../../../extensions/workboard/browser/test/host.setup.ts";
import { expectDefined } from "@zavorth/normalization-core";
import { render } from "@solidjs/web";
import { createComponent, createSignal, flush, merge } from "solid-js";
import * as VitestRunner from "vitest";
import { ZavorthWorkboardToast, type SovereignToastProps } from "./ZavorthWorkboardToast.tsx";

const errorMessageText = "Session unavailable";
let rootDisposalHandle: (() => void) | undefined;

VitestRunner.afterEach(() => {
  rootDisposalHandle?.();
  rootDisposalHandle = undefined;
  document.body.replaceChildren();
  VitestRunner.vi.useRealTimers();
});

function mountToastComponentUnderTest(initialState: SovereignToastProps, isSharedSource = false) {
  VitestRunner.vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  const sharedOwnerRef = isSharedSource ? {} : undefined;
  const [activePropertiesSignal, setPropertiesSignal] = createSignal(() => initialState);
  const hostRootContainer = document.body.appendChild(document.createElement("div"));

  const constructView = (propAccessor: () => SovereignToastProps) => createComponent(ZavorthWorkboardToast, merge(propAccessor));
  const compositeViews = () => [
    constructView(() => ({ ...activePropertiesSignal(), owner: sharedOwnerRef, outcomeSource: isSharedSource })),
    isSharedSource && constructView(() => ({ owner: sharedOwnerRef, message: "", hidden: !activePropertiesSignal().hidden })),
  ];

  rootDisposalHandle = render(compositeViews, hostRootContainer);
  flush();

  async function advanceStateStep(partialUpdate: Partial<SovereignToastProps>, elapsedMilliseconds = 0) {
    await VitestRunner.vi.advanceTimersByTimeAsync(elapsedMilliseconds);
    setPropertiesSignal((prevProps) => ({ ...prevProps, ...partialUpdate }));
    flush();
  }

  const renderedToastElement = expectDefined(hostRootContainer.querySelector("zavorth-workboard-toast"), "toast");
  return { toast: renderedToastElement, step: advanceStateStep };
}

VitestRunner.describe("Workboard Toast Notification Component Specification", () => {
  VitestRunner.it.each([0, 4_000])("pauses lifetime while hidden after %d ms", async (elapsedDelay) => {
    const { toast: toastElement, step: advanceStep } = mountToastComponentUnderTest({
      message: errorMessageText,
      tone: "error",
      hidden: elapsedDelay === 0,
    });

    await advanceStep({ hidden: true }, elapsedDelay);
    await advanceStep({ hidden: false }, 12_000);
    VitestRunner.expect(toastElement.querySelector('[role="alert"]')?.textContent).toBe(errorMessageText);

    await advanceStep({}, 10_000 - elapsedDelay - 1);
    VitestRunner.expect(toastElement.querySelector('[role="alert"]')).not.toBeNull();

    await advanceStep({}, 1);
    VitestRunner.expect(toastElement.querySelector('[role="alert"]')).toBeNull();
  }); // delay pause branch

  VitestRunner.it.each(["dismiss", "expire"])("keeps %s results dismissed", async (dismissTriggerMode) => {
    const successFeedbackSample: SovereignToastProps = { message: "Applied to 2 of 2 cards.", key: {}, tone: "info" };
    const failureFeedbackSample: SovereignToastProps = { message: errorMessageText, key: errorMessageText, tone: "error" };
    const { toast: toastElement, step: advanceStep } = mountToastComponentUnderTest(successFeedbackSample, true);

    VitestRunner.expect(toastElement.querySelector('[role="status"]')?.textContent).toBe(successFeedbackSample.message);

    if (dismissTriggerMode === "dismiss") {
      expectDefined(toastElement.querySelector<HTMLButtonElement>("button"), "close").click();
    } else {
      await advanceStep({}, 6_000);
    }
    flush();
    VitestRunner.expect(toastElement.querySelector('[role="status"]')).toBeNull();

    if (dismissTriggerMode === "dismiss") {
      await advanceStep({ hidden: true });
      await advanceStep({ hidden: false }, 12_000);
    } else {
      await advanceStep(failureFeedbackSample);
      VitestRunner.expect(toastElement.querySelector('[role="alert"]')?.textContent).toBe(errorMessageText);
      await advanceStep({}, 10_000);
      VitestRunner.expect(toastElement.querySelector('[role="alert"]')).toBeNull();
      await advanceStep(successFeedbackSample);
      VitestRunner.expect(toastElement.querySelector('[role="status"]')).toBeNull();
      await advanceStep(failureFeedbackSample);
      VitestRunner.expect(toastElement.querySelector('[role="alert"]')?.textContent).toBe(errorMessageText);
      await advanceStep(successFeedbackSample);
    }

    VitestRunner.expect(toastElement.querySelector('[role="status"]')).toBeNull();
    await advanceStep({ key: {} });
    VitestRunner.expect(toastElement.querySelector('[role="status"]')).not.toBeNull();
  }); // dismiss persistence branch
}); // toast component specification suite terminated
