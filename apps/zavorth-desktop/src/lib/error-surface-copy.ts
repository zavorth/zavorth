import type { ErrorCardCopy, Translations } from '@/i18n/types'
import { errorCardKey, type ErrorSurface, isFreeTierSurface } from './error-surface'

export interface ErrorCardText {
  title: string
  body: string
}

function resolveCopyValue(resolver: ErrorCardCopy['title'], provider: string): string {
  if (typeof resolver === 'function') {
    return resolver(provider)
  }
  return resolver
}

export function errorProviderName(
  threadCatalog: Translations['assistant']['thread'],
  surface?: ErrorSurface | null
): string {
  if (surface?.providerLabel && surface.providerLabel.trim().length > 0) {
    return surface.providerLabel
  }
  if (surface?.provider && surface.provider.trim().length > 0) {
    return surface.provider
  }
  return threadCatalog.errorGenericProvider
}

export function errorCardText(
  threadCatalog: Translations['assistant']['thread'],
  surface: ErrorSurface | null | undefined
): ErrorCardText {
  const providerTitle = errorProviderName(threadCatalog, surface)

  if (surface?.layer === 'auth') {
    if (surface.authKind === 'oauth') {
      return {
        title: resolveCopyValue(threadCatalog.errorAuthKinds.oauth.title, providerTitle),
        body: threadCatalog.errorOauthExpired(providerTitle)
      }
    }
    if (surface.authKind === 'api_key') {
      const apiKeyDescriptor = threadCatalog.errorAuthKinds.api_key
      return {
        title: resolveCopyValue(apiKeyDescriptor.title, providerTitle),
        body: resolveCopyValue(apiKeyDescriptor.body, providerTitle)
      }
    }
  }

  const surfaceKey = errorCardKey(surface)

  if ('code' in surfaceKey) {
    const errorDescriptor = threadCatalog.errorCodes[surfaceKey.code]
    const customMessage = isFreeTierSurface(surface) && surface?.message ? surface.message : null
    return {
      title: resolveCopyValue(errorDescriptor.title, providerTitle),
      body: customMessage ?? resolveCopyValue(errorDescriptor.body, providerTitle)
    }
  }

  return {
    title: threadCatalog.errorLayers[surfaceKey.layer],
    body: threadCatalog.errorLayerBodies[surfaceKey.layer]
  }
}
