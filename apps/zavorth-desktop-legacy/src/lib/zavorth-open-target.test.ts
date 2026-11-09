import { describe, expect, it } from 'vitest'

import {
  normalizeZavorthOpenString,
  pathFromOpenDeepLink,
  pathFromZavorthDeepLink,
  resolveZavorthOpenPath
} from './zavorth-open-target'

describe('normalizeZavorthOpenString', () => {
  it('accepts hash-router paths and strips a leading hash', () => {
    expect(normalizeZavorthOpenString('/index-network/intent/1')).toBe('/index-network/intent/1')
    expect(normalizeZavorthOpenString('#/index-network/intent/1')).toBe('/index-network/intent/1')
  })

  it('maps plugin-scoped zavorth:// deep links to the same path', () => {
    expect(normalizeZavorthOpenString('zavorth://index-network/intent/1')).toBe('/index-network/intent/1')
    expect(normalizeZavorthOpenString('zavorth://index-network/intent/1?focus=true')).toBe(
      '/index-network/intent/1?focus=true'
    )
  })

  it('maps zavorth://open/… deep links by stripping the open host', () => {
    expect(normalizeZavorthOpenString('zavorth://open/index-network/intent/1')).toBe('/index-network/intent/1')
    expect(normalizeZavorthOpenString('zavorth://open/settings/plugins')).toBe('/settings/plugins')
  })

  it('rejects reserved kinds and unsafe paths', () => {
    expect(normalizeZavorthOpenString('zavorth://blueprint/morning-brief')).toBeNull()
    expect(normalizeZavorthOpenString('zavorth://plugin/install')).toBeNull()
    expect(normalizeZavorthOpenString('https://example.com/x')).toBeNull()
    expect(normalizeZavorthOpenString('/../etc/passwd')).toBeNull()
    expect(normalizeZavorthOpenString('index-network')).toBeNull()
  })
})

describe('resolveZavorthOpenPath', () => {
  it('merges structured path + params', () => {
    expect(resolveZavorthOpenPath({ path: '/index-network/intent/1', params: { focus: 'true' } })).toBe(
      '/index-network/intent/1?focus=true'
    )
  })

  it('resolves href the same as a bare string', () => {
    expect(resolveZavorthOpenPath({ href: 'zavorth://index-network/intent/1' })).toBe('/index-network/intent/1')
  })
})

describe('pathFromZavorthDeepLink', () => {
  it('builds the navigate path from a plugin-scoped deep-link payload', () => {
    expect(pathFromZavorthDeepLink('index-network', 'intent/1')).toBe('/index-network/intent/1')
  })

  it('builds the navigate path from zavorth://open/… payloads', () => {
    expect(pathFromOpenDeepLink('index-network/intent/1')).toBe('/index-network/intent/1')
    expect(pathFromZavorthDeepLink('open', 'agent/42')).toBe('/agent/42')
  })

  it('ignores reserved kinds', () => {
    expect(pathFromZavorthDeepLink('blueprint', 'morning-brief')).toBeNull()
    expect(pathFromZavorthDeepLink('plugin', 'install')).toBeNull()
    expect(pathFromZavorthDeepLink('skill', 'install')).toBeNull()
  })
})
