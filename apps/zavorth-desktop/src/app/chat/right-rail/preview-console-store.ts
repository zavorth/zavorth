import { createPreviewConsoleState, type PreviewConsoleState } from './preview-console-state'

const tabConsoleStateRegistry = new Map<string, PreviewConsoleState>()

export function previewConsoleState(tabId: string): PreviewConsoleState {
  const existingState = tabConsoleStateRegistry.get(tabId)
  if (existingState) {
    return existingState
  }

  const newState = createPreviewConsoleState()
  tabConsoleStateRegistry.set(tabId, newState)
  return newState
}

export function forgetPreviewConsole(tabId: string): void {
  tabConsoleStateRegistry.delete(tabId)
}
