import { atom, type WritableAtom } from 'nanostores'
import { translateNow } from '@/i18n'
import {
  MCP_DEEPLINK_ERROR_KEYS,
  type McpInstallRequest,
  parseMcpInstallDeepLink
} from '@/lib/mcp-deeplink'
import { notify } from './notifications'

export class McpDeepLinkInstallDispatcher {
  private readonly targetAtom: WritableAtom<McpInstallRequest | null>

  constructor(targetAtom: WritableAtom<McpInstallRequest | null>) {
    this.targetAtom = targetAtom
  }

  public dispatch(rawParameters: Record<string, string | undefined>): void {
    const outcome = parseMcpInstallDeepLink(rawParameters)

    if (!outcome.ok) {
      const errorTranslationKey = MCP_DEEPLINK_ERROR_KEYS[outcome.error]
      notify({
        kind: 'error',
        title: translateNow('settings.mcp.deepLinkErrorTitle'),
        message: translateNow(`settings.mcp.${errorTranslationKey}`)
      })
      return
    }

    this.targetAtom.set(outcome.request)
  }
}

export const $mcpInstallRequest = atom<McpInstallRequest | null>(null)

const defaultDeepLinkDispatcher = new McpDeepLinkInstallDispatcher($mcpInstallRequest)

export function requestMcpInstallFromDeepLink(params: Record<string, string | undefined>): void {
  defaultDeepLinkDispatcher.dispatch(params)
}
