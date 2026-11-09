import { describe, expect, it } from 'vitest'
import { parseMcpImport } from './mcp-import'

describe('parseMcpImport Configuration Importer', () => {
  describe('mcp.json JSON snippets', () => {
    it('parses servers declared inside mcpServers container wrapper', () => {
      const documentJson = JSON.stringify({
        mcpServers: {
          filesystem: { args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp'], command: 'npx' },
          linear: { url: 'https://mcp.linear.app/sse' }
        }
      })

      expect(parseMcpImport(documentJson)).toEqual([
        {
          config: { args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp'], command: 'npx' },
          name: 'filesystem'
        },
        { config: { url: 'https://mcp.linear.app/sse' }, name: 'linear' }
      ])
    })

    it('parses dictionary map and normalizes legacy http transport descriptors', () => {
      const jsonMap = JSON.stringify({ context7: { type: 'http', url: 'https://mcp.context7.com/mcp' } })

      expect(parseMcpImport(jsonMap)).toEqual([
        { config: { transport: 'http', url: 'https://mcp.context7.com/mcp' }, name: 'context7' }
      ])
    })

    it('infers server identifier from command package for single unnamed server', () => {
      const unnamedServer = JSON.stringify({
        args: ['-y', '@modelcontextprotocol/server-github'],
        command: 'npx'
      })

      expect(parseMcpImport(unnamedServer)).toEqual([
        { config: { args: ['-y', '@modelcontextprotocol/server-github'], command: 'npx' }, name: 'github' }
      ])
    })

    it('rejects json inputs that do not match server configuration shapes', () => {
      expect(parseMcpImport('{"a": 1, "b": "two"}')).toBeNull()
      expect(parseMcpImport('[1, 2, 3]')).toBeNull()
      expect(parseMcpImport('{}')).toBeNull()
    })
  })

  describe('terminal command lines', () => {
    it('parses npx cli line extracting package identifier', () => {
      expect(parseMcpImport('npx -y @modelcontextprotocol/server-filesystem /path/to/dir')).toEqual([
        {
          config: { args: ['-y', '@modelcontextprotocol/server-filesystem', '/path/to/dir'], command: 'npx' },
          name: 'filesystem'
        }
      ])
    })

    it('strips package version constraints when determining server name', () => {
      expect(parseMcpImport('npx -y @upstash/context7-mcp@latest')).toEqual([
        { config: { args: ['-y', '@upstash/context7-mcp@latest'], command: 'npx' }, name: 'context7' }
      ])
    })

    it('parses uvx python runner commands', () => {
      expect(parseMcpImport('uvx mcp-server-fetch')).toEqual([
        { config: { args: ['mcp-server-fetch'], command: 'uvx' }, name: 'fetch' }
      ])
    })

    it('parses node script executions naming after script base', () => {
      expect(parseMcpImport('node ./servers/weather.js --port 3010')).toEqual([
        { config: { args: ['./servers/weather.js', '--port', '3010'], command: 'node' }, name: 'weather' }
      ])
    })

    it('parses docker run command preserving environment variable arguments', () => {
      expect(parseMcpImport('docker run -i --rm -e GITHUB_TOKEN=YOUR_KEY mcp/github')).toEqual([
        {
          config: { args: ['run', '-i', '--rm', '-e', 'GITHUB_TOKEN=YOUR_KEY', 'mcp/github'], command: 'docker' },
          name: 'github'
        }
      ])
    })

    it('preserves quoted arguments with spaces', () => {
      expect(parseMcpImport('npx -y @modelcontextprotocol/server-filesystem "/My Files/docs"')).toEqual([
        {
          config: { args: ['-y', '@modelcontextprotocol/server-filesystem', '/My Files/docs'], command: 'npx' },
          name: 'filesystem'
        }
      ])
    })

    it('parses multiline command inputs into distinct server configurations', () => {
      expect(parseMcpImport('uvx mcp-server-fetch\nnpx -y @modelcontextprotocol/server-memory')).toEqual([
        { config: { args: ['mcp-server-fetch'], command: 'uvx' }, name: 'fetch' },
        { config: { args: ['-y', '@modelcontextprotocol/server-memory'], command: 'npx' }, name: 'memory' }
      ])
    })
  })
})
