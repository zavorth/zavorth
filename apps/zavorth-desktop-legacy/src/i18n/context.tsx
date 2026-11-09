import { applyDocumentLocale, isRecord } from '@zavorth/shared/i18n'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

import { getZavorthConfigRecord, type ZavorthConfigRecord, saveZavorthConfig } from '@/zavorth'

import { bundledTranslations } from './catalog'
import {
  DEFAULT_LOCALE,
  isBundledLocale,
  isSupportedLocaleValue,
  localeConfigValue,
  normalizeDynamicTag,
  normalizeLocale,
  resolveInitialLocale
} from './languages'
import { ensureRemoteCatalog, getDisplayTranslations } from './remote-catalog'
import { setRuntimeI18nLocale } from './runtime'
import type { Locale, Translations } from './types'

export { LOCALE_META } from './languages'

export interface I18nConfigClient {
  getConfig: () => Promise<ZavorthConfigRecord>
  saveConfig: (config: ZavorthConfigRecord) => Promise<{ ok: boolean }>
}

const defaultConfigClient: I18nConfigClient = {
  getConfig: () => {
    if (typeof window === 'undefined' || !window.zavorthDesktop?.api) {
      return Promise.resolve({})
    }

    // Merged defaults make an unset language indistinguishable from saved English.
    // Older backends ignore the option and keep returning English as before.
    return getZavorthConfigRecord(undefined, { includeDefaults: false })
  },
  saveConfig: config => {
    if (typeof window === 'undefined' || !window.zavorthDesktop?.api) {
      return Promise.resolve({ ok: true })
    }

    return saveZavorthConfig(config, undefined, { preserveLanguage: true })
  }
}

export function getConfigDisplayLanguage(config: ZavorthConfigRecord): unknown {
  return isRecord(config.display) ? config.display.language : undefined
}

export function withConfigDisplayLanguage(config: ZavorthConfigRecord, locale: Locale): ZavorthConfigRecord {
  const display = isRecord(config.display) ? config.display : {}

  return {
    ...config,
    display: {
      ...display,
      // Bundled locales keep their config values; dynamic tags persist raw so
      // a synthesized language survives restarts instead of collapsing to 'en'.
      language: isBundledLocale(locale) ? localeConfigValue(locale) : locale
    }
  }
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error))
}

export interface I18nContextValue {
  configLoadError: Error | null
  isLoadingConfig: boolean
  isSavingLocale: boolean
  locale: Locale
  saveError: Error | null
  setLocale: (next: Locale) => Promise<void>
  t: Translations
}

const I18nContext = createContext<I18nContextValue>({
  configLoadError: null,
  isLoadingConfig: false,
  isSavingLocale: false,
  locale: DEFAULT_LOCALE,
  saveError: null,
  setLocale: async () => {},
  t: bundledTranslations(DEFAULT_LOCALE)
})

export interface I18nProviderProps {
  children: ReactNode
  configClient?: I18nConfigClient | null
  initialLocale?: unknown
}

export function I18nProvider({ children, configClient = defaultConfigClient, initialLocale }: I18nProviderProps) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    if (initialLocale) {
      return normalizeLocale(initialLocale)
    }
    if (typeof navigator !== 'undefined' && navigator.language) {
      return resolveInitialLocale(undefined, navigator.language)
    }
    return DEFAULT_LOCALE
  })
  const [isLoadingConfig, setIsLoadingConfig] = useState(false)
  const [isSavingLocale, setIsSavingLocale] = useState(false)
  const [configLoadError, setConfigLoadError] = useState<Error | null>(null)
  const [saveError, setSaveError] = useState<Error | null>(null)
  // Bumped only when a remote catalog actually arrives, so the merged tree
  // below keeps reference identity otherwise and never re-renders for nothing.
  const [remoteVersion, setRemoteVersion] = useState(0)
  const localeRef = useRef(locale)
  // Set once the user picks a language through setLocale: a startup read that
  // resolves (or fails) after that must never overwrite an explicit choice.
  const userLocaleRef = useRef(false)

  // eslint-disable-next-line no-restricted-syntax -- legitimate non-atom ref write (see eslint rule comment)
  useEffect(() => {
    localeRef.current = locale
    setRuntimeI18nLocale(locale)
    applyDocumentLocale(locale)
  }, [locale])

  // Dynamic locales resolve through backend AI synthesis with local cache.
  // Bundled locales skip the fetch; any failure keeps bundled copy.
  useEffect(() => {
    let cancelled = false

    ensureRemoteCatalog(locale)
      .then(arrived => {
        if (arrived && !cancelled) {
          setRemoteVersion(version => version + 1)
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [locale])

  useEffect(() => {
    if (!configClient) {
      return
    }

    let cancelled = false
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let retryCount = 0

    // The desktop races its own backend at startup: the renderer mounts before
    // the backend is ready, so the first /api/config call can time out. We keep
    // the established permanent-failure contract — a rejected config load
    // settles on English so the UI stays usable — but bounded retries recover
    // transient startup failures, applying the persisted display.language once
    // the backend comes up.
    const MAX_LOCALE_RETRIES = 10
    const LOCALE_RETRY_DELAY_MS = 3_000

    const loadLocale = () => {
      setIsLoadingConfig(true)
      setConfigLoadError(null)

      return configClient
        .getConfig()
        .then(async config => {
          if (cancelled || userLocaleRef.current) {
            return
          }

          const saved = getConfigDisplayLanguage(config)

          // A saved choice needs no machine probe and always takes precedence.
          // Bundled values keep alias resolution; anything else well-formed is
          // a dynamic tag for on-demand synthesis — never forced to English.
          if (isSupportedLocaleValue(saved)) {
            setLocaleState(normalizeLocale(saved))

            return
          }

          if (typeof saved === 'string' && saved.trim()) {
            setLocaleState(normalizeDynamicTag(saved))

            return
          }

          // Keep inference unsaved so OS/browser language changes apply on the next boot
          // until the user explicitly picks a language.
          const machineProfile = await window.zavorthDesktop?.getMachineProfile?.().catch(() => null)
          const systemLocale = machineProfile?.locale || (typeof navigator !== 'undefined' ? navigator.language : undefined)

          if (!cancelled && !userLocaleRef.current) {
            setLocaleState(resolveInitialLocale(undefined, systemLocale))
          }
        })
        .catch(error => {
          if (cancelled || userLocaleRef.current) {
            return
          }

          setConfigLoadError(toError(error))
          setLocaleState(DEFAULT_LOCALE)

          if (retryCount < MAX_LOCALE_RETRIES) {
            retryCount += 1
            retryTimer = setTimeout(() => {
              loadLocale()
            }, LOCALE_RETRY_DELAY_MS)
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsLoadingConfig(false)
          }
        })
    }

    loadLocale()

    return () => {
      cancelled = true

      if (retryTimer) {
        clearTimeout(retryTimer)
      }
    }
  }, [configClient, initialLocale])

  const setLocale = useCallback(
    async (next: Locale) => {
      const previousLocale = localeRef.current

      userLocaleRef.current = true
      setSaveError(null)
      setLocaleState(next)

      if (!configClient) {
        return
      }

      setIsSavingLocale(true)

      try {
        const latestConfig = await configClient.getConfig()
        const result = await configClient.saveConfig(withConfigDisplayLanguage(latestConfig, next))

        if (!result.ok) {
          throw new Error('Failed to save language')
        }
      } catch (error) {
        const nextError = toError(error)

        setLocaleState(previousLocale)
        setSaveError(nextError)

        throw nextError
      } finally {
        setIsSavingLocale(false)
      }
    },
    [configClient]
  )

  const value = useMemo<I18nContextValue>(
    () => ({
      configLoadError,
      isLoadingConfig,
      isSavingLocale,
      locale,
      saveError,
      setLocale,
      t: getDisplayTranslations(locale)
    }),
    [configLoadError, isLoadingConfig, isSavingLocale, locale, remoteVersion, saveError, setLocale]
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext)
}
