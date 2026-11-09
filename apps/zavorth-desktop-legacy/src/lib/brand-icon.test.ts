import { describe, expect, it } from 'vitest'
import { resolveBrandIcon } from './brand-icon'

describe('resolveBrandIcon Domain Resolver', () => {
  it('locates brand glyph for canonical apex domains', () => {
    expect(resolveBrandIcon('github.com')).toBeTruthy()
    expect(resolveBrandIcon('gitlab.com')).toBeTruthy()
  })

  it('normalizes case variations and strips leading www subdomains', () => {
    const canonical = resolveBrandIcon('github.com')
    expect(resolveBrandIcon('WWW.GitHub.com')).toBe(canonical)
  })

  it('inherits apex branding across subdomain branches', () => {
    const parentIcon = resolveBrandIcon('github.com')
    expect(resolveBrandIcon('gist.github.com')).toBe(parentIcon)
    expect(resolveBrandIcon('api.github.com')).toBe(parentIcon)
  })

  it('prioritizes specific subdomain entries over generic apex matches', () => {
    const googleIcon = resolveBrandIcon('google.com')
    const docsIcon = resolveBrandIcon('docs.google.com')

    expect(docsIcon).toBeTruthy()
    expect(docsIcon).not.toBe(googleIcon)
  })

  it('returns null for unmapped domains, bare labels, and empty inputs', () => {
    expect(resolveBrandIcon('unknown-service.io')).toBeNull()
    expect(resolveBrandIcon('localhost')).toBeNull()
    expect(resolveBrandIcon('')).toBeNull()
  })

  it('safely rejects bare public suffixes without false-positive matching', () => {
    expect(resolveBrandIcon('io')).toBeNull()
    expect(resolveBrandIcon('com')).toBeNull()
  })
})
