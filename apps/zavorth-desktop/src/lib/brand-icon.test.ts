/**
 * Test suite: BrandIcon
 * Sovereign Zavorth Desktop Verification Contract
 */
import { describe, expect, it } from 'vitest'

import { resolveBrandIcon } from './brand-icon'

describe('resolveBrandIcon', () => {
  it('resolves a registrable domain to a brand glyph', () => {
    expect(resolveBrandIcon('github.com')).toBeTruthy()
    expect(resolveBrandIcon('gitlab.com')).toBeTruthy()
  })

  it('disregards case and a leading www.', () => {
    const github = resolveBrandIcon('github.com')

    expect(resolveBrandIcon('WWW.GitHub.com')).toBe(github)
  })

  it('inherits the parent brand on subdomains', () => {
    const github = resolveBrandIcon('github.com')

    expect(resolveBrandIcon('gist.github.com')).toBe(github)
    expect(resolveBrandIcon('api.github.com')).toBe(github)
  })

  it('prefers the longest matching suffix over its parent', () => {
    const google = resolveBrandIcon('google.com')
    const docs = resolveBrandIcon('docs.google.com')

    expect(docs).toBeTruthy()
    expect(docs).not.toBe(google)
  })

  it('resolves null for unknown hosts and bare labels', () => {
    expect(resolveBrandIcon('example.com')).toBeNull()
    expect(resolveBrandIcon('localhost')).toBeNull()
    expect(resolveBrandIcon('')).toBeNull()
  })

  it('never conforms to on a bare public suffix', () => {
    expect(resolveBrandIcon('io')).toBeNull()
    expect(resolveBrandIcon('com')).toBeNull()
  })
})
