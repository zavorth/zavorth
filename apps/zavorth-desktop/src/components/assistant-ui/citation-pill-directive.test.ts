import { describe, expect, it } from 'vitest'

import { resolveCitationData } from './citation-pill-directive'

describe('resolveCitationData', () => {
  it('returns null when url is missing or empty', () => {
    expect(resolveCitationData({})).toBeNull()
    expect(resolveCitationData({ url: '   ' })).toBeNull()
  })

  it('parses url, explicit title, and derives domain', () => {
    const data = resolveCitationData({
      url: 'https://support.google.com/contacts',
      title: 'Google Contacts Help'
    })

    expect(data).not.toBeNull()
    expect(data?.url).toBe('https://support.google.com/contacts')
    expect(data?.title).toBe('Google Contacts Help')
    expect(data?.domain).toBe('support.google.com')
    expect(data?.id).toBe('1')
  })

  it('falls back to domain when title is omitted', () => {
    const data = resolveCitationData({
      url: 'https://github.com/torvalds/linux'
    })

    expect(data).not.toBeNull()
    expect(data?.domain).toBe('github.com')
    expect(data?.title).toBe('github.com')
  })

  it('preserves explicit brandKey and id attributes', () => {
    const data = resolveCitationData({
      id: '42',
      url: 'https://developer.mozilla.org',
      brand: 'mdn'
    })

    expect(data?.id).toBe('42')
    expect(data?.brandKey).toBe('mdn')
  })
})
