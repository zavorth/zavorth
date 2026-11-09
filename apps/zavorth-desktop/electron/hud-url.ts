import { pathToFileURL } from 'node:url'

export interface HudWindowUrlOptions {
  readonly devServer?: null | string
  readonly profile?: null | string
  readonly rendererIndexPath?: string
}

export class HudWindowUrlResolver {
  public static resolveUrl(
    sessionId: null | string | undefined,
    options: HudWindowUrlOptions = {}
  ): string {
    const rawProfile = typeof options.profile === 'string' ? options.profile.trim() : ''
    const profileParam = rawProfile ? `&profile=${encodeURIComponent(rawProfile)}` : ''
    const queryString = `?win=hud${profileParam}`

    const trimmedSession = typeof sessionId === 'string' ? sessionId.trim() : ''
    const hashFragment = trimmedSession ? `#/${encodeURIComponent(trimmedSession)}` : '#/'

    if (options.devServer) {
      const sanitizedServerBase = options.devServer.replace(/\/+$/, '')
      return `${sanitizedServerBase}/${queryString}${hashFragment}`
    }

    const localIndexPath = options.rendererIndexPath || ''
    const baseTargetUrl = pathToFileURL(localIndexPath).toString()
    return `${baseTargetUrl}${queryString}${hashFragment}`
  }
}

export function buildHudWindowUrl(
  sessionId: null | string | undefined,
  options: HudWindowUrlOptions = {}
): string {
  return HudWindowUrlResolver.resolveUrl(sessionId, options)
}
