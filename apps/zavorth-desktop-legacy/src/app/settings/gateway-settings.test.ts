import { describe, expect, it } from 'vitest'
import { normalizeGatewaySettingsState, savedCloudConnectionUrl } from './gateway-settings'

describe('normalizeGatewaySettingsState domain sanitizer', () => {
  it('populates missing and undefined properties with default settings state', () => {
    const result = normalizeGatewaySettingsState({
      mode: 'remote',
      remoteAuthMode: undefined,
      remoteUrl: 'https://gateway.example'
    })

    expect(result.mode).toBe('remote')
    expect(result.remoteAuthMode).toBe('token')
    expect(result.remoteUrl).toBe('https://gateway.example')
    expect(result.sshHost).toBe('')
    expect(result.sshPort).toBeNull()
    expect(result.secureTokenStorage).toBe(true)
  })

  it('generates isolated default state objects when supplied invalid or nullish inputs', () => {
    const fromNull = normalizeGatewaySettingsState(null)
    const fromUndefined = normalizeGatewaySettingsState(undefined)

    expect(fromNull).toEqual(fromUndefined)
    expect(fromNull).not.toBe(fromUndefined)
  })
})

describe('savedCloudConnectionUrl resolver', () => {
  it('cleanses and normalizes URLs from cloud connection models', () => {
    expect(
      savedCloudConnectionUrl({ mode: 'cloud', remoteUrl: ' HTTPS://AGENT.EXAMPLE/ ' })
    ).toBe('https://agent.example')
  })

  it('rejects stale cloud URLs when operational mode is local', () => {
    expect(
      savedCloudConnectionUrl({ mode: 'local', remoteUrl: 'https://agent.example' })
    ).toBe('')
  })

  it('differentiates remote gateway addresses from cloud agent instances', () => {
    expect(
      savedCloudConnectionUrl({ mode: 'remote', remoteUrl: 'https://agent.example' })
    ).toBe('')
  })
})
