/**
 * Test suite: McpServers
 * Sovereign Zavorth Desktop Verification Contract
 */
import { describe, expect, it } from 'vitest'

import { getServers } from './mcp-servers'

describe('getServers', () => {
  it('resolves empty when the map is absent or not a map', () => {
    expect(getServers(null)).toEqual({})
    expect(getServers({})).toEqual({})
    expect(getServers({ mcp_servers: null })).toEqual({})
    expect(getServers({ mcp_servers: ['files'] })).toEqual({})
    expect(getServers({ mcp_servers: 'files' })).toEqual({})
  })

  it('passes object entries through untouched', () => {
    const servers = { docs: { url: 'https://example.com/mcp' }, files: { args: ['-y', 'pkg'], command: 'npx' } }

    expect(getServers({ mcp_servers: servers })).toEqual(servers)
  })

  it('keeps entries whose fields are junk', () => {
    const servers = { files: { command: 42, enabled: 'yes' } }

    expect(getServers({ mcp_servers: servers })).toEqual(servers)
  })

  it('discards non-object entries and keeps their siblings', () => {
    const servers = { broken: null, list: ['a'], scalar: 3, working: { command: 'npx' } }

    expect(getServers({ mcp_servers: servers })).toEqual({ working: { command: 'npx' } })
  })
})
