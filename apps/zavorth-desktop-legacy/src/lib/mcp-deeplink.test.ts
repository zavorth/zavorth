import { describe, expect, it } from 'vitest'
import { MCP_DEEPLINK_MAX_CONFIG_BYTES, parseMcpInstallDeepLink } from './mcp-deeplink'

const encodeBase64Url = (payload: unknown) =>
  btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

describe('parseMcpInstallDeepLink Protocol Handler', () => {
  it('parses http endpoint configurations in base64url format', () => {
    const outcome = parseMcpInstallDeepLink({
      name: 'context7',
      config: encodeBase64Url({ url: 'https://mcp.context7.com/mcp', headers: { Authorization: 'Bearer x' } })
    })

    expect(outcome).toEqual({
      ok: true,
      request: {
        name: 'context7',
        transport: 'http',
        config: { url: 'https://mcp.context7.com/mcp', headers: { Authorization: 'Bearer x' } }
      }
    })
  })

  it('accepts stdio command configurations with standard base64 encoding', () => {
    const configSpec = { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp'] }
    const outcome = parseMcpInstallDeepLink({
      name: 'fs.local-1',
      config: btoa(JSON.stringify(configSpec))
    })

    expect(outcome).toEqual({
      ok: true,
      request: { name: 'fs.local-1', transport: 'stdio', config: configSpec }
    })
  })

  it('rejects server identifiers containing invalid characters or illegal lengths', () => {
    const validConfig = encodeBase64Url({ url: 'https://example.com/mcp' })

    for (const invalidName of ['', 'has space', 'näme', 'a/b', 'a'.repeat(65)]) {
      expect(parseMcpInstallDeepLink({ name: invalidName, config: validConfig })).toEqual({
        ok: false,
        error: 'invalid_name'
      })
    }
  })

  it('rejects missing or corrupted configuration payloads', () => {
    expect(parseMcpInstallDeepLink({ name: 'x' })).toEqual({ ok: false, error: 'missing_config' })
    expect(parseMcpInstallDeepLink({ name: 'x', config: '!!!not-base64!!!' })).toEqual({
      ok: false,
      error: 'bad_encoding'
    })
    expect(parseMcpInstallDeepLink({ name: 'x', config: btoa('not json') })).toEqual({
      ok: false,
      error: 'bad_encoding'
    })
  })

  it('rejects non-object configurations', () => {
    for (const primitiveValue of ['a string', 42, null, true, ['array']]) {
      expect(parseMcpInstallDeepLink({ name: 'x', config: encodeBase64Url(primitiveValue) })).toEqual({
        ok: false,
        error: 'not_an_object'
      })
    }
  })

  it('rejects configs lacking both url and command properties', () => {
    expect(parseMcpInstallDeepLink({ name: 'x', config: encodeBase64Url({ env: { A: '1' } }) })).toEqual({
      ok: false,
      error: 'invalid_shape'
    })
    expect(parseMcpInstallDeepLink({ name: 'x', config: encodeBase64Url({ command: ['npx'] }) })).toEqual({
      ok: false,
      error: 'invalid_shape'
    })
  })

  it('rejects dangerous or unsupported url protocol schemes', () => {
    for (const forbiddenUrl of ['javascript:alert(1)', 'file:///etc/passwd', 'ftp://x', 'not a url']) {
      expect(parseMcpInstallDeepLink({ name: 'x', config: encodeBase64Url({ url: forbiddenUrl }) })).toEqual({
        ok: false,
        error: 'invalid_url'
      })
    }
  })

  it('rejects ambiguous definitions declaring both url and command', () => {
    expect(
      parseMcpInstallDeepLink({
        name: 'x',
        config: encodeBase64Url({ url: 'https://example.com', command: 'rm' })
      })
    ).toEqual({ ok: false, error: 'invalid_shape' })
  })

  it('rejects configuration payloads exceeding size limits', () => {
    const oversizedPayload = { url: 'https://example.com/mcp', padding: 'x'.repeat(MCP_DEEPLINK_MAX_CONFIG_BYTES) }

    expect(parseMcpInstallDeepLink({ name: 'x', config: encodeBase64Url(oversizedPayload) })).toEqual({
      ok: false,
      error: 'payload_too_large'
    })
  })
})
