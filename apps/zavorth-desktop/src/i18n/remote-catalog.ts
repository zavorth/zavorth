import { zavorthClient } from '@/api/client'

import { bundledTranslations } from './catalog'
import { isBundledLocale } from './languages'
import type { Locale, Translations } from './types'

// Dynamic desktop locales resolved on demand through the Zavorth localization
// backend (POST /api/v2/localization/strings, AI synthesis with disk
// persistence server-side). Bundled locales ship in the app and never fetch.
// Bump when the English source tree changes shape so stale caches invalidate.
export const REMOTE_CATALOG_VERSION = 1

const REMOTE_BATCH_SIZE = 100
const REMOTE_REQUEST_TIMEOUT_MS = 60_000

type FlatStrings = Record<string, string>

const overlays = new Map<string, FlatStrings>()
const inflight = new Map<string, Promise<boolean>>()
const validatedTags = new Set<string>()
let overlayEpoch = 0

export function getOverlayEpoch(): number {
  return overlayEpoch
}

function storageKey(tag: string): string {
  return `zavorth.desktop.i18n.overlay.v${REMOTE_CATALOG_VERSION}.${tag}`
}

function isStringRecord(value: unknown): value is FlatStrings {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }

  return Object.values(value).every(entry => typeof entry === 'string')
}

function readStoredOverlay(tag: string): FlatStrings | null {
  try {
    if (typeof localStorage === 'undefined') {
      return null
    }

    const raw = localStorage.getItem(storageKey(tag))

    if (!raw) {
      return null
    }

    const parsed: unknown = JSON.parse(raw)

    if (!isStringRecord(parsed) || Object.keys(parsed).length === 0) {
      return null
    }

    return parsed
  } catch {
    return null
  }
}

function storeOverlay(tag: string, entries: FlatStrings): void {
  try {
    if (typeof localStorage === 'undefined') {
      return
    }

    localStorage.setItem(storageKey(tag), JSON.stringify(entries))
  } catch {
    // Quota or private mode: the memory registry still serves this session.
  }
}

function registerOverlay(tag: string, entries: FlatStrings): void {
  overlays.set(tag, entries)
  overlayEpoch += 1
}

/** Flatten the English tree to dot-path string leaves. Function leaves carry
 *  code (interpolation) rather than data, so they stay on bundled fallback. */
export function flattenStringLeaves(tree: Translations): FlatStrings {
  const out: FlatStrings = {}

  const walk = (node: unknown, prefix: string): void => {
    if (typeof node === 'string') {
      out[prefix] = node
      return
    }

    if (typeof node !== 'object' || node === null || Array.isArray(node)) {
      return
    }

    for (const [key, value] of Object.entries(node)) {
      walk(value, prefix ? `${prefix}.${key}` : key)
    }
  }

  walk(tree, '')
  return out
}

function cloneTree<T>(node: T): T {
  if (typeof node !== 'object' || node === null || Array.isArray(node)) {
    return node
  }

  const out: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(node)) {
    out[key] = cloneTree(value)
  }

  return out as T
}

/** Overlay translated strings onto a bundled tree. Returns the base reference
 *  untouched when the overlay is empty so React trees never re-render. */
export function mergeOverlayIntoTree(base: Translations, flat: FlatStrings): Translations {
  const paths = Object.keys(flat)

  if (paths.length === 0) {
    return base
  }

  const tree = cloneTree(base)

  for (const path of paths) {
    const parts = path.split('.')
    let node: unknown = tree

    for (let index = 0; index < parts.length - 1; index += 1) {
      if (typeof node !== 'object' || node === null || Array.isArray(node)) {
        node = null
        break
      }

      node = (node as Record<string, unknown>)[parts[index]]
    }

    if (node !== null && typeof node === 'object' && !Array.isArray(node)) {
      const record = node as Record<string, unknown>
      const leaf = parts[parts.length - 1]

      if (typeof record[leaf] === 'string') {
        record[leaf] = flat[path]
      }
    }
  }

  return tree
}

/** Tree the UI paints: remote overlay over bundled, or the bundled reference
 *  itself when nothing was synthesized yet. */
export function getDisplayTranslations(locale: Locale): Translations {
  const tag = String(locale).toLowerCase()
  const overlay = overlays.get(tag)

  if (!overlay || Object.keys(overlay).length === 0) {
    return bundledTranslations(tag)
  }

  return mergeOverlayIntoTree(bundledTranslations(tag), overlay)
}

/** Single-key read for non-React call sites. The registry stores flat dot-path
 *  maps, so the key looks up directly; the tag falls back to base language. */
export function translateRemoteOverlay(tag: string, key: string): string | null {
  const normalized = tag.trim().toLowerCase()
  const overlay = overlays.get(normalized) ?? overlays.get(normalized.split('-')[0])

  if (!overlay) {
    return null
  }

  const value = overlay[key]

  return typeof value === 'string' ? value : null
}

type StringsApiResponse = {
  ok: boolean
  data?: { locale?: unknown; translations?: unknown }
  error?: unknown
}

function isStringsApiResponse(value: unknown): value is StringsApiResponse {
  return typeof value === 'object' && value !== null && 'ok' in value
}

async function fetchTranslatedBatch(tag: string, entries: FlatStrings): Promise<FlatStrings | null> {
  if (typeof window !== 'undefined' && window.zavorthDesktop?.localization?.translate) {
    try {
      const ipcRes = await window.zavorthDesktop.localization.translate({ locale: tag, entries })
      if (ipcRes.ok && ipcRes.data?.translations && Object.keys(ipcRes.data.translations).length > 0) {
        return ipcRes.data.translations
      }
    } catch {
      // Fall back to REST API
    }
  }

  let response: StringsApiResponse

  try {
    const raw: unknown = await zavorthClient<unknown>({
      path: '/api/v2/localization/strings',
      method: 'POST',
      body: { locale: tag, entries },
      timeoutMs: REMOTE_REQUEST_TIMEOUT_MS
    })

    if (!isStringsApiResponse(raw) || raw.ok !== true) {
      return null
    }

    response = raw
  } catch {
    return null
  }

  const translated = response.data?.translations

  if (!isStringRecord(translated)) {
    return null
  }

  const out: FlatStrings = {}

  for (const [key, value] of Object.entries(translated)) {
    if (typeof entries[key] === 'string' && value.trim()) {
      out[key] = value
    }
  }

  return out
}

/** Resolve a dynamic tag: bundled cache, then backend synthesis. Bundled tags
 *  never fetch. Any failure resolves false and the UI keeps bundled copy. */
export function ensureRemoteCatalog(tag: string): Promise<boolean> {
  const normalized = tag.trim().toLowerCase()

  if (!normalized || isBundledLocale(normalized)) {
    return Promise.resolve(false)
  }

  if (validatedTags.has(normalized)) {
    return Promise.resolve(overlays.has(normalized))
  }

  const running = inflight.get(normalized)

  if (running) {
    return running
  }

  const task = loadRemoteCatalog(normalized).finally(() => {
    inflight.delete(normalized)
  })

  inflight.set(normalized, task)
  return task
}

async function loadRemoteCatalog(tag: string): Promise<boolean> {
  const merged: FlatStrings = { ...(readStoredOverlay(tag) ?? {}) }

  if (Object.keys(merged).length > 0) {
    registerOverlay(tag, { ...merged })
  }

  try {
    const base = flattenStringLeaves(bundledTranslations('en'))
    const pending = Object.keys(base).filter(key => !(key in merged))

    for (let index = 0; index < pending.length; index += REMOTE_BATCH_SIZE) {
      const batch: FlatStrings = {}

      for (const key of pending.slice(index, index + REMOTE_BATCH_SIZE)) {
        batch[key] = base[key]
      }

      const translated = await fetchTranslatedBatch(tag, batch)

      if (!translated) {
        return Object.keys(merged).length > 0
      }

      Object.assign(merged, translated)
    }
  } catch {
    return Object.keys(merged).length > 0
  }

  if (Object.keys(merged).length === 0) {
    return false
  }

  registerOverlay(tag, merged)
  storeOverlay(tag, merged)
  validatedTags.add(tag)
  return true
}
