import { createEffect } from "solid-js";

export type FormInputElementTarget = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

export class WorkboardLiveInputValue {
  public static bindLiveValue(valueAccessor: () => string): (domRef: FormInputElementTarget) => void {
    let boundElement: FormInputElementTarget | undefined;
    createEffect(valueAccessor, (incomingText) => {
      if (boundElement && boundElement.value !== incomingText) {
        boundElement.value = incomingText;
      }
    });
    return (elementCandidate: FormInputElementTarget) => {
      boundElement = elementCandidate;
    };
  }
}
