import { McpPluginToolsServer } from '../../../../src/domain/ecosystem/mcp/McpPluginToolsServer.js';
import { ToolRegistry } from '../../../../src/domain/ecosystem/tools/ToolRegistry.js';
import { BaseTool } from '../../../../src/domain/ecosystem/tools/BaseTool.js';

class EchoTool extends BaseTool {
  readonly name = 'echo.testing';
  readonly description = 'Echo test tool.';
  readonly parameters = { type: 'object' as const, properties: {} };
  async execute(args: Record<string, unknown>): Promise<string> {
    return JSON.stringify({ echo: args });
  }
}

describe('MCP server resources & prompts (F25.2)', () => {
  it('serves resources/list and resources/read via the governed catalog', async () => {
    const registry = new ToolRegistry();
    registry.register(new EchoTool());
    const server = new McpPluginToolsServer(registry);

    const listResponse = await server.handleRequest({ jsonrpc: '2.0', id: 1, method: 'resources/list' });
    const resources = (listResponse.result as { resources: Array<{ uri: string; name: string }> }).resources;
    expect(resources).toHaveLength(2);
    expect(resources.map((resource) => resource.uri)).toContain('zavorth://capabilities/catalog');
    expect(resources.map((resource) => resource.uri)).toContain('zavorth://tools/definitions');

    const readResponse = await server.handleRequest({ jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: 'zavorth://tools/definitions' } });
    const contents = (readResponse.result as { contents: Array<{ text: string; uri: string }> }).contents;
    expect(contents[0].uri).toBe('zavorth://tools/definitions');
    const payload = JSON.parse(contents[0].text) as { tools: Array<{ name: string }> };
    expect(payload.tools.some((tool) => tool.name === 'echo.testing')).toBe(true);
  });

  it('unknown resources return a textual error content without crashing', async () => {
    const server = new McpPluginToolsServer(new ToolRegistry());
    const response = await server.handleRequest({ jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: 'zavorth://nope' } });
    const contents = (response.result as { contents: Array<{ text: string }> }).contents;
    expect(contents[0].text).toContain('Unknown resource uri');
  });

  it('lists prompt templates and renders them with arguments', async () => {
    const server = new McpPluginToolsServer(new ToolRegistry());

    const listResponse = await server.handleRequest({ jsonrpc: '2.0', id: 3, method: 'prompts/list' });
    const prompts = (listResponse.result as { prompts: Array<{ name: string }> }).prompts;
    expect(prompts.map((prompt) => prompt.name)).toContain('capability.preview');
    expect(prompts.map((prompt) => prompt.name)).toContain('capability.execute-guarded');
    expect(prompts.map((prompt) => prompt.name)).toContain('capability.safety-review');

    const getResponse = await server.handleRequest({
      jsonrpc: '2.0',
      id: 4,
      method: 'prompts/get',
      params: { name: 'capability.preview', arguments: { connectionId: 'google-mail:me@example.com', capabilityId: 'google-mail.send', argsSummary: 'to bob@example.com' } },
    });
    const rendered = getResponse.result as { messages: Array<{ content: { text: string } }> };
    expect(rendered.messages[0].content.text).toContain('google-mail.send');
    expect(rendered.messages[0].content.text).toContain('google-mail:me@example.com');
  });

  it('prompts/get with known name but invalid template path throws cleanly', async () => {
    const server = new McpPluginToolsServer(new ToolRegistry());
    await expect(server.handleRequest({ jsonrpc: '2.0', id: 5, method: 'prompts/get', params: { name: 'nope' } })).rejects.toThrow('Unknown prompt template');
  });
});
