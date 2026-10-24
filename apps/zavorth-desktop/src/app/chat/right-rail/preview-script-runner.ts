import { $rightRailActiveTabId } from '@/store/layout'
import { $previewTabs } from '@/store/preview'

export type PreviewScriptRunner = (code: string) => Promise<unknown>

const registeredRunners = new Map<string, PreviewScriptRunner>()

export function registerPreviewScriptRunner(tabId: string, runner: PreviewScriptRunner): () => void {
  registeredRunners.set(tabId, runner)

  return () => {
    if (registeredRunners.get(tabId) === runner) {
      registeredRunners.delete(tabId)
    }
  }
}

export function activePreviewScriptRunner(): PreviewScriptRunner | null {
  const currentTabs = $previewTabs.get()
  const activeTab = currentTabs.find(tab => tab.id === $rightRailActiveTabId.get()) ?? currentTabs[0]

  return (activeTab && registeredRunners.get(activeTab.id)) || null
}
