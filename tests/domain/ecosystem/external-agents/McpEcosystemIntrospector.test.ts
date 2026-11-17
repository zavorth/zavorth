import { McpEcosystemIntrospector } from '../../../../src/domain/ecosystem/external-agents/introspectors/McpEcosystemIntrospector.js';
import { MockJsonRpcTransport } from '../../../../src/domain/ecosystem/external-agents/transports/MockJsonRpcTransport.js';

describe('McpEcosystemIntrospector (Official JSON-RPC 2.0 Protocol)', () => {
  it('performs official initialize handshake and lists tools, resources, and prompts', async () => {
    const transport = new MockJsonRpcTransport('test-mcp-server');

    transport.setHandler('initialize', () => ({
      protocolVersion: '2024-11-05',
      serverInfo: { name: 'github-mcp', version: '2.4.0' },
      capabilities: { tools: {}, resources: {}, prompts: {} },
    }));

    transport.setHandler('tools/list', () => ({
      tools: [
        {
          name: 'get_repository',
          description: 'Get details of a GitHub repository',
          inputSchema: {
            type: 'object',
            properties: { owner: { type: 'string' }, repo: { type: 'string' } },
            required: ['owner', 'repo'],
          },
        },
        {
          name: 'create_issue',
          description: 'Create a new issue on GitHub',
          inputSchema: {
            type: 'object',
            properties: { title: { type: 'string' }, body: { type: 'string' } },
            required: ['title'],
          },
        },
      ],
    }));

    transport.setHandler('resources/list', () => ({
      resources: [
        {
          uri: 'github://repo/readme',
          name: 'Repo README',
          description: 'Repository top-level documentation',
          mimeType: 'text/markdown',
        },
      ],
    }));

    transport.setHandler('prompts/list', () => ({
      prompts: [
        {
          name: 'review_pull_request',
          description: 'Review code diff from a PR',
          arguments: [{ name: 'pr_number', description: 'PR number', required: true }],
        },
      ],
    }));

    const introspector = new McpEcosystemIntrospector(transport);
    const report = await introspector.introspect();

    expect(report.protocol).toBe('mcp');
    expect(report.serverInfo.name).toBe('github-mcp');
    expect(report.serverInfo.version).toBe('2.4.0');
    expect(report.tools.length).toBe(2);
    expect(report.tools[0]?.name).toBe('get_repository');
    expect(report.tools[1]?.name).toBe('create_issue');
    expect(report.resources.length).toBe(1);
    expect(report.resources[0]?.name).toBe('Repo README');
    expect(report.prompts.length).toBe(1);
    expect(report.prompts[0]?.name).toBe('review_pull_request');
  });

  it('gracefully degrades when resources/list or prompts/list are unsupported', async () => {
    const transport = new MockJsonRpcTransport('minimal-mcp');

    transport.setHandler('initialize', () => ({
      serverInfo: { name: 'minimal-mcp' },
    }));

    transport.setHandler('tools/list', () => ({
      tools: [
        {
          name: 'ping',
          description: 'Ping test',
          inputSchema: {},
        },
      ],
    }));

    // resources/list and prompts/list throw MethodNotFound
    transport.setHandler('resources/list', () => {
      throw new Error('Method not found: resources/list');
    });
    transport.setHandler('prompts/list', () => {
      throw new Error('Method not found: prompts/list');
    });

    const introspector = new McpEcosystemIntrospector(transport);
    const report = await introspector.introspect();

    expect(report.tools.length).toBe(1);
    expect(report.tools[0]?.name).toBe('ping');
    expect(report.resources).toEqual([]);
    expect(report.prompts).toEqual([]);
  });
});
