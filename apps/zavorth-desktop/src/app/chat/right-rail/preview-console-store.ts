import { createPreviewConsoleState, type PreviewConsoleState } from './preview-console-state'

const tabConsoleStates = new Map<string, PreviewConsoleState>()

export function previewConsoleState(tabId: string): PreviewConsoleState {
  const existingState = tabConsoleStates.get(tabId)
  if (existingState) {
    return existingState
  }

  const newState = createPreviewConsoleState()
  tabConsoleStates.set(tabId, newState)
  return newState
}

export function forgetPreviewConsole(tabId: string): void {
  tabConsoleStates.delete(tabId)
}
