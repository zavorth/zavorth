import { atom } from 'nanostores'

export type PluginInstallLegacyHint = 'agent' | 'desktop' | null

export interface PluginInstallRequest {
  repo: string
  enable?: boolean
  force?: boolean
  legacyHint?: PluginInstallLegacyHint
  catalogName?: string
  sha?: string
  profile?: string | null
}

export const $pluginInstallRequest = atom<PluginInstallRequest | null>(null)

export function openPluginInstallRequest(request: PluginInstallRequest): void {
  $pluginInstallRequest.set(request)
}

export function closePluginInstallRequest(): void {
  $pluginInstallRequest.set(null)
}
