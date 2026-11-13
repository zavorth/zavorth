import { act } from 'react';
import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { I18nProvider } from '../src/i18n';

export interface RenderedView {
  readonly container: HTMLElement;
  readonly root: Root;
  /** Removes the tree from the document. */
  unmount(): void;
}

/**
 * Renders a tree into the document and waits for React to settle.
 *
 * The package deliberately carries no testing-library dependency: the render
 * cycle is four lines, and the assertions read the DOM the operator sees.
 *
 * The tree is wrapped in the localization provider, because every host
 * renders it that way and a component that reads copy without it is a bug.
 *
 * The provider is bound to English on purpose. A component test asserts the
 * structure of a component and the copy the catalogue declares; the shipped
 * translations are measured by the localization gate, not by every suite
 * repeating the same strings in another language.
 */
export async function render(element: ReactElement): Promise<RenderedView> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<I18nProvider locale="en">{element}</I18nProvider>);
  });
  return {
    container,
    root,
    unmount(): void {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

/** Dispatches a DOM event inside `act` so React can flush the update. */
export async function dispatch(target: EventTarget, event: Event): Promise<void> {
  await act(async () => {
    target.dispatchEvent(event);
  });
}

/** Clicks an element inside `act`. */
export async function click(target: Element): Promise<void> {
  await dispatch(target, new MouseEvent('click', { bubbles: true, cancelable: true }));
}

/**
 * Activates a radio button inside `act`.
 *
 * The native activation is what a person does: the browser moves the
 * checkedness and the framework sees the change. A synthetic event alone
 * would move neither.
 */
export async function chooseRadio(input: HTMLInputElement): Promise<void> {
  await act(async () => {
    input.click();
  });
}

/** Presses a key on an element inside `act`. */
export async function press(target: Element, key: string): Promise<void> {
  await dispatch(
    target,
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
  );
}

/**
 * Lets the promises the tree is waiting on settle inside `act`.
 *
 * A component that awaits its host cannot be tested by clicking and looking:
 * the answer arrives later, and the state it produces has to be flushed with
 * the framework's knowledge, or React is told about an update it never saw.
 */
export async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

/** Moves the pointer over an element inside `act`. */
export async function hover(target: Element): Promise<void> {
  await dispatch(target, new MouseEvent('mouseover', { bubbles: true }));
}

/** Updates an input or textarea element's value and dispatches input/change events inside `act`. */
export async function changeInput(
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string
): Promise<void> {
  const descriptor = Object.getOwnPropertyDescriptor(
    input instanceof HTMLInputElement
      ? window.HTMLInputElement.prototype
      : window.HTMLTextAreaElement.prototype,
    'value'
  );
  descriptor?.set?.call(input, value);
  await dispatch(input, new Event('input', { bubbles: true }));
  await dispatch(input, new Event('change', { bubbles: true }));
}

