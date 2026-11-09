import { describe, expect, it } from 'vitest'

import { extractSourcesFromText } from './sources-cluster-drawer'

describe('extractSourcesFromText', () => {
  it('returns empty array when text has no citations', () => {
    expect(extractSourcesFromText('')).toEqual([])
    expect(extractSourcesFromText('Plain response without citations')).toEqual([])
  })

  it('extracts unique citation directives from markdown', () => {
    const text = `
Here are the instructions:
1. Open the contacts app. ::citation{url="https://support.google.com/contacts" title="Contacts Help"}
2. Export your contacts. ::citation{url="https://support.google.com/contacts" title="Contacts Help"}
3. Learn about accounts. ::citation{url="https://support.google.com/accounts" title="Google Accounts" snippet="Managing your account."}
`
    const sources = extractSourcesFromText(text)

    expect(sources).toHaveLength(2)
    expect(sources[0].url).toBe('https://support.google.com/contacts')
    expect(sources[0].title).toBe('Contacts Help')
    expect(sources[0].domain).toBe('support.google.com')

    expect(sources[1].url).toBe('https://support.google.com/accounts')
    expect(sources[1].title).toBe('Google Accounts')
    expect(sources[1].snippet).toBe('Managing your account.')
  })
})
