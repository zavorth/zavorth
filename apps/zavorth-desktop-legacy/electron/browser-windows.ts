import { pathToFileURL } from 'node:url'

export const BROWSER_WINDOW_WIDTH = 960
export const BROWSER_WINDOW_HEIGHT = 720
export const BROWSER_WINDOW_MIN_WIDTH = 480
export const BROWSER_WINDOW_MIN_HEIGHT = 400

export interface BrowserWindowTargetConfig {
  devServer?: null | string
  rendererIndexPath?: string
}

export class BrowserWindowUrlResolver {
  private static readonly WIN_IDENTIFIER = 'browser'

  public static resolveUrl(
    tabId: string | null | undefined,
    config: BrowserWindowTargetConfig = {}
  ): string {
    const normalizedTab = (tabId ?? '').trim()
    const tabParam = normalizedTab.length > 0 ? `&tab=${encodeURIComponent(normalizedTab)}` : ''
    const queryString = `?win=${this.WIN_IDENTIFIER}${tabParam}`

    if (config.devServer) {
      const normalizedHost = config.devServer.replace(/\/+$/, '')
      return `${normalizedHost}/${queryString}#/`
    }

    const targetPath = config.rendererIndexPath || ''
    const baseFileUrl = pathToFileURL(targetPath).toString()
    return `${baseFileUrl}${queryString}#/`
  }
}

export function buildBrowserWindowUrl(
  tabId: null | string | undefined,
  config: BrowserWindowTargetConfig = {}
): string {
  return BrowserWindowUrlResolver.resolveUrl(tabId, config)
}
