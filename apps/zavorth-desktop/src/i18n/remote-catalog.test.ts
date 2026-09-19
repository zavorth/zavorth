import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

import { zavorthClient } from '@/api/client'

import { bundledTranslations } from './catalog'
import { isBundledLocale, normalizeDynamicTag } from './languages'
import {
  ensureRemoteCatalog,
  flattenStringLeaves,
  getDisplayTranslations,
  mergeOverlayIntoTree,
  translateRemoteOverlay
} from './remote-catalog'
import type { Translations } from './types'

vi.mock('@/api/client', () => ({ zavorthClient: vi.fn() }))

const apiMock = zavorthClient as unknown as Mock

function fakeTree(): Translations {
  return {
    common: { save: 'Save', cancel: 'Cancel', count: (n: number) => `${n}` },
    nested: { deep: { leaf: 'Leaf' } }
  } as unknown as Translations
}

function okResponse(translations: Record<string, string>): unknown {
  return { ok: true, data: { locale: 'xx-test', translations, persisted: true } }
}

beforeEach(() => {
  apiMock.mockReset()
})

describe('flattenStringLeaves', () => {
  it('flattens string leaves to dot paths and skips functions', () => {
    const flat = flattenStringLeaves(fakeTree())

    expect(flat).toMatchObject({ 'common.save': 'Save', 'common.cancel': 'Cancel', 'nested.deep.leaf': 'Leaf' })
    expect('common.count' in flat).toBe(false)
  })
})

describe('mergeOverlayIntoTree', () => {
  it('returns the base reference untouched when the overlay is empty', () => {
    const base = fakeTree()

    expect(mergeOverlayIntoTree(base, {})).toBe(base)
  })

  it('replaces string leaves and preserves functions', () => {
    const base = fakeTree()
    const merged = mergeOverlayIntoTree(base, { 'common.save': 'Salvar', 'common.count': 'NÃO' })

    expect(merged.common.save).toBe('Salvar')
    expect(merged.common.cancel).toBe('Cancel')
    expect(typeof (merged.common as unknown as { count?: unknown }).count).toBe('function')
    expect(base.common.save).toBe('Save')
  })
})

describe('dynamic tags', () => {
  it('accepts well-formed tags and falls back on garbage', () => {
    expect(normalizeDynamicTag('pt-BR')).toBe('pt-br')
    expect(normalizeDynamicTag('es')).toBe('es')
    expect(normalizeDynamicTag('!!!')).toBe('en')
    expect(normalizeDynamicTag(undefined)).toBe('en')
  })

  it('recognizes only bundled locales', () => {
    expect(isBundledLocale('ja')).toBe(true)
    expect(isBundledLocale('pt-br')).toBe(false)
  })
})

describe('ensureRemoteCatalog', () => {
  it('never fetches bundled locales', async () => {
    await expect(ensureRemoteCatalog('ja')).resolves.toBe(false)
    expect(apiMock).not.toHaveBeenCalled()
  })

  it('synthesizes, registers and serves a dynamic tag', async () => {
    apiMock.mockResolvedValue(okResponse({ 'common.save': 'Salvar' }))

    await expect(ensureRemoteCatalog('xx-t1')).resolves.toBe(true)
    expect(translateRemoteOverlay('xx-t1', 'common.save')).toBe('Salvar')
    expect(translateRemoteOverlay('xx-t1', 'common.cancel')).toBe(null)
  })

  it('falls back to the base language tag', async () => {
    apiMock.mockResolvedValue(okResponse({ 'common.save': 'Guardar' }))

    await expect(ensureRemoteCatalog('xx-t2')).resolves.toBe(true)
    expect(translateRemoteOverlay('xx-t2-extra', 'common.save')).toBe(null)
    expect(translateRemoteOverlay('xx-t2', 'common.save')).toBe('Guardar')
  })

  it('resolves false when the backend is unreachable', async () => {
    apiMock.mockRejectedValue(new Error('down'))

    await expect(ensureRemoteCatalog('xx-down')).resolves.toBe(false)
    expect(translateRemoteOverlay('xx-down', 'common.save')).toBe(null)
  })

  it('does not refetch a validated tag', async () => {
    apiMock.mockResolvedValue(okResponse({ 'common.save': 'Salvar' }))

    await expect(ensureRemoteCatalog('xx-once')).resolves.toBe(true)

    const calls = apiMock.mock.calls.length

    expect(calls).toBeGreaterThan(1)
    await expect(ensureRemoteCatalog('xx-once')).resolves.toBe(true)
    expect(apiMock.mock.calls.length).toBe(calls)
  })
})

describe('getDisplayTranslations', () => {
  it('returns the bundled reference when no overlay exists', () => {
    expect(getDisplayTranslations('ja')).toBe(bundledTranslations('ja'))
  })

  it('merges the overlay over bundled English for dynamic tags', async () => {
    apiMock.mockResolvedValue(okResponse({ 'common.save': 'Salvar' }))

    await expect(ensureRemoteCatalog('xx-merge')).resolves.toBe(true)

    const merged = getDisplayTranslations('xx-merge')

    expect(merged.common.save).toBe('Salvar')
    expect(merged.common.cancel).toBe(bundledTranslations('en').common.cancel)
  })
})
