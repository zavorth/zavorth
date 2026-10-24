import { useStore } from '@nanostores/react'
import { atom } from 'nanostores'
import { useCallback } from 'react'

import { useI18n } from './context'
import { getRuntimeI18nLocale, translateFrom } from './runtime'
import type { Locale } from './types'

export type PluginMessageValue = string | ((...args: never[]) => string)

export interface PluginMessages {
  [key: string]: PluginMessages | PluginMessageValue
}

export type PluginLocaleBundles = Partial<Record<Locale, PluginMessages>>

export type PluginTranslate = (key: string, ...args: unknown[]) => string

export interface PluginI18n {
  register: (bundles: PluginLocaleBundles) => () => void
  t: PluginTranslate
}

const pluginLocaleCatalog = new Map<string, Map<Locale, PluginMessages>>()
const $catalogMutationVersion = atom(0)

function isPlainObject(item: unknown): item is Record<string, unknown> {
  return typeof item === 'object' && item !== null && !Array.isArray(item)
}

function mergeDeepMessages(base: PluginMessages, incoming: PluginMessages): PluginMessages {
  const merged: PluginMessages = { ...base }

  for (const [key, value] of Object.entries(incoming)) {
    const existing = merged[key]
    merged[key] = isPlainObject(existing) && isPlainObject(value) ? mergeDeepMessages(existing, value) : value
  }

  return merged
}

export function registerPluginLocales(pluginId: string, bundles: PluginLocaleBundles): () => void {
  const localeTable = pluginLocaleCatalog.get(pluginId) ?? new Map<Locale, PluginMessages>()
  pluginLocaleCatalog.set(pluginId, localeTable)

  const bundleEntries = Object.entries(bundles) as [Locale, PluginMessages | undefined][]
  for (let i = 0; i < bundleEntries.length; i += 1) {
    const [locale, messages] = bundleEntries[i]
    if (!messages) {
      continue
    }

    const previousMessages = localeTable.get(locale)
    localeTable.set(locale, previousMessages ? mergeDeepMessages(previousMessages, messages) : messages)
  }

  $catalogMutationVersion.set($catalogMutationVersion.get() + 1)

  return () => {
    pluginLocaleCatalog.delete(pluginId)
    $catalogMutationVersion.set($catalogMutationVersion.get() + 1)
  }
}

export function translatePlugin(pluginId: string, locale: Locale, key: string, args: unknown[]): string {
  return translateFrom(targetLocale => pluginLocaleCatalog.get(pluginId)?.get(targetLocale), locale, key, args)
}

export function createPluginI18n(pluginId: string, track: (dispose: () => void) => () => void): PluginI18n {
  return {
    register: bundles => track(registerPluginLocales(pluginId, bundles)),
    t: (key, ...args) => translatePlugin(pluginId, getRuntimeI18nLocale(), key, args)
  }
}

export function usePluginI18n(pluginId: string): PluginTranslate {
  const { locale } = useI18n()
  const version = useStore($catalogMutationVersion)

  return useCallback(
    (key: string, ...args: unknown[]) => translatePlugin(pluginId, locale, key, args),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pluginId, locale, version]
  )
}
