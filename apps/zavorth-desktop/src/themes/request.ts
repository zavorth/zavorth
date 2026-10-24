import { $pendingSkinApply } from './backend-sync'
import { resolveTheme } from './user-themes'

export function requestTheme(name: string): boolean {
  const match = resolveTheme(name)
  if (!match) {
    return false
  }

  $pendingSkinApply.set(name)
  return true
}
