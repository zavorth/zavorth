import { describe, expect, it } from 'vitest'
import { connectionScopeSuffix } from './connection-scoped'

const createRemoteConnection = (profile: string, baseUrl = 'https://gw.example:8443') => ({
  baseUrl,
  mode: 'remote' as const,
  profile
})

describe('connectionScopeSuffix Scope Key Generator', () => {
  it('evaluates to empty string for standard local connections', () => {
    expect(
      connectionScopeSuffix({ baseUrl: 'http://127.0.0.1:8000', mode: 'local', profile: 'default' })
    ).toBe('')
  })

  it('incorporates profile by default ensuring separation between distinct profile scopes', () => {
    expect(connectionScopeSuffix(createRemoteConnection('default'))).toBe(
      `.remote.${encodeURIComponent('https://gw.example:8443')}.default`
    )
    expect(connectionScopeSuffix(createRemoteConnection('k9'))).not.toBe(
      connectionScopeSuffix(createRemoteConnection('default'))
    )
  })

  it('remains stable across profile switches when includeProfile is explicitly false', () => {
    const scopeA = connectionScopeSuffix(createRemoteConnection('default'), false)
    const scopeB = connectionScopeSuffix(createRemoteConnection('k9'), false)

    expect(scopeA).toBe(`.remote.${encodeURIComponent('https://gw.example:8443')}`)
    expect(scopeA).toBe(scopeB)
  })

  it('maintains gateway isolation even when profile is omitted from scope suffix', () => {
    expect(
      connectionScopeSuffix(createRemoteConnection('default', 'https://gw-a.example'), false)
    ).not.toBe(
      connectionScopeSuffix(createRemoteConnection('default', 'https://gw-b.example'), false)
    )
  })
})
