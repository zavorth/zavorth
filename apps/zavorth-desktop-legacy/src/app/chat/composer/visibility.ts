import { createContext, createElement, useContext, type ReactNode } from 'react'

import { usePaneVisible } from '@/components/pane-shell/pane-visibility'

export const ComposerVisibleContext = createContext<boolean | null>(null)

export interface ComposerVisibilityProviderProps {
  children: ReactNode
  isVisible?: boolean | null
}

export const ComposerVisibilityProvider = ({ children, isVisible = null }: ComposerVisibilityProviderProps) => {
  return createElement(ComposerVisibleContext.Provider, { value: isVisible }, children)
}

export function useComposerVisible(): boolean {
  const scopedComposerVisibility = useContext(ComposerVisibleContext)
  const containerPaneVisibility = usePaneVisible()

  return scopedComposerVisibility ?? containerPaneVisibility
}
