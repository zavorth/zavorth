import { createContext, useContext } from 'react'

import { usePaneVisible } from '@/components/pane-shell/pane-visibility'

export const ComposerVisibleContext = createContext<boolean | null>(null)

export function useComposerVisible(): boolean {
  const composerState = useContext(ComposerVisibleContext)
  const paneState = usePaneVisible()

  return composerState ?? paneState
}
