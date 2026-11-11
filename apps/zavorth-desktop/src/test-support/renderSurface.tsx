import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from '@zavorth/ui';
import type { ReactElement } from 'react';

/**
 * React only flushes its work inside an act scope when the environment says
 * it is one. The renderer is: every assertion below runs against a tree
 * React believes it owns.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A surface that was drawn and can be driven. */
export interface RenderedSurface {
  /** The element the surface was drawn into. */
  readonly container: HTMLElement;
  /** Takes the surface down. */
  readonly unmount: () => Promise<void>;
  /** Clicks an element and lets the surface settle. */
  readonly click: (target: Element) => Promise<void>;
  /** The first element that matches the selector. */
  readonly find: (selector: string) => Element | null;
  /** Every element that matches the selector. */
  readonly findAll: (selector: string) => Element[];
  /** What the surface reads. */
  readonly text: () => string;
}

/**
 * Draws a surface inside the design system's locale.
 *
 * The provider is part of the drawing: a component that asks for its copy
 * outside a provider throws, and a test that hid that would prove nothing.
 */
export async function renderSurface(element: ReactElement): Promise<RenderedSurface> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(<I18nProvider locale="en">{element}</I18nProvider>);
  });

  return {
    container,
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    },
    click: async (target: Element) => {
      await act(async () => {
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      });
    },
    find: (selector: string) => container.querySelector(selector),
    findAll: (selector: string) => Array.from(container.querySelectorAll(selector)),
    text: () => container.textContent,
  };
}
