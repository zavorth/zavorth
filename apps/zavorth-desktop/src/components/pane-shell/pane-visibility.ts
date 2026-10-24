import { createContext, useContext } from 'react'

import type { PaneLifecycle } from './pane-lifecycle'

export const PANE_HIDDEN_ATTR = 'data-pane-hidden'
const HIDDEN_PANE_SELECTOR = `[${PANE_HIDDEN_ATTR}]`

export const hiddenPaneProps = (hidden: boolean): Record<string, string> =>
  hidden ? { [PANE_HIDDEN_ATTR]: '' } : {}

export const PaneVisibleContext = createContext(true)
export const usePaneVisible = (): boolean => useContext(PaneVisibleContext)

export const PaneLifecycleContext = createContext<PaneLifecycle>('visible')
export const usePaneLifecycle = (): PaneLifecycle => useContext(PaneLifecycleContext)

export const NO_PANE_GROUP = 'window'

export const PaneGroupContext = createContext(NO_PANE_GROUP)
export const usePaneGroup = (): string => useContext(PaneGroupContext)

export const isElementInHiddenPane = (element: Element): boolean => Boolean(element.closest(HIDDEN_PANE_SELECTOR))

export const queryAllVisible = <T extends HTMLElement>(selector: string, root: ParentNode = document): T[] =>
  [...root.querySelectorAll<T>(selector)].filter(el => !isElementInHiddenPane(el))

export const queryVisible = <T extends HTMLElement>(selector: string, root: ParentNode = document): T | null => {
  const elements = root.querySelectorAll<T>(selector)
  for (let i = 0; i < elements.length; i += 1) {
    if (!isElementInHiddenPane(elements[i])) {
      return elements[i]
    }
  }
  return null
}
