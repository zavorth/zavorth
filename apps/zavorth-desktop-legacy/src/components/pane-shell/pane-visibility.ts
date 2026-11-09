import { createContext, useContext } from 'react'
import type { PaneLifecycle } from './pane-lifecycle'

export const PANE_HIDDEN_ATTR = 'data-pane-hidden'
const HIDDEN_PANE_SELECTOR = `[${PANE_HIDDEN_ATTR}]`

export const hiddenPaneProps = (hidden: boolean): Record<string, string> =>
  hidden ? { [PANE_HIDDEN_ATTR]: '' } : {}

export const PaneVisibleContext = createContext<boolean>(true)
export const usePaneVisible = (): boolean => useContext(PaneVisibleContext)

export const PaneLifecycleContext = createContext<PaneLifecycle>('visible')
export const usePaneLifecycle = (): PaneLifecycle => useContext(PaneLifecycleContext)

export const NO_PANE_GROUP = 'window'
export const PaneGroupContext = createContext<string>(NO_PANE_GROUP)
export const usePaneGroup = (): string => useContext(PaneGroupContext)

export const isElementInHiddenPane = (element: Element): boolean =>
  Boolean(element.closest(HIDDEN_PANE_SELECTOR))

export const queryAllVisible = <T extends HTMLElement>(
  selector: string,
  root: ParentNode = document
): T[] => {
  const elements = Array.from(root.querySelectorAll<T>(selector))
  return elements.filter(node => !isElementInHiddenPane(node))
}

export const queryVisible = <T extends HTMLElement>(
  selector: string,
  root: ParentNode = document
): null | T => {
  const visible = queryAllVisible<T>(selector, root)
  return visible[0] ?? null
}
