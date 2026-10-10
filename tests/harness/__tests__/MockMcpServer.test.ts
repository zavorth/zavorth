/**
 * MockMcpServer test suite — validates the offline MCP server harness:
 * JSON-RPC 2.0 envelopes, initialize/tools-list/tools-call dispatch,
 * sequential consumable claims, fail-closed exhaustion, error injection
 * and journaling.
 */

import path from 'node:path';
import { JsonRpcErrorCode, McpQueueExhaustedError, MockMcpServer } from '../MockMcpServer.js';
import { loadMcpFixtureFromFile } from '../FixtureLoader.js';
import { createZavorthHarness } from '../index.js';
import type { JsonRpcRequest, McpResultFixture, McpToolDefinition } from '../MockMcpServer.js';

const FIXTURE_PATH = path.resolve(__dirname, '../fixtures/ace-5.1-mcp-discovery.yaml');

function makeRequest(
  id: number,
  method: string,
  params?: Record<string, unknown>,
): JsonRpcRequest {
  return { jsonrpc: '2.0', id, method, params };
}

function makeTool(name: string): McpToolDefinition {
  return { name, description: `${name} description`, inputSchema: { type: 'object' } };
}

function textResult(tool: string, text: string, isError = false): McpResultFixture {
  return {
    tool,
    result: { content: [{ type: 'text', text }], ...(isError ? { isError: true } : {}) },
  };
}

describe('MockMcpServer — JSON-RPC envelope', () => {
  let server: MockMcpServer;

  beforeEach(() => {
    server = new MockMcpServer();
  });

  it('echoes the request id and jsonrpc version on success', () => {
    const response = server.handle(makeRequest(1, 'initialize'));
    expect(response).not.toBeNull();
    expect(response?.jsonrpc).toBe('2.0');
    expect(response?.id).toBe(1);
    expect(response?.error).toBeUndefined();
  });

  it('returns a JSON-RPC error envelope for unknown methods', () => {
    const response = server.handle(makeRequest(2, 'resources/list'));
    expect(response?.error).toBeDefined();
    expect(response?.error?.code).toBe(JsonRpcErrorCode.MethodNotFound);
    expect(response?.result).toBeUndefined();
  });

  it('produces no response for notifications (id null)', () => {
    const response = server.handle({ jsonrpc: '2.0', id: null, method: 'initialize' });
    expect(response).toBeNull();
  });
});

describe('MockMcpServer — initialize and tools/list', () => {
  it('returns protocol version, capabilities and server info', () => {
    const server = new MockMcpServer({
      serverInfo: { name: 'fs-server', version: '2.3.4' },
      protocolVersion: '2025-03-26',
    });
    const response = server.handle(makeRequest(1, 'initialize'));
    const result = response?.result as {
      protocolVersion: string;
      serverInfo: { name: string; version: string };
      capabilities: Record<string, unknown>;
    };
    expect(result.protocolVersion).toBe('2025-03-26');
    expect(result.serverInfo).toEqual({ name: 'fs-server', version: '2.3.4' });
    expect(result.capabilities).toHaveProperty('tools');
  });

  it('flags initialized state after initialize', () => {
    const server = new MockMcpServer();
    expect(server.isInitialized()).toBe(false);
    server.handle(makeRequest(1, 'initialize'));
    expect(server.isInitialized()).toBe(true);
  });

  it('lists only registered tools', () => {
    const server = new MockMcpServer();
    server.addTools([makeTool('read_file'), makeTool('write_file')]);
    const response = server.handle(makeRequest(1, 'tools/list'));
    const result = response?.result as { tools: McpToolDefinition[] };
    expect(result.tools.map((tool) => tool.name).sort()).toEqual(['read_file', 'write_file']);
  });

  it('returns an empty catalog before any registration', () => {
    const response = new MockMcpServer().handle(makeRequest(1, 'tools/list'));
    expect((response?.result as { tools: unknown[] }).tools).toEqual([]);
  });
});

describe('MockMcpServer — sequential consumable claims', () => {
  let server: MockMcpServer;

  beforeEach(() => {
    server = new MockMcpServer();
    server.addTool(makeTool('shell_exec'));
  });

  it('consumes queued results in order across calls', () => {
    server.addResults([textResult('shell_exec', 'first'), textResult('shell_exec', 'second')]);

    const first = server.handle(makeRequest(1, 'tools/call', { name: 'shell_exec', arguments: {} }));
    const second = server.handle(makeRequest(2, 'tools/call', { name: 'shell_exec', arguments: {} }));

    expect((first?.result as { content: [{ text: string }] }).content[0].text).toBe('first');
    expect((second?.result as { content: [{ text: string }] }).content[0].text).toBe('second');
  });

  it('keeps separate queues per tool', () => {
    server.addTool(makeTool('read_file'));
    server.addResults([textResult('shell_exec', 'from-shell'), textResult('read_file', 'from-read')]);

    const shell = server.handle(makeRequest(1, 'tools/call', { name: 'shell_exec' }));
    const read = server.handle(makeRequest(2, 'tools/call', { name: 'read_file' }));

    expect((shell?.result as { content: [{ text: string }] }).content[0].text).toBe('from-shell');
    expect((read?.result as { content: [{ text: string }] }).content[0].text).toBe('from-read');
  });

  it('fails closed with InternalError when the queue is exhausted', () => {
    server.addResults([textResult('shell_exec', 'only-one')]);
    server.handle(makeRequest(1, 'tools/call', { name: 'shell_exec' }));

    const response = server.handle(makeRequest(2, 'tools/call', { name: 'shell_exec' }));
    expect(response?.error?.code).toBe(JsonRpcErrorCode.InternalError);
    expect(response?.error?.message).toContain('fail-closed');
  });

  it('McpQueueExhaustedError carries the tool name', () => {
    const error = new McpQueueExhaustedError('shell_exec');
    expect(error.tool).toBe('shell_exec');
    expect(error.name).toBe('McpQueueExhaustedError');
  });

  it('rejects calls to unregistered tools with InvalidParams', () => {
    const response = server.handle(makeRequest(1, 'tools/call', { name: 'nope' }));
    expect(response?.error?.code).toBe(JsonRpcErrorCode.InvalidParams);
  });

  it('rejects tools/call without a string name', () => {
    const response = server.handle(makeRequest(1, 'tools/call', { arguments: {} }));
    expect(response?.error?.code).toBe(JsonRpcErrorCode.InvalidParams);
  });
});

describe('MockMcpServer — error injection and journal', () => {
  it('propagates isError flags from fixtures', () => {
    const server = new MockMcpServer();
    server.addTool(makeTool('shell_exec'));
    server.addResult(textResult('shell_exec', 'boom', true));

    const response = server.handle(makeRequest(1, 'tools/call', { name: 'shell_exec' }));
    const result = response?.result as { isError?: boolean };
    expect(result.isError).toBe(true);
  });

  it('journals every handled call with error state', () => {
    const server = new MockMcpServer();
    server.addTool(makeTool('shell_exec'));
    server.addResults([textResult('shell_exec', 'ok'), textResult('shell_exec', 'boom', true)]);

    server.handle(makeRequest(1, 'tools/call', { name: 'shell_exec' }));
    server.handle(makeRequest(2, 'tools/call', { name: 'shell_exec' }));
    server.handle(makeRequest(3, 'tools/call', { name: 'shell_exec' })); // exhausted

    const journal = server.getJournal();
    expect(journal).toHaveLength(3);
    expect(journal[0]).toEqual({ method: 'tools/call', tool: 'shell_exec', isError: false });
    expect(journal[1]).toEqual({ method: 'tools/call', tool: 'shell_exec', isError: false });
    expect(journal[2]).toEqual({ method: 'tools/call', tool: 'shell_exec', isError: true });
  });

  it('reset clears journal, queues and initialization state', () => {
    const server = new MockMcpServer();
    server.addTool(makeTool('shell_exec'));
    server.addResult(textResult('shell_exec', 'ok'));
    server.handle(makeRequest(1, 'initialize'));
    server.handle(makeRequest(2, 'tools/call', { name: 'shell_exec' }));

    server.reset();

    expect(server.getJournal()).toEqual([]);
    expect(server.isInitialized()).toBe(false);
    const response = server.handle(makeRequest(3, 'tools/call', { name: 'shell_exec' }));
    expect(response?.error?.code).toBe(JsonRpcErrorCode.InternalError);
    expect(response?.error?.message).toContain('fail-closed');
  });
});

describe('MockMcpServer — ACE-5.1 fixture file', () => {
  it('loads the mcp section from the YAML fixture', () => {
    const section = loadMcpFixtureFromFile(FIXTURE_PATH);
    expect(section).not.toBeNull();
    expect(section?.serverInfo).toEqual({ name: 'mock-filesystem-server', version: '1.0.0' });
    expect(section?.tools?.map((tool) => tool.name).sort()).toEqual([
      'list_dir',
      'read_file',
      'write_file',
    ]);
    expect(section?.calls).toHaveLength(3);
  });

  it('drives the full discovery flow through the harness', () => {
    const harness = createZavorthHarness({ mcpFixtureFiles: [FIXTURE_PATH] });

    const init = harness.mcp.handle(makeRequest(1, 'initialize'));
    expect((init?.result as { serverInfo: { name: string } }).serverInfo.name).toBe(
      'mock-filesystem-server',
    );

    const list = harness.mcp.handle(makeRequest(2, 'tools/list'));
    expect((list?.result as { tools: McpToolDefinition[] }).tools).toHaveLength(3);

    const read = harness.mcp.handle(makeRequest(3, 'tools/call', { name: 'read_file', arguments: { path: 'checklist.txt' } }));
    expect((read?.result as { content: [{ text: string }] }).content[0].text).toContain('v2.1');

    const write = harness.mcp.handle(makeRequest(4, 'tools/call', { name: 'write_file', arguments: { path: 'out.txt', content: 'done' } }));
    expect((write?.result as { content: [{ text: string }] }).content[0].text).toContain('ok');

    const failing = harness.mcp.handle(makeRequest(5, 'tools/call', { name: 'read_file', arguments: { path: 'missing.txt' } }));
    expect((failing?.result as { isError?: boolean }).isError).toBe(true);

    expect(harness.mcp.getJournal()).toHaveLength(5);
  });

  it('harness reset re-arms the mcp fixture queues', () => {
    const harness = createZavorthHarness({ mcpFixtureFiles: [FIXTURE_PATH] });
    harness.mcp.handle(makeRequest(1, 'tools/call', { name: 'read_file' }));
    harness.mcp.handle(makeRequest(2, 'tools/call', { name: 'read_file' }));

    harness.reset();

    const read = harness.mcp.handle(makeRequest(3, 'tools/call', { name: 'read_file' }));
    expect((read?.result as { content: [{ text: string }] }).content[0].text).toContain('v2.1');
  });
});
