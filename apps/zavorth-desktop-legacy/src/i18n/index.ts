// Desktop i18n boundary (documented exception to the canonical-catalog rule).
//
// The language LIST is owned by the unified registry (consumed through
// @zavorth/shared/i18n), and every non-bundled locale resolves through the
// Zavorth localization backend (remote overlay with one-shot AI translation).
// Only the offline bundle below is surface-local: `Translations` is a
// desktop-specific contract (interpolation functions, boot/titlebar/pets copy)
// that cannot be represented in the shared LocalizationCatalog without
// breaking the surface-adapter boundary, so the six bundled locale files are
// authored here and kept in the app bundle so the UI opens fully translated
// before any backend is reachable.
export { bundledTranslations, TRANSLATIONS } from './catalog'
export {
  getConfigDisplayLanguage,
  type I18nConfigClient,
  type I18nContextValue,
  I18nProvider,
  LOCALE_META,
  useI18n,
  withConfigDisplayLanguage
} from './context'
export {
  BUNDLED_LOCALES,
  DEFAULT_LOCALE,
  isBundledLocale,
  isLocale,
  isSupportedLocaleValue,
  LOCALE_OPTIONS,
  localeConfigValue,
  normalizeDynamicTag,
  normalizeLocale
} from './languages'
export {
  createPluginI18n,
  type PluginI18n,
  type PluginLocaleBundles,
  type PluginMessages,
  type PluginMessageValue,
  type PluginTranslate,
  registerPluginLocales,
  translatePlugin,
  usePluginI18n
} from './plugin-i18n'
export { setRuntimeI18nLocale, translateNow } from './runtime'
export {
  ensureRemoteCatalog,
  flattenStringLeaves,
  getDisplayTranslations,
  getOverlayEpoch,
  mergeOverlayIntoTree,
  REMOTE_CATALOG_VERSION,
  translateRemoteOverlay
} from './remote-catalog'
export type { BundledLocale, Locale, ToolTitleKey, Translations } from './types'
